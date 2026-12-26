import type { AuthorizeAdministration } from "@/lib/administration-auth";
import { recordActivity } from "@/lib/activity";

import { revalidatePath } from "next/cache";

import { STAFF_ROLES } from "@/lib/tenant";
import { assertTeamAccess } from "@/lib/coach";
import { findCoachEvent, saveEventCallups } from "@/lib/coach-events";

export type FormState = { error?: string; ok?: boolean } | undefined;

/**
 * Ajusta la convocatoria de un partido o sesión a los alumnos seleccionados y
 * avisa a los tutores de los recién convocados. `target` = "match" | "session".
 */
export async function saveCallups(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(STAFF_ROLES);
  return recordActivity(membership, session.user.name, "Guardar convocatoria", formData, async () => {
  const target = String(formData.get("target") ?? "");
  const targetId = String(formData.get("targetId") ?? "");
  if ((target !== "match" && target !== "session") || !targetId) {
    return { error: "Evento inválido" };
  }

  const studentIds = formData
    .getAll("studentIds")
    .map((v) => String(v).trim())
    .filter(Boolean);

  const event = await findCoachEvent(membership.schoolId, target, targetId);
  if (!event) return { error: "Evento no encontrado" };
  await assertTeamAccess(membership, event.teamId);
  await saveEventCallups(event, studentIds);

  if (target === "match") {
    revalidatePath(`/admin/partidos/${targetId}`);
    revalidatePath(`/coach/partidos/${targetId}`);
  } else {
    revalidatePath(`/admin/asistencias/${targetId}`);
    revalidatePath(`/coach/sesiones/${targetId}`);
  }
  return { ok: true };
  });
}
