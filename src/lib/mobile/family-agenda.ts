import { createHmac, timingSafeEqual } from "node:crypto";
import { and, inArray } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { attendance } from "@/db/schema";
import type { AttendanceStatus } from "@/lib/attendance";

import { getFamilyAgenda, locationHref } from "@/app/padres/agenda/data";
import { requireFamilyScope } from "@/lib/mobile/family-scope";
import { MobileApiError } from "@/lib/mobile/http";

export const SCHOOL_TIME_ZONE = "America/Mexico_City";
export const AGENDA_PAGE_SIZE = 50;
const MAX_AGENDA_DAYS = 31;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type MobileAgendaEventKind = "match" | "training" | "event";

export type MobileAgendaChildEntry = {
  studentId: string;
  displayName: string;
  attendanceStatus?: AttendanceStatus;
  callupId: string | null;
  rsvp: "pending" | "yes" | "no" | null;
};

export type MobileAgendaEvent = {
  id: string;
  kind: MobileAgendaEventKind;
  schoolId: string;
  teamName: string;
  title: string;
  startsAtLocal: string;
  timeZone: string;
  location: string | null;
  mapUrl: string | null;
  requiredUniform: string | null;
  status: "scheduled" | "played" | "canceled" | "postponed";
  score: { ours: number; opponent: number } | null;
  canCapture?: boolean;
  children: MobileAgendaChildEntry[];
};

export type MobileFamilyAgendaResponse = {
  events: MobileAgendaEvent[];
  nextCursor: string | null;
};

const dateQuerySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const agendaQuerySchema = z.object({
  schoolId: z.string().trim().min(1),
  from: dateQuerySchema,
  until: dateQuerySchema,
  cursor: z.string().min(1).optional(),
});

type CursorPayload = {
  u: string;
  scope: string;
  q: string;
  from: string;
  until: string;
  after: {
    startsAtLocal: string;
    kind: MobileAgendaEventKind;
    id: string;
  };
};

const cursorPayloadSchema = z.object({
  u: z.string().min(1),
  scope: z.string(),
  q: z.string().min(1),
  from: dateQuerySchema,
  until: dateQuerySchema,
  after: z.object({
    startsAtLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/),
    kind: z.enum(["match", "training", "event"]),
    id: z.string().min(1),
  }),
});

function cursorSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET es requerido para firmar cursores.");
  }
  return secret;
}

export function parseStrictCalendarDate(ymd: string): {
  civilStart: Date;
  utcMidnightMs: number;
} | null {
  const [y, m, d] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  if (
    utc.getUTCFullYear() !== y ||
    utc.getUTCMonth() !== m - 1 ||
    utc.getUTCDate() !== d
  ) {
    return null;
  }
  return {
    civilStart: new Date(y, m - 1, d, 0, 0, 0, 0),
    utcMidnightMs: utc.getTime(),
  };
}

export function formatStartsAtLocal(date: Date): string {
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const pad4 = (n: number) => String(n).padStart(4, "0");
  return `${pad4(date.getFullYear())}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate()
  )}T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(
    date.getSeconds()
  )}`;
}

function compareEventOrder(
  a: { startsAtLocal: string; kind: MobileAgendaEventKind; id: string },
  b: { startsAtLocal: string; kind: MobileAgendaEventKind; id: string }
): number {
  return (
    a.startsAtLocal.localeCompare(b.startsAtLocal) ||
    a.kind.localeCompare(b.kind) ||
    a.id.localeCompare(b.id)
  );
}

