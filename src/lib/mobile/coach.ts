import { and, asc, eq, gte, gt, lt, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { attendance, memberships, students, teams, matches, trainingSessions } from "@/db/schema";
import { recordActivity } from "@/lib/activity";
import { ATTENDANCE_STATUS_LABELS, type AttendanceStatus } from "@/lib/attendance";
import { attendanceVersion, AttendanceConflict } from "@/lib/attendance-version";
import { paymentTrafficLights } from "@/lib/billing";
import { getCallupsForMatch, getCallupsForSession } from "@/lib/callups";
import { getCoachTeams } from "@/lib/coach";
import {
  findCoachEvent, insertMatch, recordMatchResult, rescheduleMatch,
  rescheduleSession, saveEventCallups, scheduleSession,
} from "@/lib/coach-events";
import { deliverTeamNotice, playersWithGuardians, teamNoticeRecipients } from "@/lib/coach-notices";
import { getMobileNoticeScope } from "@/lib/mobile/family-portal";
import { formatStartsAtLocal, parseStrictCalendarDate } from "@/lib/mobile/family-agenda";
import { MobileApiError, mobileJson, mobileNoContent, parseJsonBody, withMobileRoute } from "@/lib/mobile/http";
import { requireMobileActor } from "@/lib/mobile/sessions";
import { requireMobileModule } from "@/lib/mobile/module-access";
import { markAllNotificationsRead } from "@/lib/notifications";
import { hasCoachAccess } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";

function missing() {
  return new MobileApiError(404, "NOT_FOUND", "Este recurso ya no está disponible en tu portal.");
}
function invalid(message = "Revisa los datos e inténtalo de nuevo.") {
  return new MobileApiError(422, "INVALID_COACH_INPUT", message);
}

const id = z.string().trim().min(1);
const nullableText = (max: number) => z.string().trim().max(max).nullable();
const date = z.iso.date();
const localTime = z.iso.datetime({ local: true, precision: 0 }).refine((v) =>
  !v.endsWith("Z") && parseStrictCalendarDate(v.slice(0, 10)) !== null,
);
const rangeSchema = z.object({ from: date, until: date, cursor: id.optional(), teamId: id }).strict();
const sessionInput = z.object({
  kind: z.enum(["training", "event"]), title: z.string().trim().max(120),
  startsAtLocal: localTime, location: nullableText(200),
}).strict();
const matchInput = z.object({
  opponentName: z.string().trim().min(1).max(120), startsAtLocal: localTime,
  isHome: z.boolean(), location: nullableText(200), requiredUniform: nullableText(120),
  mapUrl: nullableText(500).refine((v) => !v || /^https?:\/\//i.test(v)),
}).strict();
const attendanceInput = z.object({
  version: id, players: z.array(z.object({
    studentId: id,
    status: z.enum(Object.keys(ATTENDANCE_STATUS_LABELS) as [AttendanceStatus, ...AttendanceStatus[]]),
    note: z.string().trim().nullable(),
  }).strict()),
}).strict();
const statsValue = z.int().min(0).max(2147483647);
const resultInput = z.object({
  ourScore: statsValue, opponentScore: statsValue,
  players: z.array(z.object({
    studentId: id, goals: statsValue, assists: statsValue, yellowCards: statsValue,
    redCards: statsValue, minutesPlayed: statsValue,
  }).strict()),
}).strict();
const callupInput = z.object({ studentIds: z.array(id) }).strict();
const noticeInput = z.object({
  studentId: id.nullable(), title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(2000),
}).strict();

async function read<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await parseJsonBody(request));
  if (!parsed.success) throw invalid();
  return parsed.data;
}

type Path = { schoolId: string; teamId?: string; sessionId?: string; matchId?: string };

export function coachRoute<T extends Path>(
  handle: (request: Request, params: T, coach: CoachScope) => Promise<Response>,
) {
  return (request: Request, context: { params: Promise<T> }) => withMobileRoute(async () => {
    const [actor, params] = await Promise.all([requireMobileActor(request), context.params]);
    const member = await db.query.memberships.findFirst({
      where: and(eq(memberships.userId, actor.userId), eq(memberships.schoolId, params.schoolId)),
      with: { school: { columns: { kind: true } } },
    });
    if (!member || member.school.kind !== "academy" || !hasCoachAccess(member)) {
      throw new MobileApiError(403, "COACH_ACCESS_REQUIRED", "Ya no tienes acceso a entrenadores en esta escuela.");
    }
    requireMobileModule("coach", params.schoolId);
    return handle(request, params, new CoachScope(params.schoolId, actor.userId, actor.displayName));
  });
}

