import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { students } from "@/db/schema";
import { guardiansOfStudents, guardiansOfTeam, insertNotifications } from "@/lib/notifications";

export async function teamNoticeRecipients(
  schoolId: string,
  teamId: string,
  selection: { studentId?: string | null; userId?: string },
) {
  if (selection.studentId) {
    const player = await db.query.students.findFirst({
      where: and(eq(students.schoolId, schoolId), eq(students.teamId, teamId),
        eq(students.id, selection.studentId), eq(students.status, "active")),
      columns: { id: true },
    });
    if (!player) return null;
    return (await guardiansOfStudents([player.id])).get(player.id) ?? [];
  }
  const guardians = await guardiansOfTeam(teamId, schoolId);
  return selection.userId ? guardians.filter((g) => g.userId === selection.userId) : guardians;
}

export async function playersWithGuardians(studentIds: string[]) {
  if (!studentIds.length) return new Set<string>();
  // La respuesta móvil solo indica si se puede enviar un aviso.
  const map = await guardiansOfStudents(studentIds);
  return new Set(map.keys());
}

export async function deliverTeamNotice(
  schoolId: string,
  teamName: string,
  actorName: string | null | undefined,
  recipients: { userId: string }[],
  title: string,
  body: string,
) {
  await insertNotifications(recipients, {
    schoolId, type: "general", title,
    body: `${actorName ?? "Equipo de la escuela"} · ${teamName}\n\n${body}`,
  });
}
