import { and, desc, inArray, isNotNull } from "drizzle-orm";

import { db } from "@/db";
import { callups, matches, tournaments, trainingSessions } from "@/db/schema";
import type { getMyChildren } from "@/lib/guardians";

type Child = Awaited<ReturnType<typeof getMyChildren>>[number];
export type AgendaFilter = "todos" | "partidos" | "entrenamientos";

export async function getFamilyAgenda(children: Child[], filter: AgendaFilter) {
  const teamIds = [...new Set(children.flatMap((child) => child.teamId ? [child.teamId] : []))];
  if (!teamIds.length) return { events: [], responses: [], competitions: [] };

  const [games, sessions, responses] = await Promise.all([
    filter === "entrenamientos" ? [] : db.query.matches.findMany({
      where: inArray(matches.teamId, teamIds),
      columns: {
        id: true, opponentName: true, isHome: true, kickoffAt: true, status: true,
        teamId: true, tournamentId: true, location: true, mapUrl: true, requiredUniform: true,
        scorekeeperUserId: true, ourScore: true, opponentScore: true,
      },
      with: { team: { columns: { name: true } } },
    }),
    filter === "partidos" ? [] : db.query.trainingSessions.findMany({
      where: inArray(trainingSessions.teamId, teamIds),
      columns: { id: true, teamId: true, kind: true, title: true, startsAt: true, location: true },
      with: { team: { columns: { name: true } } },
    }),
    filter === "entrenamientos" ? [] : db.query.callups.findMany({
      where: and(inArray(callups.studentId, children.map((child) => child.id)), isNotNull(callups.matchId)),
      columns: { id: true, matchId: true, studentId: true, rsvp: true },
    }),
  ]);

  const tournamentIds = [...new Set(games.flatMap((game) => game.tournamentId ? [game.tournamentId] : []))];
  const competitions = tournamentIds.length ? await db.query.tournaments.findMany({
    where: inArray(tournaments.id, tournamentIds),
    columns: { id: true, name: true, format: true },
    with: { standings: true },
    orderBy: [desc(tournaments.startsOn), desc(tournaments.createdAt)],
  }) : [];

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