function teamSummary(team: typeof teams.$inferSelect & { category: { name: string } | null }) {
  return { id: team.id, name: team.name, categoryName: team.category?.name ?? null };
}

class CoachScope {
  readonly tdb: ReturnType<typeof tenantDb>;

  readonly schoolId: string;
  readonly userId: string;
  readonly displayName: string | null;

  constructor(schoolId: string, userId: string, displayName: string | null) {
    this.schoolId = schoolId;
    this.userId = userId;
    this.displayName = displayName;
    this.tdb = tenantDb(schoolId);
  }

  teams() {
    return getCoachTeams(this.userId, this.schoolId);
  }

  async team(teamId: string) {
    const team = (await this.teams()).find((t) => t.id === teamId);
    if (!team) throw missing();
    return team;
  }

  async event(path: Path) {
    const event = await findCoachEvent(this.schoolId, path.matchId ? "match" : "session",
      path.matchId ?? path.sessionId!);
    if (!event) throw missing();
    await this.team(event.teamId);
    return event;
  }

  async roster(teamId: string) {
    const roster = await this.tdb.students.findMany({
      where: and(eq(students.teamId, teamId), eq(students.status, "active")),
      columns: { id: true, firstName: true, lastName: true },
      orderBy: [asc(students.lastName), asc(students.firstName), asc(students.id)],
    });
    return roster.map((p) => ({ studentId: p.id, displayName: `${p.firstName} ${p.lastName}` }));
  }

  async validatePlayers(teamId: string, studentIds: string[]) {
    const roster = new Set((await this.roster(teamId)).map((p) => p.studentId));
    if (new Set(studentIds).size !== studentIds.length || studentIds.some((id) => !roster.has(id))) {
      throw invalid("La lista contiene alumnos inválidos para este equipo.");
    }
  }

  audit<T>(action: string, details: Record<string, string>, work: () => Promise<T>) {
    const form = new FormData();
    for (const [key, value] of Object.entries(details)) form.set(key, value);
    return recordActivity({ schoolId: this.schoolId, userId: this.userId, role: "coach" }, this.displayName, action, form, work);
  }
}

export const listTeams = coachRoute(async (_request, _path, coach) =>
  mobileJson({ teams: (await coach.teams()).map(teamSummary) }));

export const getTeam = coachRoute<{ schoolId: string; teamId: string }>(async (_request, path, coach) => {
  const team = await coach.team(path.teamId);
  const roster = await coach.roster(team.id);
  const ids = roster.map((p) => p.studentId);
  const [lights, guardians] = await Promise.all([paymentTrafficLights(coach.schoolId, ids), playersWithGuardians(ids)]);
  return mobileJson({ team: teamSummary(team), players: roster.map((p) => ({
    ...p, paymentStatus: lights.get(p.studentId) ?? "green", hasGuardians: guardians.has(p.studentId),
  })) });
});

export const listCoachNotices = coachRoute(async (_request, _path, coach) =>
  mobileJson(await getMobileNoticeScope(coach.userId, [coach.schoolId])));

export const readCoachNotices = coachRoute(async (_request, _path, coach) => {
  await markAllNotificationsRead(coach.userId, [coach.schoolId]);
  return mobileNoContent();
});

export const sendNotice = coachRoute<{ schoolId: string; teamId: string }>(async (request, path, coach) => {
  const team = await coach.team(path.teamId);
  const { studentId, title, body } = await read(request, noticeInput);
  const recipients = await teamNoticeRecipients(coach.schoolId, team.id, { studentId });
  if (!recipients) throw missing();
  if (!recipients.length) throw invalid("No hay tutores registrados para ese destinatario.");
  await coach.audit("Enviar aviso a tutores", { teamId: team.id, ...(studentId ? { studentId } : {}), title }, () =>
    deliverTeamNotice(coach.schoolId, team.name, coach.displayName, recipients, title, body));
  revalidatePath("/padres/avisos");
  return mobileNoContent();
});

type EventKind = "session" | "match";

