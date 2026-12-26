import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { memberships } from "@/db/schema";
import { recordActivity } from "@/lib/activity";
import { captureMatchEvent, correctMatchEvent, getMatchForScorekeeper } from "@/lib/match-events";

export async function runLiveMatchAction(
  match: NonNullable<Awaited<ReturnType<typeof getMatchForScorekeeper>>>,
  user: { id: string; name?: string | null },
  action: { eventId: string } | Parameters<typeof captureMatchEvent>[2],
) {
  const operator = await db.query.memberships.findFirst({
    where: and(eq(memberships.schoolId, match.schoolId), eq(memberships.userId, user.id)),
    columns: { role: true },
  });
  const data = new FormData();
  data.set("matchId", match.id);
  const capture = "type" in action;
  if (capture) {
    data.set("type", action.type);
    if (action.studentId) data.set("studentId", action.studentId);
    if (action.minute != null) data.set("minute", String(action.minute));
  }
  if (action.eventId) data.set("eventId", action.eventId);
  return recordActivity({ schoolId: match.schoolId, userId: user.id, role: operator?.role ?? "parent" },
    user.name, capture ? "Capturar evento de partido" : "Eliminar evento de partido", data, async () => {
      if (capture) await captureMatchEvent(match.id, user.id, action);
      else await correctMatchEvent(match.id, user.id, action.eventId);
      revalidatePath(`/estadistico/${match.id}`);
      revalidatePath(`/admin/partidos/${match.id}`);
      revalidatePath(`/coach/partidos/${match.id}`);
      revalidatePath("/padres/partidos");
    });
}
