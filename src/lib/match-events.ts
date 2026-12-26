import { and, asc, eq } from "drizzle-orm";

import { db } from "@/db";
import {
  matchEvents,
  schools,
  guardianships,
  matches,
  matchPlayerStats,
  memberships,
  coachTeams,
  students,
  tournaments,
  tournamentStandings,
} from "@/db/schema";
import { hasInstitutionAccess } from "@/lib/plan";
import { guardiansOfStudents, insertNotifications, emailNotifications } from "@/lib/notifications";
import { teamRecord } from "@/lib/competition";

export type MatchEventType =
  | "goal"
  | "goal_opponent"
  | "yellow"
  | "red"
  | "kick_off"
  | "half_time"
  | "second_half"
  | "full_time";

/** Eventos de fase del partido (sin jugador ni minuto obligatorio). */
export const PHASE_EVENTS: MatchEventType[] = [
  "kick_off",
  "half_time",
  "second_half",
  "full_time",
];

/**
 * Devuelve el partido (con equipo) si el usuario puede capturarlo en vivo: es
 * el "papá estadístico" designado, o staff (owner/admin de la escuela, o coach
 * del equipo). Devuelve null si no tiene permiso o el partido no existe.
 */
type MatchExecutor = Pick<typeof db, "query" | "insert" | "update" | "delete" | "select">;

export async function getMatchForScorekeeper(matchId: string, userId: string, executor: MatchExecutor = db) {
  const match = await executor.query.matches.findFirst({
    where: eq(matches.id, matchId),
    with: { team: true },
  });
  if (!match) return null;
  const school = await executor.query.schools.findFirst({ where: eq(schools.id, match.schoolId) });
  if (!school || school.kind !== "academy" || !hasInstitutionAccess(school)) return null;
  if (match.scorekeeperUserId === userId) {
    const linked = await executor.select({ id: guardianships.id }).from(guardianships)
      .innerJoin(students, eq(guardianships.studentId, students.id))
      .where(and(eq(guardianships.userId, userId), eq(students.schoolId, match.schoolId),
        eq(students.teamId, match.teamId), eq(students.status, "active"))).limit(1);
    if (linked.length) return match;
  }

  const membership = await executor.query.memberships.findFirst({
    where: and(
      eq(memberships.userId, userId),
      eq(memberships.schoolId, match.schoolId)
    ),
  });
  if (membership?.role === "owner" || membership?.role === "admin") return match;
  if (membership?.role === "coach") {
    const link = await executor.query.coachTeams.findFirst({
      where: and(
        eq(coachTeams.userId, userId),
        eq(coachTeams.schoolId, match.schoolId),
        eq(coachTeams.teamId, match.teamId)
      ),
    });
    if (link) return match;
  }
  return null;
}

/** Eventos de un partido en orden cronológico (con el alumno relacionado). */
export async function getMatchEvents(schoolId: string, matchId: string, executor: MatchExecutor = db) {
  return executor.query.matchEvents.findMany({
    where: and(
      eq(matchEvents.schoolId, schoolId),
      eq(matchEvents.matchId, matchId)
    ),
    with: { student: { columns: { firstName: true, lastName: true } } },
    orderBy: [asc(matchEvents.createdAt), asc(matchEvents.id)],
  });
}

/** Marcador parcial (nuestro - rival) a partir de los goles registrados. */
export function liveScore(events: { type: string }[]) {
  let ours = 0;
  let opp = 0;
  for (const e of events) {
    if (e.type === "goal") ours++;
    else if (e.type === "goal_opponent") opp++;
  }
  return { ours, opp };
}

type ScoredMatch = {
  id: string;
  schoolId: string;
  teamId: string;
  tournamentId: string | null;
  team: { name: string };
};

/**
 * Finaliza el partido a partir de los eventos capturados en vivo: fija el
 * marcador y el estado "jugado", genera las estadísticas por jugador
 * (goles/tarjetas) y actualiza la fila de NUESTRO equipo en la tabla del
 * torneo. Conserva asistencias y minutos, que solo se capturan a mano.
 */