export function listEvents(kind: EventKind) {
  return coachRoute(async (request, _path, coach) => {
    const parsed = rangeSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) throw invalid("Elige un equipo y un intervalo de fechas válido.");
    const { teamId, from, until, cursor } = parsed.data;
    const team = await coach.team(teamId);
    const start = parseStrictCalendarDate(from);
    const end = parseStrictCalendarDate(until);
    if (!start || !end || end.utcMidnightMs <= start.utcMidnightMs ||
        end.utcMidnightMs - start.utcMidnightMs > 31 * 86400000) {
      throw invalid("El periodo debe abarcar entre 1 y 31 días.");
    }
    const pageSize = 50;
    function filter(columns: typeof matches | typeof trainingSessions, time: typeof matches.kickoffAt | typeof trainingSessions.startsAt, after?: Date) {
      return and(eq(columns.teamId, team.id), gte(time, start!.civilStart), lt(time, end!.civilStart),
        after ? or(gt(time, after), and(eq(time, after), gt(columns.id, cursor!))) : undefined);
    }
    if (kind === "match") {
      const anchor = cursor ? await coach.tdb.matches.findFirst({ where: and(eq(matches.id, cursor), filter(matches, matches.kickoffAt)) }) : undefined;
      if (cursor && !anchor) throw invalid("Actualiza la agenda para continuar.");
      const rows = await coach.tdb.matches.findMany({
        where: filter(matches, matches.kickoffAt, anchor?.kickoffAt),
        orderBy: [asc(matches.kickoffAt), asc(matches.id)], limit: pageSize + 1,
      });
      const events = rows.slice(0, pageSize).map((m) => ({
        id: m.id, opponentName: m.opponentName, startsAtLocal: formatStartsAtLocal(m.kickoffAt),
        isHome: m.isHome, location: m.location, mapUrl: m.mapUrl, requiredUniform: m.requiredUniform,
        status: m.status, ourScore: m.ourScore, opponentScore: m.opponentScore,
      }));
      return mobileJson({ events, nextCursor: rows[pageSize] ? rows[pageSize - 1].id : null });
    }
    const anchor = cursor ? await coach.tdb.sessions.findFirst({ where: and(eq(trainingSessions.id, cursor), filter(trainingSessions, trainingSessions.startsAt)) }) : undefined;
    if (cursor && !anchor) throw invalid("Actualiza la agenda para continuar.");
    const rows = await coach.tdb.sessions.findMany({
      where: filter(trainingSessions, trainingSessions.startsAt, anchor?.startsAt),
      orderBy: [asc(trainingSessions.startsAt), asc(trainingSessions.id)], limit: pageSize + 1,
    });
    const events = rows.slice(0, pageSize).map((s) => ({
      id: s.id, kind: s.kind, title: s.title, startsAtLocal: formatStartsAtLocal(s.startsAt), location: s.location,
    }));
    return mobileJson({ events, nextCursor: rows[pageSize] ? rows[pageSize - 1].id : null });
  });
}

export function createEvent(kind: EventKind) {
  return coachRoute(async (request, _path, coach) => {
    const team = await coach.team(new URL(request.url).searchParams.get("teamId") ?? "");
    const details = { teamId: team.id };
    let id: string;
    if (kind === "match") {
      const { tournamentId, ...input } = await read(request, matchInput.extend({ tournamentId: z.string().min(1).optional() }));
      if (tournamentId && !await coach.tdb.tournaments.findById(tournamentId)) throw missing();
      id = await coach.audit("Crear partido", details, () =>
        insertMatch(coach.schoolId, team.id, { ...input, kickoffAt: new Date(input.startsAtLocal) }, tournamentId ?? null));
    } else {
      const input = await read(request, sessionInput);
      id = await coach.audit("Crear entrenamiento", details, () =>
        scheduleSession(coach.schoolId, team, { ...input, startsAt: new Date(input.startsAtLocal) }));
    }
    refreshEvent(kind, id, team.id);
    return mobileJson({ id });
  });
}

export const updateEvent = coachRoute(async (request, path, coach) => {
  const event = await coach.event(path);
  if ("kickoffAt" in event) {
    const input = await read(request, matchInput);
    await coach.audit("Modificar partido", { matchId: event.id }, () =>
      rescheduleMatch(event, { ...input, kickoffAt: new Date(input.startsAtLocal) }));
  } else {
    const input = await read(request, sessionInput);
    await coach.audit("Modificar entrenamiento", { sessionId: event.id }, () =>
      rescheduleSession(event, event.team, { ...input, startsAt: new Date(input.startsAtLocal) }));
  }
  refreshEvent("kickoffAt" in event ? "match" : "session", event.id, event.teamId);
  return mobileNoContent();
});

