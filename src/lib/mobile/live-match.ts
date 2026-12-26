import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { matchEventType, students } from "@/db/schema";
import { runLiveMatchAction } from "@/lib/live-match-actions";
import { getMatchEvents, getMatchForScorekeeper, liveScore, MatchCaptureError } from "@/lib/match-events";
import { tenantDb } from "@/lib/tenant-db";
import { MobileApiError, parseJsonBody } from "./http";
import type { MobileActor } from "./sessions";

const eventInput = z.object({
  type: z.enum(matchEventType.enumValues),
  studentId: z.string().min(1).max(160).nullish(),
  minute: z.number().int().min(0).max(300).nullish(),
  eventId: z.uuid().optional(),
}).strict();

export async function mobileLiveMatch(actor: MobileActor, matchId: string, action?: Request | { eventId: string }) {
  const match = await getMatchForScorekeeper(matchId, actor.userId);
  if (!match) throw new MobileApiError(404, "NOT_FOUND", "Partido no disponible.");
  if (action) {
    try {
      const user = { id: actor.userId, name: actor.displayName };
      if ("eventId" in action) {
        await runLiveMatchAction(match, user, action);
      } else {
        const input = eventInput.safeParse(await parseJsonBody(action));
        if (!input.success) throw new MobileApiError(422, "INVALID_EVENT", "Revisa el tipo de evento, jugador y minuto.");
        await runLiveMatchAction(match, user, input.data);
      }
    } catch (error) {
      if (!(error instanceof MatchCaptureError)) throw error;
      const status = error.reason === "unauthorized" ? 404 : error.reason === "invalid" ? 422 : 409;
      throw new MobileApiError(status, `MATCH_${error.reason.toUpperCase()}`, error.message);
    }
  }
  const [events, roster] = await Promise.all([
    getMatchEvents(match.schoolId, matchId),
    tenantDb(match.schoolId).students.findMany({
      where: and(eq(students.teamId, match.teamId), eq(students.status, "active")),
      columns: { id: true, firstName: true, lastName: true },
      orderBy: [asc(students.lastName), asc(students.firstName)],
    }),
  ]);
  const current = action ? await getMatchForScorekeeper(matchId, actor.userId) : match;
  if (!current) throw new MobileApiError(404, "NOT_FOUND", "Partido no disponible.");
  const { ours, opp } = liveScore(events);
  return {
    id: matchId, teamName: match.team.name, opponent: match.opponentName,
    ownScore: current.ourScore ?? ours, opponentScore: current.opponentScore ?? opp,
    finished: current.status !== "scheduled" || events.some((event) => event.type === "full_time"),
    roster: roster.map((s) => ({ value: s.id, label: `${s.firstName} ${s.lastName}` })),
    events: events.map((event) => ({ id: event.id, type: event.type, minute: event.minute,
      studentName: event.student ? `${event.student.firstName} ${event.student.lastName}` : null,
      createdAt: event.createdAt.toISOString(),
    })),
  };
}
