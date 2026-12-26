import type { AuthorizeAdministration } from "@/lib/administration-auth";
import { recordActivity } from "@/lib/activity";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { tournaments } from "@/db/schema";
import { ADMIN_ROLES } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import { saveImage, hasUpload } from "@/lib/uploads";

export type FormState = { error?: string; ok?: boolean; tournamentId?: string } | undefined;

function revalidateTournament(id: string) {
  revalidatePath("/admin/torneos");
  revalidatePath(`/admin/torneos/${id}`);
}

const tournamentSchema = z.object({
  name: z.string().min(1, "Escribe el nombre del torneo"),
  format: z.enum(["league", "cup", "friendly"]),
  categoryId: z.string().nullish(),
  startsOn: z.string().nullish(),
  endsOn: z.string().nullish(),
});

export async function createTournament(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Crear torneo", formData, async () => {
  const parsed = tournamentSchema.safeParse({
    name: formData.get("name"),
    format: formData.get("format"),
    categoryId: formData.get("categoryId"),
    startsOn: formData.get("startsOn"),
    endsOn: formData.get("endsOn"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const tdb = tenantDb(membership.schoolId);
  let categoryId: string | null = null;
  if (parsed.data.categoryId) {
    const cat = await tdb.categories.findById(parsed.data.categoryId);
    if (cat) categoryId = cat.id;
  }

  const [{ id }] = await tdb.tournaments.insert({
    name: parsed.data.name,
    format: parsed.data.format,
    categoryId,
    startsOn: parsed.data.startsOn || null,
    endsOn: parsed.data.endsOn || null,
  }).returning({ id: tournaments.id });

  revalidatePath("/admin/torneos");
  return { ok: true, tournamentId: id };
  });
}

export async function deleteTournament(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Eliminar torneo", formData, async () => {
  const id = String(formData.get("id") ?? "");
  if (id) {
    await tenantDb(membership.schoolId).tournaments.deleteById(id);
  }
  revalidatePath("/admin/torneos");
  return { ok: true };
  });
}

/** Sube (o quita) la foto de la tabla oficial que publica la liga. */
export async function uploadResultsImage(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Subir imagen de torneo", formData, async () => {
  const id = String(formData.get("tournamentId") ?? "");
  const tdb = tenantDb(membership.schoolId);
  const tournament = await tdb.tournaments.findById(id);
  if (!tournament) return { error: "Torneo inválido" };

  const image = formData.get("image");
  if (!hasUpload(image)) return { error: "Elige una imagen" };
  try {
    const url = await saveImage(image, "torneo");
    await tdb.tournaments.updateById(id, { resultsImageUrl: url });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo subir la imagen" };
  }
  revalidateTournament(id);
  return { ok: true };
  });
}

export async function removeResultsImage(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Retirar imagen de torneo", formData, async () => {
  const id = String(formData.get("tournamentId") ?? "");
  if (id) {
    await tenantDb(membership.schoolId).tournaments.updateById(id, {
      resultsImageUrl: null,
    });
  }
  revalidateTournament(id);
  });
}

const intField = (fd: FormData, name: string) =>
  Math.max(0, Math.trunc(Number(fd.get(name)) || 0));

const standingSchema = z.object({
  tournamentId: z.string().min(1),
  teamName: z.string().min(1, "Escribe el nombre del equipo"),
});

export async function addStanding(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Agregar posición de torneo", formData, async () => {
  const parsed = standingSchema.safeParse({
    tournamentId: formData.get("tournamentId"),
    teamName: formData.get("teamName"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const tdb = tenantDb(membership.schoolId);
  const tournament = await tdb.tournaments.findById(parsed.data.tournamentId);
  if (!tournament) return { error: "Torneo inválido" };

  const won = intField(formData, "won");
  const drawn = intField(formData, "drawn");
  const lost = intField(formData, "lost");

  await tdb.tournamentStandings.insert({
    tournamentId: tournament.id,
    teamName: parsed.data.teamName.trim(),
    isOurs: formData.get("isOurs") === "on",
    won,
    drawn,
    lost,
    played: won + drawn + lost,
    goalsFor: intField(formData, "goalsFor"),
    goalsAgainst: intField(formData, "goalsAgainst"),
  });

  revalidateTournament(tournament.id);
  return { ok: true };
  });
}

export async function updateStanding(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Modificar posición de torneo", formData, async () => {
  const id = String(formData.get("id") ?? "");
  const tournamentId = String(formData.get("tournamentId") ?? "");
  if (!id) return;

  const won = intField(formData, "won");
  const drawn = intField(formData, "drawn");
  const lost = intField(formData, "lost");

  await tenantDb(membership.schoolId).tournamentStandings.updateById(id, {
    won,
    drawn,
    lost,
    played: won + drawn + lost,
    goalsFor: intField(formData, "goalsFor"),
    goalsAgainst: intField(formData, "goalsAgainst"),
  });
  revalidateTournament(tournamentId);
  });
}

export async function deleteStanding(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Eliminar posición de torneo", formData, async () => {
  const id = String(formData.get("id") ?? "");
  const tournamentId = String(formData.get("tournamentId") ?? "");
  if (id) {
    await tenantDb(membership.schoolId).tournamentStandings.deleteById(id);
  }
  revalidateTournament(tournamentId);
  });
}
