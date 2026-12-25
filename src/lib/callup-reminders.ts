import { and, eq, gt, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { schoolNow } from "@/lib/calendar";
import { callups, guardianships, matches, notifications, students } from "@/db/schema";

// La tarea diaria de Vercel puede comenzar en cualquier momento de su hora.
const REMINDER_WINDOW_MS = 36 * 60 * 60 * 1000;

export async function sendPendingCallupReminders(now = schoolNow()): Promise<number> {
  const deadline = new Date(now.getTime() + REMINDER_WINDOW_MS);
  const pending = db.selectDistinct({
    // La clave primaria evita avisos dobles por hermanos, reintentos o ejecuciones simultáneas.
    id: sql<string>`'callup-reminder:' || jsonb_build_array(${matches.id}, ${guardianships.userId})::text`.as("id"),
    schoolId: matches.schoolId,
    userId: guardianships.userId,
    type: sql<"match_upcoming">`'match_upcoming'::notification_type`.as("type"),
    title: sql<string>`'Convocatoria pendiente · ' || ${matches.opponentName}`.as("title"),
    body: sql<string>`'Abre la Agenda para confirmar la asistencia.'`.as("body"),
    link: sql<string>`'/padres/agenda?tipo=partidos#partido-' || ${matches.id}`.as("link"),
    readAt: sql<null>`null::timestamp`.as("read_at"),
    createdAt: sql<Date>`now() at time zone 'UTC'`.as("created_at"),
  })
    .from(matches)
    .innerJoin(callups, and(eq(callups.matchId, matches.id), eq(callups.schoolId, matches.schoolId)))
    .innerJoin(students, and(
      eq(students.id, callups.studentId),
      eq(students.schoolId, matches.schoolId),
      eq(students.teamId, matches.teamId),
    ))
    .innerJoin(guardianships, eq(guardianships.studentId, students.id))
    .where(and(
      eq(matches.status, "scheduled"),
      gt(matches.kickoffAt, now),
      lte(matches.kickoffAt, deadline),
      eq(callups.rsvp, "pending"),
      eq(students.status, "active"),
    ))
    .orderBy(({ id }) => id);

  const inserted = await db.insert(notifications).select(pending)
    .onConflictDoNothing({ target: notifications.id })
    .returning({ id: notifications.id });
  return inserted.length;
}
