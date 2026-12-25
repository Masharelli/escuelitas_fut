"use server";

import { recordActivity } from "@/lib/activity";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireInstitutionRole, STAFF_ROLES } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import { assertTeamAccess } from "@/lib/coach";
import { schoolNow } from "@/lib/calendar";
import { formatKickoff, toDatetimeLocal } from "@/lib/competition";
import {
  guardiansOfTeam,
  guardiansOfStudents,
  notifyUsers,
} from "@/lib/notifications";
import {
  ATTENDANCE_STATUS_LABELS,
  SESSION_KIND_LABELS,
  type AttendanceStatus,
} from "@/lib/attendance";

export type FormState = { error?: string; ok?: boolean } | undefined;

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

export async function createSession(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await requireInstitutionRole(STAFF_ROLES);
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

  const title =
    parsed.data.title?.trim() || SESSION_KIND_LABELS[parsed.data.kind];

  await tdb.sessions.insert({
    teamId: team.id,
    kind: parsed.data.kind,
    title,
    startsAt,
    location: parsed.data.location?.trim() || null,
  });

  // Avisa a los tutores del equipo que se programó la sesión.
  const recipients = await guardiansOfTeam(team.id);
  if (recipients.length > 0) {
    await notifyUsers(recipients, {
      schoolId: membership.schoolId,
      type: "session_upcoming",
      title: `Nuevo ${SESSION_KIND_LABELS[parsed.data.kind].toLowerCase()}: ${title}`,
      body: `${team.name} · ${formatKickoff(startsAt)}${
        parsed.data.location?.trim() ? ` · ${parsed.data.location.trim()}` : ""
      }`,
      link: "/padres/entrenamientos",
    });
  }

  revalidatePath("/admin/asistencias");
  revalidatePath("/admin/calendario");
  revalidatePath(`/coach/equipos/${team.id}`);
  redirect(
    membership.role === "coach"
      ? `/coach/equipos/${team.id}`
      : "/admin/asistencias"
  );
  });
}

/** Cambia los datos de una sesión sin perder la lista ya tomada. */
export async function updateSession(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session: actor } = await requireInstitutionRole(STAFF_ROLES);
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

    const moved = toDatetimeLocal(startsAt) !== toDatetimeLocal(session.startsAt);
    const location = parsed.data.location?.trim() || null;
    const title = parsed.data.title?.trim() || SESSION_KIND_LABELS[parsed.data.kind];
    await tdb.sessions.updateById(session.id, {
      kind: parsed.data.kind,
      title,
      location,
      ...(moved ? { startsAt } : {}),
    });

    if (startsAt > schoolNow() && (moved || location !== session.location)) {
      const team = await tdb.teams.findById(session.teamId);
      await notifyUsers(await guardiansOfTeam(session.teamId), {
        schoolId: membership.schoolId,
        type: "session_upcoming",
        title: `${moved ? "Nueva fecha" : "Cambio de lugar"}: ${title}`,
        body: `${team ? `${team.name} · ` : ""}${formatKickoff(startsAt)}${location ? ` · ${location}` : ""}`,
        link: "/padres/agenda?tipo=entrenamientos",
      });
    }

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
export async function saveAttendance(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await requireInstitutionRole(STAFF_ROLES);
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

  await tdb.attendance.replaceForSession(sessionId, rows);

  // Avisa a los tutores de los alumnos ausentes (sin justificar).
  const absent = rows.filter((r) => r.status === "absent");
  const team = await tdb.teams.findById(session.teamId);
  const guardians = await guardiansOfStudents(absent.map((r) => r.studentId));
  await notifyUsers([...guardians.values()].flat(), {
    schoolId: membership.schoolId,
    type: "general",
    title: "Falta registrada",
    body: `Tu hijo(a) no asistió a "${session.title}"${
      team ? ` (${team.name})` : ""
    }.`,
    link: "/padres",
  });

  revalidatePath(`/admin/asistencias/${sessionId}`);
  revalidatePath(`/coach/sesiones/${sessionId}`);
  revalidatePath("/admin/asistencias");
  return { ok: true };
  });
}

export async function deleteSession(formData: FormData) {
  const { membership, session } = await requireInstitutionRole(STAFF_ROLES);
  return recordActivity(membership, session.user.name, "Eliminar entrenamiento", formData, async () => {
  const sessionId = String(formData.get("sessionId") ?? "");
  if (!sessionId) redirect("/admin/asistencias");

  const tdb = tenantDb(membership.schoolId);
  const session = await tdb.sessions.findById(sessionId);
  if (!session) redirect("/admin/asistencias");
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
  redirect(
    membership.role === "coach"
      ? `/coach/equipos/${session.teamId}`
      : "/admin/asistencias"
  );
  });
}
