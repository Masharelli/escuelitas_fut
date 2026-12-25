import { eq } from "drizzle-orm";

import { matches, trainingSessions } from "@/db/schema";
import { SESSION_KIND_LABELS, type SessionKind } from "@/lib/attendance";
import { schoolNow } from "@/lib/calendar";
import { setCallups } from "@/lib/callups";
import { formatKickoff, toDatetimeLocal } from "@/lib/competition";
import { syncOwnStanding } from "@/lib/match-events";
import { guardiansOfStudents, guardiansOfTeam, notifyUsers } from "@/lib/notifications";
import { tenantDb } from "@/lib/tenant-db";

type Team = { id: string; name: string };
type Session = typeof trainingSessions.$inferSelect;
type Match = typeof matches.$inferSelect;

export type SessionDetails = {
  kind: SessionKind;
  title?: string | null;
  startsAt: Date;
  location?: string | null;
};

export type MatchDetails = {
  opponentName: string;
  kickoffAt: Date;
  isHome: boolean;
  location?: string | null;
  mapUrl?: string | null;
  requiredUniform?: string | null;
};

export type PlayerResult = {
  studentId: string;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  minutesPlayed: number;
};

export async function scheduleSession(schoolId: string, team: Team, input: SessionDetails) {
  const { kind, startsAt } = input;
  const title = input.title?.trim() || SESSION_KIND_LABELS[kind];
  const location = input.location?.trim() || null;
  const id = crypto.randomUUID();
  await tenantDb(schoolId).sessions.insert({ id, teamId: team.id, kind, title, startsAt, location });
  await notifyUsers(await guardiansOfTeam(team.id, schoolId), {
    schoolId,
    type: "session_upcoming",
    title: `Nuevo ${SESSION_KIND_LABELS[kind].toLowerCase()}: ${title}`,
    body: `${team.name} · ${formatKickoff(startsAt)}${location ? ` · ${location}` : ""}`,
    link: "/padres/entrenamientos",
  });
  return id;
}

export async function rescheduleSession(session: Session, team: Team | undefined, input: SessionDetails) {
  const { kind, startsAt } = input;
  const moved = toDatetimeLocal(startsAt) !== toDatetimeLocal(session.startsAt);
  const title = input.title?.trim() || SESSION_KIND_LABELS[kind];
  const location = input.location?.trim() || null;
  await tenantDb(session.schoolId).sessions.updateById(session.id, {
    kind, title, location, ...(moved ? { startsAt } : {}),
  });
  if (startsAt > schoolNow() && (moved || location !== session.location)) {
    await notifyUsers(await guardiansOfTeam(session.teamId, session.schoolId), {
      schoolId: session.schoolId,
      type: "session_upcoming",
      title: `${moved ? "Nueva fecha" : "Cambio de lugar"}: ${title}`,
      body: `${team ? `${team.name} · ` : ""}${formatKickoff(startsAt)}${location ? ` · ${location}` : ""}`,
      link: "/padres/agenda?tipo=entrenamientos",
    });
  }
}

function matchDetails(input: MatchDetails) {
  return {
    opponentName: input.opponentName.trim(), isHome: input.isHome,
    location: input.location?.trim() || null, mapUrl: input.mapUrl?.trim() || null,
    requiredUniform: input.requiredUniform?.trim() || null,
  };
}

export async function insertMatch(schoolId: string, teamId: string, input: MatchDetails, tournamentId: string | null) {
  const id = crypto.randomUUID();
  await tenantDb(schoolId).matches.insert({ id, teamId, tournamentId, kickoffAt: input.kickoffAt, ...matchDetails(input) });
  return id;
}

export async function notifyMatchChange(
  match: Pick<Match, "schoolId" | "teamId" | "opponentName" | "isHome">,
  teamName: string, heading: string, body: string,
) {
  await notifyUsers(await guardiansOfTeam(match.teamId, match.schoolId), {
    schoolId: match.schoolId,
    type: "match_upcoming",
    title: `${heading}: ${teamName} ${match.isHome ? "vs" : "@"} ${match.opponentName}`,
    body,
    link: "/padres/agenda?tipo=partidos",
  });
}