async function saveLiveResult(
  match: ScoredMatch,
  events: Awaited<ReturnType<typeof getMatchEvents>>,
  executor: MatchExecutor,
  finished: boolean,
) {
  const { ours, opp } = liveScore(events);
  const matchScope = and(eq(matches.id, match.id), eq(matches.schoolId, match.schoolId));
  const statScope = and(eq(matchPlayerStats.matchId, match.id), eq(matchPlayerStats.schoolId, match.schoolId));
  await executor.update(matches).set({
    status: finished ? "played" : "scheduled",
    ourScore: finished ? ours : null,
    opponentScore: finished ? opp : null,
  }).where(matchScope);

  const [saved, roster] = await Promise.all([
    executor.query.matchPlayerStats.findMany({ where: statScope }),
    executor.query.students.findMany({ where: and(eq(students.teamId, match.teamId),
      eq(students.schoolId, match.schoolId)), columns: { id: true } }),
  ]);
  const onTeam = new Set(roster.map((student) => student.id));
  const emptyStats = { goals: 0, yellowCards: 0, redCards: 0, assists: 0, minutesPlayed: 0 };
  const byStudent = new Map<string, typeof emptyStats>();
  for (const { studentId, assists, minutesPlayed } of saved) {
    if (onTeam.has(studentId) && (assists || minutesPlayed)) {
      byStudent.set(studentId, { ...emptyStats, assists, minutesPlayed });
    }
  }
  for (const event of events) {
    if (!event.studentId || !onTeam.has(event.studentId)) continue;
    const stat = byStudent.get(event.studentId) ?? { ...emptyStats };
    if (event.type === "goal") stat.goals++;
    else if (event.type === "yellow") stat.yellowCards++;
    else if (event.type === "red") stat.redCards++;
    byStudent.set(event.studentId, stat);
  }
  await executor.delete(matchPlayerStats).where(statScope);
  if (byStudent.size) {
    await executor.insert(matchPlayerStats).values([...byStudent].map(([studentId, stat]) => ({
      ...stat, studentId, schoolId: match.schoolId, matchId: match.id,
    })));
  }
  await syncOwnStanding(match, {}, executor);
}

export class MatchCaptureError extends Error {
  readonly reason: "unauthorized" | "closed" | "invalid" | "conflict";

  constructor(reason: MatchCaptureError["reason"]) {
    super({
      unauthorized: "Partido no disponible.",
      closed: "El partido está cerrado para capturas.",
      invalid: "El jugador o el evento no pertenece al partido.",
      conflict: "La captura ya se registró con otros datos.",
    }[reason]);
    this.reason = reason;
  }
}

type Capture = { type: MatchEventType; eventId?: string; studentId?: string | null; minute?: number | null };
const phaseNames: Partial<Record<MatchEventType, string>> = {
  kick_off: "¡Arranca el partido!", half_time: "Medio tiempo",
  second_half: "Arranca el segundo tiempo", full_time: "Final del partido",
};

async function lockCapture(matchId: string, userId: string, executor: MatchExecutor) {
  await executor.select({ id: matches.id }).from(matches).where(eq(matches.id, matchId)).for("update");
  const match = await getMatchForScorekeeper(matchId, userId, executor);
  if (!match) throw new MatchCaptureError("unauthorized");
  if (match.tournamentId) {
    await executor.select({ id: tournaments.id }).from(tournaments)
      .where(and(eq(tournaments.id, match.tournamentId), eq(tournaments.schoolId, match.schoolId))).for("update");
  }
  return match;
}

