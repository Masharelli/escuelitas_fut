import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { assertStudentRoster } from "@/lib/roster";
import {
  callups,
  guardianships,
  matches,
  students,
  trainingSessions,
} from "@/db/schema";
import { waLink, callupMessage } from "@/lib/whatsapp";
import { formatKickoff } from "@/lib/competition";

export type RsvpStatus = "pending" | "yes" | "no";

export const RSVP_LABELS: Record<RsvpStatus, string> = {
  pending: "Pendiente",
  yes: "Asistirá",
  no: "No asistirá",
};

type CallupTarget = { schoolId: string; matchId?: string; sessionId?: string };

/** `where` que aísla las convocatorias de un evento (partido o sesión). */
function targetWhere(target: CallupTarget) {
  const bySchool = eq(callups.schoolId, target.schoolId);
  if (target.matchId) {
    return and(bySchool, eq(callups.matchId, target.matchId));
  }
  return and(bySchool, eq(callups.sessionId, target.sessionId!));
}

/**
 * Ajusta la convocatoria de un evento a la lista `studentIds`: agrega a los
 * nuevos (rsvp "pending"), quita a los desconvocados y NO toca a los que ya
 * estaban (conserva su respuesta). Devuelve los `studentId` recién agregados
 * (para avisar solo a esos tutores).
 */
export async function setCallups(
  target: CallupTarget,
  studentIds: string[]
): Promise<{ addedStudentIds: string[] }> {
  return db.transaction(async (tx) => {
    if (!!target.matchId === !!target.sessionId) throw new Error("Evento inválido");
    const [event] = target.matchId
      ? await tx.select({ teamId: matches.teamId }).from(matches)
        .where(and(eq(matches.id, target.matchId), eq(matches.schoolId, target.schoolId))).for("update")
      : await tx.select({ teamId: trainingSessions.teamId }).from(trainingSessions)
        .where(and(eq(trainingSessions.id, target.sessionId!), eq(trainingSessions.schoolId, target.schoolId))).for("update");
    if (!event) throw new Error("Evento no encontrado");
    await assertStudentRoster(target.schoolId, event.teamId, studentIds, tx);
    const existing = await tx.query.callups.findMany({
      where: targetWhere(target),
      columns: { id: true, studentId: true },
    });
    const existingIds = new Set(existing.map((c) => c.studentId));
    const wanted = new Set(studentIds);

    const toAdd = studentIds.filter((id) => !existingIds.has(id));
    const toRemoveIds = existing
      .filter((c) => !wanted.has(c.studentId))
      .map((c) => c.id);

    if (toRemoveIds.length > 0) {
      await tx.delete(callups).where(inArray(callups.id, toRemoveIds));
    }
    if (toAdd.length > 0) {
      await tx.insert(callups).values(
        toAdd.map((studentId) => ({
          schoolId: target.schoolId,
          matchId: target.matchId ?? null,
          sessionId: target.sessionId ?? null,
          studentId,
        }))
      );
    }

    return { addedStudentIds: toAdd };
  });
}

/** Convocatoria de un partido, con datos del alumno (para la UI del coach). */
export async function getCallupsForMatch(schoolId: string, matchId: string) {
  return db.query.callups.findMany({
    where: and(eq(callups.schoolId, schoolId), eq(callups.matchId, matchId)),
    with: {
      student: {
        columns: {
          id: true,
          firstName: true,
          lastName: true,
          guardianName: true,
          guardianPhone: true,
        },
      },
    },
  });
}

type MatchInfo = {
  team: { name: string };
  opponentName: string;
  isHome: boolean;
  kickoffAt: Date;
  location: string | null;
  requiredUniform: string | null;
};

/**
 * Filas para el CallupManager de un partido: roster completo con su estado de
 * convocatoria y, para los convocados con teléfono de tutor, el link de
 * WhatsApp con la convocatoria + link mágico de confirmación.
 */
export function buildCallupPlayers(
  match: MatchInfo,
  roster: { id: string; firstName: string; lastName: string }[],
  callupRows: Awaited<ReturnType<typeof getCallupsForMatch>>,
  origin: string
) {
  const byStudent = new Map(callupRows.map((c) => [c.studentId, c]));
  return roster.map((s) => {
    const callup = byStudent.get(s.id);
    const name = `${s.firstName} ${s.lastName}`;
    return {
      id: s.id,
      name,
      convoked: !!callup,
      rsvp: (callup?.rsvp ?? "pending") as RsvpStatus,
      waHref: callup
        ? waLink(
            callup.student.guardianPhone,
            callupMessage({
              teamName: match.team.name,
              opponentName: match.opponentName,
              isHome: match.isHome,
              kickoffLabel: formatKickoff(match.kickoffAt),
              location: match.location,
              uniform: match.requiredUniform,
              studentName: name,
              confirmUrl: `${origin}/confirmar/${callup.rsvpToken}`,
            })
          )
        : null,
    };
  });
}

/**
 * Convocatoria por su token de link mágico (confirmación desde WhatsApp, sin
 * login). El token es el secreto: quien lo tiene puede responder.
 */