export async function rescheduleMatch(match: Match & { team: Team }, input: MatchDetails) {
  const { kickoffAt } = input;
  const moved = toDatetimeLocal(kickoffAt) !== toDatetimeLocal(match.kickoffAt);
  const status = moved && match.status === "postponed" ? "scheduled" : match.status;
  const details = matchDetails(input);
  await tenantDb(match.schoolId).matches.updateById(match.id, {
    ...details, status, ...(moved ? { kickoffAt } : {}),
  });
  if (status === "scheduled" && kickoffAt > schoolNow() && (moved || details.location !== match.location)) {
    await notifyMatchChange(
      { ...match, ...details }, match.team.name, moved ? "Nueva fecha" : "Cambio de lugar",
      `${formatKickoff(kickoffAt)}${details.location ? ` · ${details.location}` : ""}. Revisa tu respuesta a la convocatoria.`,
    );
  }
}

export async function recordMatchResult(match: Match, ourScore: number, opponentScore: number, rows: PlayerResult[]) {
  const tdb = tenantDb(match.schoolId);
  const previous = await tdb.matchPlayerStats.replaceForMatch(match.id, rows.filter((r) =>
    r.goals || r.assists || r.yellowCards || r.redCards || r.minutesPlayed,
  ), { ourScore, opponentScore });

  const team = await tdb.teams.findById(match.teamId);
  if (!team) return;
  await syncOwnStanding({ ...match, team }, { keepLonger: true });
  if (previous.status === "played" && previous.ourScore === ourScore && previous.opponentScore === opponentScore) return;
  const outcome = ourScore > opponentScore ? "Victoria" : ourScore < opponentScore ? "Derrota" : "Empate";
  const scoreline = match.isHome
    ? `${team.name} ${ourScore}-${opponentScore} ${match.opponentName}`
    : `${match.opponentName} ${opponentScore}-${ourScore} ${team.name}`;
  await notifyUsers(await guardiansOfTeam(team.id, match.schoolId), {
    schoolId: match.schoolId, type: "match_result", title: `${outcome}: ${scoreline}`,
    body: `Ya está disponible el resultado del partido de ${team.name}.`,
    link: "/padres/partidos",
  });
}

export type CoachEvent = (Match | Session) & { team: Team };

export async function findCoachEvent(schoolId: string, kind: "match" | "session", id: string): Promise<CoachEvent | undefined> {
  const tdb = tenantDb(schoolId);
  return kind === "match"
    ? tdb.matches.findFirst({ where: eq(matches.id, id), with: { team: true } })
    : tdb.sessions.findFirst({ where: eq(trainingSessions.id, id), with: { team: true } });
}

export async function saveEventCallups(event: CoachEvent, studentIds: string[]) {
  const isMatch = "kickoffAt" in event;
  const { addedStudentIds } = await setCallups({
    schoolId: event.schoolId,
    ...(isMatch ? { matchId: event.id } : { sessionId: event.id }),
  }, studentIds);
  const title = isMatch
    ? `${event.team.name} ${event.isHome ? "vs" : "@"} ${event.opponentName}`
    : `${event.title} · ${event.team.name}`;
  const guardians = await guardiansOfStudents(addedStudentIds);
  await notifyUsers([...guardians.values()].flat(), {
    schoolId: event.schoolId,
    type: isMatch ? "match_upcoming" : "session_upcoming",
    title: `Convocatoria: ${title}`,
    body: `Tu hijo(a) fue convocado(a). ${formatKickoff(isMatch ? event.kickoffAt : event.startsAt)}. Confirma su asistencia.`,
    link: isMatch ? "/padres/partidos" : "/padres/entrenamientos",
  });
}
