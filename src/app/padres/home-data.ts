import { and, asc, eq, gte, inArray } from "drizzle-orm";

import { db } from "@/db";
import { callups, matches, students, trainingSessions } from "@/db/schema";
import type { getMyChildren } from "@/lib/guardians";

type Child = Awaited<ReturnType<typeof getMyChildren>>[number];

export async function getFamilyHomeAgenda(children: Child[], now: Date) {
  const teamIds = [...new Set(children.flatMap((child) => child.teamId ? [child.teamId] : []))];
  if (!teamIds.length) return { callup: undefined, events: [] };

  const [pending, games, sessions] = await Promise.all([
    db.select({
      id: callups.id,
      schoolId: callups.schoolId,
      matchId: matches.id,
      studentId: callups.studentId,
      opponent: matches.opponentName,
      kickoff: matches.kickoffAt,
    }).from(callups)
      .innerJoin(students, and(eq(students.id, callups.studentId), eq(students.schoolId, callups.schoolId)))
      .innerJoin(matches, and(
        eq(matches.id, callups.matchId),
        eq(matches.schoolId, callups.schoolId),
        eq(matches.teamId, students.teamId),
      ))
      .where(and(
        inArray(callups.studentId, children.map((child) => child.id)),
        eq(callups.rsvp, "pending"),
        eq(matches.status, "scheduled"),
        gte(matches.kickoffAt, now),
      ))
      .orderBy(asc(matches.kickoffAt), asc(callups.id))
      .limit(1),
    db.query.matches.findMany({
      columns: { id: true, opponentName: true, kickoffAt: true, location: true, teamId: true },
      where: and(inArray(matches.teamId, teamIds), eq(matches.status, "scheduled"), gte(matches.kickoffAt, now)),
      orderBy: [asc(matches.kickoffAt), asc(matches.id)],
      limit: 2,
    }),
    db.query.trainingSessions.findMany({
      columns: { id: true, kind: true, title: true, startsAt: true, location: true, teamId: true },
      where: and(inArray(trainingSessions.teamId, teamIds), gte(trainingSessions.startsAt, now)),
      orderBy: [asc(trainingSessions.startsAt), asc(trainingSessions.id)],
      limit: 2,
    }),
  ]);

  const events = [
    ...games.map((game) => ({
      id: game.id,
      kind: "Partido",
      title: `vs. ${game.opponentName}`,
      date: game.kickoffAt,
      location: game.location,
      teamId: game.teamId,
      href: `/padres/agenda?tipo=partidos#partido-${encodeURIComponent(game.id)}`,
    })),
    ...sessions.map((session) => ({
      id: session.id,
      kind: session.kind === "event" ? "Evento" : "Entrenamiento",
      title: session.title,
      date: session.startsAt,
      location: session.location,
      teamId: session.teamId,
      href: `/padres/agenda?tipo=entrenamientos#entrenamiento-${encodeURIComponent(session.id)}`,
    })),
  ].sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 2);

  return { callup: pending[0], events };
}