function encodeCursor(payload: CursorPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = createHmac("sha256", cursorSecret())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${sig}`;
}

function decodeAndVerifyCursor(
  rawCursor: string,
  expected: Omit<CursorPayload, "after">
): CursorPayload["after"] {
  const parts = rawCursor.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new MobileApiError(422, "INVALID_CURSOR", "Cursor inválido.");
  }

  const [encodedPayload, incomingSig] = parts;
  const expectedSig = createHmac("sha256", cursorSecret())
    .update(encodedPayload)
    .digest("base64url");

  const sigA = Buffer.from(incomingSig, "utf8");
  const sigB = Buffer.from(expectedSig, "utf8");
  if (sigA.length !== sigB.length || !timingSafeEqual(sigA, sigB)) {
    throw new MobileApiError(422, "INVALID_CURSOR", "Cursor inválido.");
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    );
  } catch {
    throw new MobileApiError(422, "INVALID_CURSOR", "Cursor inválido.");
  }

  const parsed = cursorPayloadSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new MobileApiError(422, "INVALID_CURSOR", "Cursor inválido.");
  }

  const data = parsed.data;
  if (
    data.u !== expected.u ||
    data.scope !== expected.scope ||
    data.q !== expected.q ||
    data.from !== expected.from ||
    data.until !== expected.until
  ) {
    throw new MobileApiError(
      422,
      "INVALID_CURSOR",
      "El cursor no coincide con la cuenta, filtros o alcance actual."
    );
  }

  return data.after;
}

export async function listMobileFamilyAgenda(
  userId: string,
  searchParams: URLSearchParams
): Promise<MobileFamilyAgendaResponse> {
  for (const key of searchParams.keys()) {
    if (!["schoolId", "from", "until", "cursor"].includes(key)) {
      throw new MobileApiError(
        422,
        "INVALID_QUERY",
        `Parámetro no admitido: ${key}.`
      );
    }
  }

  const parsedQuery = agendaQuerySchema.safeParse({
    schoolId: searchParams.get("schoolId") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    until: searchParams.get("until") ?? undefined,
    cursor: searchParams.get("cursor") ?? undefined,
  });

  if (!parsedQuery.success) {
    throw new MobileApiError(
      422,
      "INVALID_QUERY",
      "Especifica schoolId y un intervalo válido [from, until) en formato YYYY-MM-DD."
    );
  }

  const { schoolId, from, until, cursor } = parsedQuery.data;
  const fromDate = parseStrictCalendarDate(from);
  const untilDate = parseStrictCalendarDate(until);
  if (!fromDate || !untilDate) {
    throw new MobileApiError(
      422,
      "INVALID_DATE_RANGE",
      "Las fechas from y until deben existir en el calendario."
    );
  }

  const diffDays = Math.round(
    (untilDate.utcMidnightMs - fromDate.utcMidnightMs) / MS_PER_DAY
  );
  if (diffDays < 1 || diffDays > MAX_AGENDA_DAYS) {
    throw new MobileApiError(
      422,
      "INVALID_DATE_RANGE",
      "El intervalo [from, until) debe abarcar entre 1 y 31 días."
    );
  }

  // 1. Filtrar hijos vinculados autorizados antes de consultar eventos.
  const { linkedChildren, authorizedSchoolIds, targetSchoolIds } =
    await requireFamilyScope(userId, schoolId);

  const scopeFingerprint = authorizedSchoolIds.join(",");
  const afterKey = cursor
    ? decodeAndVerifyCursor(cursor, {
        u: userId,
        scope: scopeFingerprint,
        q: schoolId,
        from,
        until,
      })
    : null;

  const firstNameCounts = new Map<string, number>();
  for (const child of linkedChildren) {
    firstNameCounts.set(
      child.firstName,
      (firstNameCounts.get(child.firstName) ?? 0) + 1
    );
  }
  const childDisplayName = (child: (typeof linkedChildren)[number]) =>
    (firstNameCounts.get(child.firstName) ?? 0) > 1
      ? `${child.firstName} ${child.lastName}`
      : child.firstName;

  const scopedChildren = linkedChildren.filter(
    (child) =>
      child.status === "active" &&
      targetSchoolIds.includes(child.schoolId) &&
      child.teamId !== null
  );

  if (scopedChildren.length === 0) {
    return { events: [], nextCursor: null };
  }

  const { events: rawEvents, responses } = await getFamilyAgenda(
    scopedChildren,
    "todos",
    {
      schoolIds: targetSchoolIds,
      from: fromDate.civilStart,
      until: untilDate.civilStart,
      includeSessionCallups: true,
    }
  );

  const callupByMatchStudent = new Map<
    string,
    { id: string; rsvp: "pending" | "yes" | "no" }
  >();
  const callupBySessionStudent = new Map<
    string,
    { id: string; rsvp: "pending" | "yes" | "no" }
  >();

  for (const row of responses) {
    if (row.matchId) {
      callupByMatchStudent.set(`${row.matchId}:${row.studentId}`, {
        id: row.id,
        rsvp: row.rsvp,
      });
    } else if (row.sessionId) {
      callupBySessionStudent.set(`${row.sessionId}:${row.studentId}`, {
        id: row.id,
        rsvp: row.rsvp,
      });
    }
  }

  const sessionIds = rawEvents.filter((event) => event.kind !== "match").map((event) => event.id);
  const marks = sessionIds.length ? await db.query.attendance.findMany({
    where: and(
      inArray(attendance.schoolId, targetSchoolIds),
      inArray(attendance.sessionId, sessionIds),
      inArray(attendance.studentId, scopedChildren.map((child) => child.id)),
    ),
    columns: { schoolId: true, sessionId: true, studentId: true, status: true },
  }) : [];
  const marksByChild = new Map(marks.map((mark) => [
    JSON.stringify([mark.schoolId, mark.sessionId, mark.studentId]), mark.status,
  ]));

  const mapped: MobileAgendaEvent[] = [];

  for (const event of rawEvents) {
    const eventChildren = scopedChildren
      .filter(
        (child) =>
          child.schoolId === event.schoolId && child.teamId === event.teamId
      )
      .map((child) => {
        const displayName = childDisplayName(child);
        const callup =
          event.kind === "match"
            ? event.status === "scheduled"
              ? callupByMatchStudent.get(`${event.id}:${child.id}`)
              : undefined
            : callupBySessionStudent.get(`${event.id}:${child.id}`);

        const attendanceStatus = event.kind === "match" ? undefined :
          marksByChild.get(JSON.stringify([event.schoolId, event.id, child.id]));
        return {
          studentId: child.id,
          ...(attendanceStatus ? { attendanceStatus } : {}),
          displayName,
          callupId: callup ? callup.id : null,
          rsvp: callup ? callup.rsvp : null,
        };
      })
      .sort(
        (a, b) =>
          a.displayName.localeCompare(b.displayName, "es-MX") ||
          a.studentId.localeCompare(b.studentId)
      );

    if (eventChildren.length === 0) continue;

    const kind: MobileAgendaEventKind =
      event.kind === "match" ? "match" : event.activity;
    const title =
      event.kind === "match"
        ? `${event.isHome ? "vs." : "Visita a"} ${event.opponentName}`
        : event.title;

    mapped.push({
      id: event.id,
      kind,
      schoolId: event.schoolId,
      teamName: event.team.name,
      title,
      startsAtLocal: formatStartsAtLocal(event.date),
      timeZone: SCHOOL_TIME_ZONE,
      location: event.location ?? null,
      mapUrl:
        locationHref(
          event,
          scopedChildren.find((child) => child.schoolId === event.schoolId)
            ?.tenant.city
        ) ?? null,
      requiredUniform:
        event.kind === "match" ? event.requiredUniform : null,
      status: event.kind === "match" ? event.status : "scheduled",
      score:
        event.kind === "match" &&
        event.status === "played" &&
        event.ourScore !== null &&
        event.opponentScore !== null
          ? { ours: event.ourScore, opponent: event.opponentScore }
          : null,
      ...(event.kind === "match" && event.scorekeeperUserId === userId ? { canCapture: true } : {}),
      children: eventChildren,
    });
  }

  mapped.sort(compareEventOrder);

  const filtered = afterKey
    ? mapped.filter((item) => compareEventOrder(item, afterKey) > 0)
    : mapped;

  const pageItems = filtered.slice(0, AGENDA_PAGE_SIZE);
  const hasMore = filtered.length > AGENDA_PAGE_SIZE;
  const lastItem = pageItems[pageItems.length - 1];

  const nextCursor =
    hasMore && lastItem
      ? encodeCursor({
          u: userId,
          scope: scopeFingerprint,
          q: schoolId,
          from,
          until,
          after: {
            startsAtLocal: lastItem.startsAtLocal,
            kind: lastItem.kind,
            id: lastItem.id,
          },
        })
      : null;

  return {
    events: pageItems,
    nextCursor,
  };
}
