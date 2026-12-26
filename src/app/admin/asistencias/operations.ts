import type { AuthorizeAdministration } from "@/lib/administration-auth";
import { AttendanceConflict } from "@/lib/attendance-version";
import { recordActivity } from "@/lib/activity";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { STAFF_ROLES } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import { assertTeamAccess } from "@/lib/coach";
import { schoolNow } from "@/lib/calendar";
import { rescheduleSession, scheduleSession } from "@/lib/coach-events";
import { formatKickoff } from "@/lib/competition";
import {
  guardiansOfTeam,
  notifyUsers,
} from "@/lib/notifications";
import {
  ATTENDANCE_STATUS_LABELS,
  type AttendanceStatus,
} from "@/lib/attendance";

export type FormState = { error?: string; ok?: boolean; conflict?: boolean; webDestination?: string } | undefined;

const ATTENDANCE_VALUES = Object.keys(
  ATTENDANCE_STATUS_LABELS
) as AttendanceStatus[];

const createSchema = z.object({
  teamId: z.string().min(1, "Elige un equipo"),
  kind: z.enum(["training", "event"]).default("training"),
  title: z.string().nullish(),
  startsAt: z.string().min(1, "Elige fecha y hora"),
  location: z.string().nullish(),
});

const editSchema = createSchema.omit({ teamId: true });

export async function createSession(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(STAFF_ROLES);
  return recordActivity(membership, session.user.name, "Crear entrenamiento", formData, async () => {
  const parsed = createSchema.safeParse({
    teamId: formData.get("teamId"),
    kind: formData.get("kind") ?? "training",
    title: formData.get("title"),
    startsAt: formData.get("startsAt"),
    location: formData.get("location"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const startsAt = new Date(parsed.data.startsAt);
  if (Number.isNaN(startsAt.getTime())) {
    return { error: "Fecha y hora inválidas" };
  }

  const tdb = tenantDb(membership.schoolId);
  const team = await tdb.teams.findById(parsed.data.teamId);
  if (!team) return { error: "Equipo inválido" };
  await assertTeamAccess(membership, team.id);

  await scheduleSession(membership.schoolId, team, { ...parsed.data, startsAt });

  revalidatePath("/admin/asistencias");
  revalidatePath("/admin/calendario");
  revalidatePath(`/coach/equipos/${team.id}`);
  return { ok: true, webDestination: membership.role === "coach" ? `/coach/equipos/${team.id}` : "/admin/asistencias" };
  });
}

/** Cambia los datos de una sesión sin perder la lista ya tomada. */
export async function updateSession(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session: actor } = await authorize(STAFF_ROLES);
  return recordActivity(membership, actor.user.name, "Modificar entrenamiento", formData, async () => {
    const parsed = editSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    }
    const startsAt = new Date(parsed.data.startsAt);
    if (Number.isNaN(startsAt.getTime())) return { error: "Fecha y hora inválidas" };

    const tdb = tenantDb(membership.schoolId);
    const session = await tdb.sessions.findById(String(formData.get("sessionId") ?? ""));
    if (!session) return { error: "Sesión no encontrada" };
    await assertTeamAccess(membership, session.teamId);

    await rescheduleSession(session, await tdb.teams.findById(session.teamId), { ...parsed.data, startsAt });

    revalidatePath(`/admin/asistencias/${session.id}`);
    revalidatePath(`/coach/sesiones/${session.id}`);
    revalidatePath("/admin/asistencias");
    revalidatePath("/admin/calendario");
    return { ok: true };
  });
}

/**
 * Guarda el pase de lista de una sesión. La lista de alumnos viaja en
 * `studentIds` (separados por coma); el estado de cada uno en `status_<id>`
 * (por defecto "present"). Avisa a los tutores de los alumnos ausentes.
 */
export async function saveAttendance(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(STAFF_ROLES);
  return recordActivity(membership, session.user.name, "Registrar asistencias", formData, async () => {
  const sessionId = String(formData.get("sessionId") ?? "");
  if (!sessionId) return { error: "Sesión no encontrada" };

  const tdb = tenantDb(membership.schoolId);
  const session = await tdb.sessions.findById(sessionId);
  if (!session) return { error: "Sesión no encontrada" };
  await assertTeamAccess(membership, session.teamId);

  const ids = String(formData.get("studentIds") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const rows = ids.map((studentId) => {
    const raw = String(formData.get(`status_${studentId}`) ?? "present");
    const status: AttendanceStatus = (
      ATTENDANCE_VALUES as string[]
    ).includes(raw)
      ? (raw as AttendanceStatus)
      : "present";
    const note = String(formData.get(`note_${studentId}`) ?? "").trim();
    return { studentId, status, note: note || null };
  });

  try {
    await tdb.attendance.replaceForSession(sessionId, rows, String(formData.get("version") ?? ""));
  } catch (error) {
    if (error instanceof AttendanceConflict) return { error: error.message, conflict: true };
    throw error;
  }

  revalidatePath(`/admin/asistencias/${sessionId}`);
  revalidatePath(`/coach/sesiones/${sessionId}`);
  revalidatePath("/admin/asistencias");
  return { ok: true };
  });
}

export async function deleteSession(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(STAFF_ROLES);
  return recordActivity(membership, session.user.name, "Eliminar entrenamiento", formData, async () => {
  const sessionId = String(formData.get("sessionId") ?? "");
  if (!sessionId) return { error: "Evento no encontrado", webDestination: "/admin/asistencias" };

  const tdb = tenantDb(membership.schoolId);
  const session = await tdb.sessions.findById(sessionId);
  if (!session) return { error: "Evento no encontrado", webDestination: "/admin/asistencias" };
  await assertTeamAccess(membership, session.teamId);

  await tdb.sessions.deleteById(sessionId);
  if (session.startsAt > schoolNow()) {
    await notifyUsers(await guardiansOfTeam(session.teamId), {
      schoolId: membership.schoolId,
      type: "session_upcoming",
      title: `Cancelado: ${session.title}`,
      body: `Ya no se realizará el ${formatKickoff(session.startsAt)}.`,
      link: "/padres/agenda?tipo=entrenamientos",
    });
  }

  revalidatePath("/admin/asistencias");
  revalidatePath("/admin/calendario");
  revalidatePath(`/coach/equipos/${session.teamId}`);
  return { ok: true, webDestination: membership.role === "coach" ? `/coach/equipos/${session.teamId}` : "/admin/asistencias" };
  });
}
