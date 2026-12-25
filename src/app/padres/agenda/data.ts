import { and, desc, gte, inArray, isNotNull, lt, or, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { callups, matches, tournaments, trainingSessions } from "@/db/schema";
import type { getMyChildren } from "@/lib/guardians";

type Child = Awaited<ReturnType<typeof getMyChildren>>[number];
export type AgendaFilter = "todos" | "partidos" | "entrenamientos";

export type FamilyAgendaQueryOptions = {
  schoolIds?: string[];
  from?: Date;
  until?: Date;
  includeSessionCallups?: boolean;
};

export async function getFamilyAgenda(
  children: Child[],
  filter: AgendaFilter,
  options?: FamilyAgendaQueryOptions
) {
  const teamIds = [
    ...new Set(children.flatMap((child) => (child.teamId ? [child.teamId] : []))),
  ];
  const schoolIds =
    options?.schoolIds ??
    [...new Set(children.map((child) => child.schoolId))];

  if (!teamIds.length || !schoolIds.length) {
    return { events: [], responses: [], competitions: [] };
  }

  const matchConditions: SQL[] = [
    inArray(matches.schoolId, schoolIds),
    inArray(matches.teamId, teamIds),
  ];
  if (options?.from) matchConditions.push(gte(matches.kickoffAt, options.from));
  if (options?.until) matchConditions.push(lt(matches.kickoffAt, options.until));

  const sessionConditions: SQL[] = [
    inArray(trainingSessions.schoolId, schoolIds),
    inArray(trainingSessions.teamId, teamIds),
  ];
  if (options?.from) {
    sessionConditions.push(gte(trainingSessions.startsAt, options.from));
  }
  if (options?.until) {
    sessionConditions.push(lt(trainingSessions.startsAt, options.until));
  }

  const childIds = children.map((child) => child.id);
  const callupEventCondition = options?.includeSessionCallups
    ? or(isNotNull(callups.matchId), isNotNull(callups.sessionId))
    : isNotNull(callups.matchId);

  const [games, sessions, responses] = await Promise.all([
    filter === "entrenamientos"
      ? []
      : db.query.matches.findMany({
          where: and(...matchConditions),
          columns: {
            id: true,
            schoolId: true,
            opponentName: true,
            isHome: true,
            kickoffAt: true,
            status: true,
            teamId: true,
            tournamentId: true,
            location: true,
            mapUrl: true,
            requiredUniform: true,
            scorekeeperUserId: true,
            ourScore: true,
            opponentScore: true,
          },
          with: { team: { columns: { name: true } } },
        }),
    filter === "partidos"
      ? []
      : db.query.trainingSessions.findMany({
          where: and(...sessionConditions),
          columns: {
            id: true,
            schoolId: true,
            teamId: true,
            kind: true,
            title: true,
            startsAt: true,
            location: true,
          },
          with: { team: { columns: { name: true } } },
        }),
    filter === "entrenamientos" && !options?.includeSessionCallups
      ? []
      : db.query.callups.findMany({
          where: and(
            inArray(callups.schoolId, schoolIds),
            inArray(callups.studentId, childIds),
            callupEventCondition
          ),
          columns: {
            id: true,
            schoolId: true,
            matchId: true,
            sessionId: true,
            studentId: true,
            rsvp: true,
          },
        }),
  ]);

  const tournamentIds = [
    ...new Set(games.flatMap((game) => (game.tournamentId ? [game.tournamentId] : []))),
  ];
  const competitions = tournamentIds.length
    ? await db.query.tournaments.findMany({
        where: and(
          inArray(tournaments.schoolId, schoolIds),
          inArray(tournaments.id, tournamentIds)
        ),
        columns: { id: true, name: true, format: true },
        with: { standings: true },
        orderBy: [desc(tournaments.startsOn), desc(tournaments.createdAt)],
      })
    : [];

  const events = [
    ...games.map((game) => ({
      kind: "match" as const,
      date: game.kickoffAt,
      ...game,
    })),
    ...sessions.map((session) => ({
      ...session,
      activity: session.kind,
      kind: "session" as const,
      date: session.startsAt,
    })),
  ];

  return { events, responses, competitions };
}

export type AgendaEvent = Awaited<ReturnType<typeof getFamilyAgenda>>["events"][number];
export type AgendaResponse = Awaited<ReturnType<typeof getFamilyAgenda>>["responses"][number];
export type AgendaCompetition = Awaited<ReturnType<typeof getFamilyAgenda>>["competitions"][number];

/** Mapa del evento: el enlace de la escuela o una búsqueda por sede y ciudad. */
export function locationHref(event: AgendaEvent, city?: string | null) {
  const map = event.kind === "match" && event.mapUrl ? URL.parse(event.mapUrl) : null;
  if (map?.protocol === "https:" || map?.protocol === "http:") return map.href;
  if (!event.location) return undefined;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([event.location, city].filter(Boolean).join(", "))}`;
}