export const getAttendance = coachRoute(async (_request, path, coach) => {
  const event = await coach.event(path);
  if ("kickoffAt" in event) throw missing();
  const [roster, rows] = await Promise.all([
    coach.roster(event.teamId),
    coach.tdb.attendance.findMany({ where: eq(attendance.sessionId, event.id) }),
  ]);
  const byStudent = new Map(rows.map((row) => [row.studentId, row]));
  return mobileJson({
    version: attendanceVersion(event.id, roster.map((p) => ({ id: p.studentId })), rows),
    players: roster.map((p) => ({
      ...p, status: byStudent.get(p.studentId)?.status ?? "present", note: byStudent.get(p.studentId)?.note ?? null,
    })),
  });
});

export const saveAttendance = coachRoute(async (request, path, coach) => {
  const event = await coach.event(path);
  if ("kickoffAt" in event) throw missing();
  const { version, players } = await read(request, attendanceInput);
  try {
    await coach.audit("Registrar asistencias", { sessionId: event.id }, () =>
      coach.tdb.attendance.replaceForSession(event.id, players.map((p) => ({ ...p, note: p.note || null })), version));
  } catch (error) {
    if (error instanceof AttendanceConflict) throw new MobileApiError(409, "ATTENDANCE_CONFLICT", error.message);
    if (error instanceof Error && error.message.startsWith("La lista contiene alumnos inválidos")) throw invalid(error.message);
    throw error;
  }
  refreshEvent("session", event.id, event.teamId);
  return mobileNoContent();
});

export const getCallups = coachRoute(async (_request, path, coach) => {
  const event = await coach.event(path);
  const [roster, rows] = await Promise.all([
    coach.roster(event.teamId),
    "kickoffAt" in event ? getCallupsForMatch(coach.schoolId, event.id) : getCallupsForSession(coach.schoolId, event.id),
  ]);
  const rsvp = new Map(rows.map((row) => [row.studentId, row.rsvp]));
  return mobileJson({ players: roster.map((p) => ({ ...p, rsvp: rsvp.get(p.studentId) ?? null })) });
});

export const saveCallups = coachRoute(async (request, path, coach) => {
  const event = await coach.event(path);
  const { studentIds } = await read(request, callupInput);
  await coach.validatePlayers(event.teamId, studentIds);
  await coach.audit("Guardar convocatoria", { targetId: event.id }, () => saveEventCallups(event, studentIds));
  refreshEvent("kickoffAt" in event ? "match" : "session", event.id, event.teamId);
  return mobileNoContent();
});

export const getResult = coachRoute(async (_request, path, coach) => {
  const event = await coach.event(path);
  if (!("kickoffAt" in event)) throw missing();
  const [roster, rows] = await Promise.all([
    coach.roster(event.teamId),
    coach.tdb.matchPlayerStats.findMany({ where: (stat, { eq }) => eq(stat.matchId, event.id) }),
  ]);
  const stats = new Map(rows.map((r) => [r.studentId, r]));
  return mobileJson({
    ourScore: event.ourScore, opponentScore: event.opponentScore,
    players: roster.map((p) => {
      const row = stats.get(p.studentId);
      return {
        ...p, goals: row?.goals ?? 0, assists: row?.assists ?? 0, yellowCards: row?.yellowCards ?? 0,
        redCards: row?.redCards ?? 0, minutesPlayed: row?.minutesPlayed ?? 0,
      };
    }),
  });
});

export const saveResult = coachRoute(async (request, path, coach) => {
  const event = await coach.event(path);
  if (!("kickoffAt" in event)) throw missing();
  const { ourScore, opponentScore, players } = await read(request, resultInput);
  await coach.validatePlayers(event.teamId, players.map((p) => p.studentId));
  await coach.audit("Guardar resultado de partido", { matchId: event.id, ourScore: String(ourScore), opponentScore: String(opponentScore) },
    () => recordMatchResult(event, ourScore, opponentScore, players));
  refreshEvent("match", event.id, event.teamId);
  return mobileNoContent();
});

function refreshEvent(kind: EventKind, id: string, teamId: string) {
  const [admin, coach] = kind === "match" ? ["partidos", "partidos"] : ["asistencias", "sesiones"];
  for (const path of [`/admin/${admin}`, `/admin/${admin}/${id}`, "/admin/calendario",
    `/coach/${coach}/${id}`, `/coach/equipos/${teamId}`, "/padres", "/padres/agenda", "/padres/avisos"]) {
    revalidatePath(path);
  }
}
