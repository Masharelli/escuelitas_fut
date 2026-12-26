import type { AuthorizeAdministration } from "@/lib/administration-auth";
import { recordActivity } from "@/lib/activity";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { categories } from "@/db/schema";
import { ADMIN_ROLES } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import {
  createStaffInvitation,
  revokeStaffInvitation,
} from "@/lib/staff-invitations";
import { assignExistingCoach, removeCoachTeam } from "@/lib/coach";

export type FormState = { error?: string; ok?: boolean; assigned?: boolean } | undefined;

const categorySchema = z.object({
  name: z.string().min(1, "Escribe el nombre de la categoría"),
  birthYear: z
    .union([z.coerce.number().int().min(1980).max(2100), z.literal("")])
    .optional(),
});

export async function createCategory(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Crear categoría", formData, async () => {
  const parsed = categorySchema.safeParse({
    name: formData.get("name"),
    birthYear: formData.get("birthYear"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const birthYear =
    typeof parsed.data.birthYear === "number" ? parsed.data.birthYear : null;

  const tdb = tenantDb(membership.schoolId);

  // Evita duplicados por nombre dentro de la escuela (el schoolId lo añade el facade).
  const existing = await tdb.categories.findFirst({
    where: eq(categories.name, parsed.data.name),
  });
  if (existing) {
    return { error: "Ya existe una categoría con ese nombre" };
  }

  await tdb.categories.insert({ name: parsed.data.name, birthYear });
  revalidatePath("/admin/equipos");
  return { ok: true };
  });
}

const teamSchema = z.object({
  name: z.string().min(1, "Escribe el nombre del equipo"),
  categoryId: z.string().nullish(),
  color: z.string().nullish(),
});

export async function createTeam(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Crear equipo", formData, async () => {
  const parsed = teamSchema.safeParse({
    name: formData.get("name"),
    categoryId: formData.get("categoryId"),
    color: formData.get("color"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const tdb = tenantDb(membership.schoolId);

  // Si mandan categoría, verifica que sea de esta escuela.
  let categoryId: string | null = null;
  if (parsed.data.categoryId) {
    const cat = await tdb.categories.findById(parsed.data.categoryId);
    if (!cat) return { error: "Categoría inválida" };
    categoryId = cat.id;
  }

  await tdb.teams.insert({
    name: parsed.data.name,
    categoryId,
    color: parsed.data.color || null,
  });
  revalidatePath("/admin/equipos");
  return { ok: true };
  });
}

export async function deleteCategory(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Eliminar categoría", formData, async () => {
  const id = String(formData.get("id") ?? "");
  if (id) {
    await tenantDb(membership.schoolId).categories.deleteById(id);
  }
  revalidatePath("/admin/equipos");
  });
}

export async function deleteTeam(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Eliminar equipo", formData, async () => {
  const id = String(formData.get("id") ?? "");
  if (id) {
    await tenantDb(membership.schoolId).teams.deleteById(id);
  }
  revalidatePath("/admin/equipos");
  });
}

/** Genera un enlace de invitación de entrenador para un equipo. */
export async function inviteCoach(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Invitar profesor", formData, async () => {
  const teamId = String(formData.get("teamId") ?? "");
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { error: "Escribe un correo válido para el entrenador." };
  if (!teamId) return { error: "Equipo inválido" };

  const tdb = tenantDb(membership.schoolId);
  const team = await tdb.teams.findById(teamId);
  if (!team) return { error: "Equipo inválido" };

  const assigned = await assignExistingCoach(membership.schoolId, teamId, email.data);
  if (!assigned) await createStaffInvitation(membership.schoolId, teamId, email.data);
  revalidatePath(`/admin/equipos/${teamId}`);
  return { ok: true, assigned };
  });
}

/** Revoca una invitación de entrenador pendiente. */
export async function revokeCoachInvitation(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Revocar invitación de profesor", formData, async () => {
  const id = String(formData.get("id") ?? "");
  const teamId = String(formData.get("teamId") ?? "");
  if (id) await revokeStaffInvitation(id, membership.schoolId);
  if (teamId) revalidatePath(`/admin/equipos/${teamId}`);
  });
}

/** Quita a un entrenador de un equipo. */
export async function unassignCoach(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Retirar profesor del equipo", formData, async () => {
  const id = String(formData.get("id") ?? "");
  const teamId = String(formData.get("teamId") ?? "");
  if (id) await removeCoachTeam(id, membership.schoolId);
  if (teamId) revalidatePath(`/admin/equipos/${teamId}`);
  });
}