export async function captureMatchEvent(matchId: string, userId: string, capture: Capture) {
  const notice = await db.transaction(async (tx) => {
    const match = await lockCapture(matchId, userId, tx);
    const phase = PHASE_EVENTS.includes(capture.type);
    const studentId = phase || capture.type === "goal_opponent" ? null : capture.studentId ?? null;
    const minute = phase ? null : capture.minute ?? null;
    const scope = and(eq(matchEvents.schoolId, match.schoolId), eq(matchEvents.matchId, matchId));
    if (capture.eventId) {
      const previous = await tx.query.matchEvents.findFirst({ where: and(scope, eq(matchEvents.id, capture.eventId)) });
      if (previous) {
        if (previous.type !== capture.type || previous.studentId !== studentId || previous.minute !== minute) {
          throw new MatchCaptureError("conflict");
        }
        return;
      }
    }
    if (phase && await tx.query.matchEvents.findFirst({ where: and(scope, eq(matchEvents.type, capture.type)) })) return;
    if (match.status !== "scheduled" || await tx.query.matchEvents.findFirst({
      where: and(scope, eq(matchEvents.type, "full_time")),
    })) throw new MatchCaptureError("closed");

    const players = await tx.query.students.findMany({
      where: and(eq(students.schoolId, match.schoolId), eq(students.teamId, match.teamId), eq(students.status, "active")),
      columns: { id: true },
    });
    if (studentId && !players.some((player) => player.id === studentId)) throw new MatchCaptureError("invalid");
    const [created] = await tx.insert(matchEvents).values({
      id: capture.eventId, schoolId: match.schoolId, matchId, type: capture.type, minute, studentId,
    }).onConflictDoNothing().returning();
    if (!created) throw new MatchCaptureError("conflict");
    const events = await getMatchEvents(match.schoolId, matchId, tx);
    if (capture.type === "full_time") await saveLiveResult(match, events, tx, true);

    const { ours, opp } = liveScore(events);
    const scoreline = match.isHome
      ? `${match.team.name} ${ours}-${opp} ${match.opponentName}`
      : `${match.opponentName} ${opp}-${ours} ${match.team.name}`;
    const student = events.find((event) => event.id === created.id)?.student;
    const scorer = student ? `${student.firstName} ${student.lastName} · ` : "";
    const eventTitles = { goal: `Gol de ${match.team.name}`, goal_opponent: "Gol del rival", yellow: "Amarilla", red: "Roja" };
    const title = (phaseNames[capture.type] ?? eventTitles[capture.type as keyof typeof eventTitles]) +
      (minute != null ? ` · min ${minute}` : "");
    const byStudent = await guardiansOfStudents(players.map((p) => p.id), tx);
    const recipients = [...new Map([...byStudent.values()].flat().map((r) => [r.userId, r])).values()];
    const payload = { schoolId: match.schoolId, type: "match_result" as const, title,
      body: `${scorer}Marcador: ${scoreline}`, link: "/padres/partidos" };
    await insertNotifications(recipients, payload, tx);
    return { recipients, payload };
  });
  if (notice) await emailNotifications(notice.recipients, notice.payload);
}

export async function correctMatchEvent(matchId: string, userId: string, eventId: string) {
  await db.transaction(async (tx) => {
    const match = await lockCapture(matchId, userId, tx);
    const before = await getMatchEvents(match.schoolId, matchId, tx);
    if (!before.some((e) => e.id === eventId)) return;
    await tx.delete(matchEvents).where(and(eq(matchEvents.id, eventId),
      eq(matchEvents.schoolId, match.schoolId), eq(matchEvents.matchId, matchId)));
    const score = liveScore(before);
    if (match.status === "played" && before.some(e => e.type === "full_time") &&
      match.ourScore === score.ours && match.opponentScore === score.opp) {
      const after = before.filter((e) => e.id !== eventId);
      await saveLiveResult(match, after, tx, after.some((e) => e.type === "full_time"));
    }
  });
}

/**
 * Recalcula la fila de nuestro equipo en la tabla del torneo con sus partidos
 * jugados (los rivales se capturan a mano o con la foto de la liga). Con
 * `keepLonger` respeta una fila que ya cuenta más partidos de los registrados
 * aquí, porque la escuela la lleva a mano.
 */
export async function syncOwnStanding(
  match: Omit<ScoredMatch, "id">,
  { keepLonger = false } = {},
  executor: MatchExecutor = db,
) {
  if (!match.tournamentId) return;
  const [games, rows] = await Promise.all([
    executor.query.matches.findMany({
      where: and(eq(matches.tournamentId, match.tournamentId), eq(matches.schoolId, match.schoolId)),
      columns: { teamId: true, status: true, ourScore: true, opponentScore: true },
    }),
    executor.query.tournamentStandings.findMany({
      where: and(
        eq(tournamentStandings.schoolId, match.schoolId),
        eq(tournamentStandings.tournamentId, match.tournamentId),
        eq(tournamentStandings.isOurs, true)
      ),
    }),
  ]);
  const r = teamRecord(games.filter((game) => game.teamId === match.teamId));
  // Con varios equipos propios en el torneo, cada uno conserva su fila.
  const onlyTeam = games.every((game) => game.teamId === match.teamId);
  const existing = rows.find((row) => row.teamName === match.team.name)
    ?? (onlyTeam ? rows[0] : undefined);
  if (keepLonger && existing && existing.played > r.pj) return;

  const record = {
    played: r.pj,
    won: r.w,
    drawn: r.d,
    lost: r.l,
    goalsFor: r.gf,
    goalsAgainst: r.ga,
  };
  if (existing) {
    await executor.update(tournamentStandings).set(record).where(and(
      eq(tournamentStandings.id, existing.id), eq(tournamentStandings.schoolId, match.schoolId)));
  } else if (r.pj > 0) {
    await executor.insert(tournamentStandings).values({
      schoolId: match.schoolId,
      tournamentId: match.tournamentId,
      teamName: match.team.name,
      isOurs: true,
      ...record,
    });
  }
}
