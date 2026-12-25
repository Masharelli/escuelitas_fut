import { and, asc, eq } from "drizzle-orm";

import { db } from "@/db";
import {
  matchEvents,
  matches,
  matchPlayerStats,
  memberships,
  coachTeams,
  students,
  tournamentStandings,
} from "@/db/schema";
import { tenantDb } from "@/lib/tenant-db";
import { teamRecord } from "@/lib/competition";
import { assertStudentRoster } from "@/lib/roster";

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
export async function getMatchForScorekeeper(matchId: string, userId: string) {
  const match = await db.query.matches.findFirst({
    where: eq(matches.id, matchId),
    with: { team: true },
  });
  if (!match) return null;
  if (match.scorekeeperUserId === userId) return match;

  const membership = await db.query.memberships.findFirst({
    where: and(
      eq(memberships.userId, userId),
      eq(memberships.schoolId, match.schoolId)
    ),
  });
  if (membership?.role === "owner" || membership?.role === "admin") return match;
  if (membership?.role === "coach") {
    const link = await db.query.coachTeams.findFirst({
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
export async function getMatchEvents(schoolId: string, matchId: string) {
  return db.query.matchEvents.findMany({
    where: and(
      eq(matchEvents.schoolId, schoolId),
      eq(matchEvents.matchId, matchId)
    ),
    with: { student: { columns: { firstName: true, lastName: true } } },
    orderBy: [asc(matchEvents.createdAt)],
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

/** Inserta un evento y devuelve la fila creada. */
export async function addMatchEvent(values: {
  schoolId: string;
  matchId: string;
  type: MatchEventType;
  minute?: number | null;
  studentId?: string | null;
}) {
  const match = await tenantDb(values.schoolId).matches.findById(values.matchId);
  if (!match) throw new Error("Partido no encontrado");
  await assertStudentRoster(values.schoolId, match.teamId, values.studentId ? [values.studentId] : []);
  const [created] = await db
    .insert(matchEvents)
    .values({
      schoolId: values.schoolId,
      matchId: values.matchId,
      type: values.type,
      minute: values.minute ?? null,
      studentId: values.studentId ?? null,
    })
    .returning();
  return created;
}

/** Borra un evento (dentro de la escuela). */
export async function deleteMatchEvent(id: string, schoolId: string, matchId: string) {
  await db
    .delete(matchEvents)
    .where(and(eq(matchEvents.id, id), eq(matchEvents.schoolId, schoolId), eq(matchEvents.matchId, matchId)));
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
export async function finalizeMatch(match: ScoredMatch) {
  const tdb = tenantDb(match.schoolId);
  const events = await getMatchEvents(match.schoolId, match.id);
  const { ours, opp } = liveScore(events);

  await tdb.matches.updateById(match.id, {
    status: "played",
    ourScore: ours,
    opponentScore: opp,
  });

  const [saved, roster] = await Promise.all([
    tdb.matchPlayerStats.findMany({ where: eq(matchPlayerStats.matchId, match.id) }),
    tdb.students.findMany({ where: eq(students.teamId, match.teamId), columns: { id: true } }),
  ]);
  const onTeam = new Set(roster.map((student) => student.id));
  const emptyStats = { goals: 0, yellowCards: 0, redCards: 0, assists: 0, minutesPlayed: 0 };
  const byStudent = new Map<string, typeof emptyStats>();
  for (const { studentId, assists, minutesPlayed } of saved) {
    if (onTeam.has(studentId) && (assists || minutesPlayed)) {
      byStudent.set(studentId, { ...emptyStats, assists, minutesPlayed });
    }
  }
  for (const e of events) {
    if (!e.studentId) continue;
    const s = byStudent.get(e.studentId) ?? { ...emptyStats };
    if (e.type === "goal") s.goals++;
    else if (e.type === "yellow") s.yellowCards++;
    else if (e.type === "red") s.redCards++;
    byStudent.set(e.studentId, s);
  }
  await tdb.matchPlayerStats.replaceForMatch(
    match.id,
    [...byStudent.entries()].map(([studentId, s]) => ({ studentId, ...s }))
  );
  await syncOwnStanding(match);
}

/**
 * Quita un evento. Si el marcador guardado salió de la captura en vivo, lo
 * recalcula; al quitar el final, el partido vuelve a quedar en curso. Un
 * resultado corregido a mano no se toca.
 */
export async function removeMatchEvent(
  match: ScoredMatch & { status: string; ourScore: number | null; opponentScore: number | null },
  eventId: string
) {
  const before = await getMatchEvents(match.schoolId, match.id);
  if (!before.some((e) => e.id === eventId)) return;
  await deleteMatchEvent(eventId, match.schoolId, match.id);

  const score = liveScore(before);
  const fromLive = match.status === "played"
    && before.some((e) => e.type === "full_time")
    && match.ourScore === score.ours
    && match.opponentScore === score.opp;
  if (!fromLive) return;

  if (before.some((e) => e.id !== eventId && e.type === "full_time")) {
    await finalizeMatch(match);
    return;
  }
  await tenantDb(match.schoolId).matches.updateById(match.id, {
    status: "scheduled",
    ourScore: null,
    opponentScore: null,
  });
  await syncOwnStanding(match);
}

/**
 * Recalcula la fila de nuestro equipo en la tabla del torneo con sus partidos
 * jugados (los rivales se capturan a mano o con la foto de la liga). Con
 * `keepLonger` respeta una fila que ya cuenta más partidos de los registrados
 * aquí, porque la escuela la lleva a mano.
 */
export async function syncOwnStanding(
  match: Omit<ScoredMatch, "id">,
  { keepLonger = false } = {}
) {
  if (!match.tournamentId) return;
  const tdb = tenantDb(match.schoolId);
  const [games, rows] = await Promise.all([
    tdb.matches.findMany({
      where: eq(matches.tournamentId, match.tournamentId),
      columns: { teamId: true, status: true, ourScore: true, opponentScore: true },
    }),
    tdb.tournamentStandings.findMany({
      where: and(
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
    await tdb.tournamentStandings.updateById(existing.id, record);
  } else if (r.pj > 0) {
    await tdb.tournamentStandings.insert({
      tournamentId: match.tournamentId,
      teamName: match.team.name,
      isOurs: true,
      ...record,
    });
  }
}