export async function getCallupByToken(token: string) {
  if (!token) return null;
  const row = await db.query.callups.findFirst({
    where: eq(callups.rsvpToken, token),
    with: {
      student: { columns: { firstName: true, lastName: true } },
      match: { with: { team: true } },
      session: { with: { team: true } },
    },
  });
  return row ?? null;
}

/** Responde una convocatoria vía token. Devuelve true si existía. */
export async function respondByToken(
  token: string,
  rsvp: RsvpStatus
): Promise<boolean> {
  if (!token) return false;
  const row = await db.query.callups.findFirst({
    where: eq(callups.rsvpToken, token),
    columns: { id: true },
  });
  if (!row) return false;
  await db
    .update(callups)
    .set({ rsvp, respondedAt: new Date() })
    .where(eq(callups.id, row.id));
  return true;
}

/** Convocatoria de una sesión, con datos del alumno. */
export async function getCallupsForSession(
  schoolId: string,
  sessionId: string
) {
  return db.query.callups.findMany({
    where: and(
      eq(callups.schoolId, schoolId),
      eq(callups.sessionId, sessionId)
    ),
    with: { student: { columns: { id: true, firstName: true, lastName: true } } },
  });
}

/** Resumen de respuestas de una lista de convocatorias. */
export function summarizeRsvp(rows: { rsvp: string }[]) {
  const out = { yes: 0, no: 0, pending: 0, total: rows.length };
  for (const r of rows) {
    if (r.rsvp === "yes") out.yes++;
    else if (r.rsvp === "no") out.no++;
    else out.pending++;
  }
  return out;
}

export type FamilyCallupResponseResult = {
  callupId: string;
  schoolId: string;
  rsvp: "yes" | "no";
  respondedAt: Date;
  changed: boolean;
};

/**
 * Escritura atómica compartida entre web y API móvil para responder una
 * convocatoria familiar. Valida en transacción el vínculo tutor-alumno y la
 * coincidencia de escuela, alumno activo, equipo y evento vigente. Repetir la
 * misma respuesta conserva `respondedAt` sin reescribir ni emitir efectos.
 */
export async function respondToFamilyCallup({
  userId,
  callupId,
  rsvp,
  schoolId,
  now,
}: {
  userId: string;
  callupId: string;
  rsvp: "yes" | "no";
  schoolId?: string;
  now?: Date;
}): Promise<FamilyCallupResponseResult | null> {
  return db.transaction(async (tx) => {
    const [locked] = await tx
      .select({
        id: callups.id,
        schoolId: callups.schoolId,
        matchId: callups.matchId,
        sessionId: callups.sessionId,
        studentId: callups.studentId,
        rsvp: callups.rsvp,
        respondedAt: callups.respondedAt,
      })
      .from(callups)
      .where(eq(callups.id, callupId))
      .for("update");

    if (!locked) return null;
    if (schoolId !== undefined && locked.schoolId !== schoolId) return null;
    if (Boolean(locked.matchId) === Boolean(locked.sessionId)) return null;

    const link = await tx.query.guardianships.findFirst({
      where: and(
        eq(guardianships.userId, userId),
        eq(guardianships.studentId, locked.studentId)
      ),
      columns: { id: true },
    });
    if (!link) return null;

    const student = await tx.query.students.findFirst({
      where: and(
        eq(students.id, locked.studentId),
        eq(students.schoolId, locked.schoolId),
        eq(students.status, "active")
      ),
      columns: { id: true, teamId: true },
    });
    if (!student?.teamId) return null;

    if (locked.matchId) {
      const match = await tx.query.matches.findFirst({
        where: and(
          eq(matches.id, locked.matchId),
          eq(matches.schoolId, locked.schoolId),
          eq(matches.teamId, student.teamId),
          eq(matches.status, "scheduled")
        ),
        columns: { id: true },
      });
      if (!match) return null;
    } else if (locked.sessionId) {
      const session = await tx.query.trainingSessions.findFirst({
        where: and(
          eq(trainingSessions.id, locked.sessionId),
          eq(trainingSessions.schoolId, locked.schoolId),
          eq(trainingSessions.teamId, student.teamId)
        ),
        columns: { id: true },
      });
      if (!session) return null;
    }

    if (locked.rsvp === rsvp && locked.respondedAt !== null) {
      return {
        callupId: locked.id,
        schoolId: locked.schoolId,
        rsvp,
        respondedAt: locked.respondedAt,
        changed: false,
      };
    }

    const respondedAt = now ?? new Date();
    await tx
      .update(callups)
      .set({ rsvp, respondedAt })
      .where(eq(callups.id, locked.id));

    return {
      callupId: locked.id,
      schoolId: locked.schoolId,
      rsvp,
      respondedAt,
      changed: true,
    };
  });
}

/**
 * Respuesta del tutor a una convocatoria desde el adaptador web. Reutiliza la
 * escritura atómica compartida `respondToFamilyCallup`.
 */
export async function respondToCallup(
  userId: string,
  callupId: string,
  rsvp: RsvpStatus
): Promise<boolean> {
  if (rsvp !== "yes" && rsvp !== "no") return false;
  const result = await respondToFamilyCallup({ userId, callupId, rsvp });
  return result !== null;
}
