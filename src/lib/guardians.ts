import { and, eq, inArray, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { db } from "@/db";
import { getMyMemberships, requireAuth } from "@/lib/tenant";
import {
  students,
  guardianships,
  memberships,
  autopay,
  users,
} from "@/db/schema";

/**
 * Vincula al usuario con los alumnos cuyo "correo del tutor" coincide con el
 * suyo, una vez verificado, y le da una membresía de "padre" en esas escuelas. Es idempotente
 * (no duplica vínculos ni membresías), así que es seguro llamarla en cada
 * carga del portal.
 */
export async function claimStudentsByEmail(
  userId: string,
  email?: string | null
) {
  if (!email) return;
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  // El correo escrito al registrarse no demuestra que sea dueño de ese buzón.
  if (!user?.emailVerified || user.email.toLowerCase() !== email.toLowerCase()) return;
  const e = user.email.toLowerCase();

  const matched = await db
    .select({ id: students.id, schoolId: students.schoolId })
    .from(students)
    .where(sql`lower(${students.guardianEmail}) = ${e}`);

  for (const s of matched) {
    await db
      .insert(guardianships)
      .values({ userId, studentId: s.id })
      .onConflictDoNothing();

    // Membresía de padre en la escuela del alumno (si no la tiene ya, p. ej.
    // como owner/admin, no se toca por el conflicto).
    await db
      .insert(memberships)
      .values({ userId, schoolId: s.schoolId, role: "parent" })
      .onConflictDoNothing();
  }
}

export const FAMILY_SCHOOL_COOKIE = "family_school";
export const ALL_FAMILY_SCHOOLS = "all";

export async function setFamilySchool(schoolId: string) {
  (await cookies()).set(FAMILY_SCHOOL_COOKIE, schoolId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/padres",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export const getFamilyAccount = cache(async () => {
  const session = await requireAuth();
  await claimStudentsByEmail(session.user.id, session.user.email);
  const [children, memberships] = await Promise.all([
    getMyChildren(session.user.id),
    getMyMemberships(session.user.id),
  ]);
  const schoolNames = new Map<string, string>();
  for (const child of children) {
    schoolNames.set(child.schoolId, child.tenant.name);
  }
  for (const member of memberships) {
    if (member.role === "parent") schoolNames.set(member.schoolId, member.school.name);
  }
  const schools = [...schoolNames].map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "es-MX"));
  return { session, children, schools };
});

export const getFamilyPortal = cache(async () => {
  const account = await getFamilyAccount();
  if (!account.schools.length) redirect("/acceso-familias");

  const selection = (await cookies()).get(FAMILY_SCHOOL_COOKIE)?.value;
  const school = account.schools.find((candidate) => candidate.id === selection);
  return {
    session: account.session,
    schools: account.schools,
    children: school ? account.children.filter((child) => child.schoolId === school.id) : account.children,
    school,
    schoolIds: school ? [school.id] : account.schools.map((candidate) => candidate.id),
  };
});

/** Hijos vinculados al usuario, con su categoría, equipo y escuela. */
export async function getMyChildren(userId: string) {
  const rows = await db.query.guardianships.findMany({
    where: eq(guardianships.userId, userId),
    with: {
      student: { with: { category: true, team: true, tenant: true } },
    },
  });
  return rows.map((r) => r.student);
}

/** Estado de pago automático por hijo: Map studentId → status. */
export async function getMyChildrenAutopay(userId: string) {
  const links = await db.query.guardianships.findMany({
    where: eq(guardianships.userId, userId),
    columns: { studentId: true },
  });
  const ids = links.map((l) => l.studentId);
  if (ids.length === 0) return new Map<string, string>();
  const rows = await db.query.autopay.findMany({
    where: inArray(autopay.studentId, ids),
  });
  return new Map(rows.map((r) => [r.studentId, r.status] as const));
}

/**
 * Tutores (usuarios) de los alumnos de un equipo, sin repetir, para elegir al
 * "papá estadístico" de un partido. Devuelve [{ id, name, email }].
 */
export async function getTeamGuardianUsers(teamId: string) {
  const roster = await db.query.students.findMany({
    where: and(eq(students.teamId, teamId), eq(students.status, "active")),
    columns: { id: true },
  });
  const ids = roster.map((s) => s.id);
  if (ids.length === 0) return [] as { id: string; name: string | null; email: string | null }[];

  const links = await db.query.guardianships.findMany({
    where: inArray(guardianships.studentId, ids),
    with: { user: { columns: { id: true, name: true, email: true } } },
  });
  const seen = new Map<string, { id: string; name: string | null; email: string | null }>();
  for (const l of links) seen.set(l.user.id, l.user);
  return [...seen.values()];
}

/** Un hijo específico del usuario (o null si no le pertenece). */
export async function getMyChild(userId: string, studentId: string) {
  const row = await db.query.guardianships.findFirst({
    where: and(
      eq(guardianships.userId, userId),
      eq(guardianships.studentId, studentId)
    ),
    with: {
      student: { with: { category: true, team: true, tenant: true } },
    },
  });
  return row?.student ?? null;
}
