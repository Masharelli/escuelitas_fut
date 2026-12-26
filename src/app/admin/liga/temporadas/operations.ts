import { recordActivity } from "@/lib/activity";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { ADMIN_ROLES } from "@/lib/tenant";
import type { AuthorizeAdministration } from "@/lib/administration-auth";
import { tenantDb } from "@/lib/tenant-db";
import { seasonTeams, seasons, leagueMatches, leagueCharges, leagueMatchStats, rosterPlayers } from "@/db/schema";
import { generateRoundRobin } from "@/lib/league";
import { generateRegistrationCharges } from "@/lib/league-billing";
import { pesosToCents } from "@/lib/billing";
import { sportConfig } from "@/lib/sports";

function revalidateSeason(seasonId?: string) {
  revalidatePath("/admin/liga/temporadas");
  if (seasonId) revalidatePath(`/admin/liga/temporadas/${seasonId}`);
}

export type FormState = { error?: string; ok?: boolean } | undefined;

const SEASON_STATUSES = ["upcoming", "active", "finished"] as const;

const seasonSchema = z.object({
  name: z.string().min(1, "Escribe el nombre de la temporada"),
  status: z.enum(SEASON_STATUSES).default("active"),
  startsOn: z.string().nullish(),
  endsOn: z.string().nullish(),
});

export async function createSeason(authorize: AuthorizeAdministration, _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Crear temporada", formData, async () => {
  const parsed = seasonSchema.safeParse({
    name: formData.get("name"),
    status: formData.get("status") ?? "active",
    startsOn: formData.get("startsOn"),
    endsOn: formData.get("endsOn"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  await tenantDb(membership.schoolId).seasons.insert({
    name: parsed.data.name.trim(),
    status: parsed.data.status,
    startsOn: parsed.data.startsOn || null,
    endsOn: parsed.data.endsOn || null,
  });

  revalidatePath("/admin/liga/temporadas");
  return { ok: true };
  });
}

export async function deleteSeason(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Eliminar temporada", formData, async () => {
  const id = String(formData.get("id") ?? "");
  if (id) {
    await tenantDb(membership.schoolId).seasons.deleteById(id);
  }
  revalidatePath("/admin/liga/temporadas");
  });
}

export async function setSeasonStatus(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Cambiar estado de temporada", formData, async () => {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (id && (SEASON_STATUSES as readonly string[]).includes(status)) {
    await tenantDb(membership.schoolId).seasons.updateById(id, {
      status: status as (typeof SEASON_STATUSES)[number],
    });
    revalidateSeason(id);
  }
  });
}

/** Inscribe un equipo a una temporada (idempotente: ignora si ya está). */
export async function registerTeam(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Inscribir equipo en temporada", formData, async () => {
  const seasonId = String(formData.get("seasonId") ?? "");
  const teamId = String(formData.get("teamId") ?? "");
  if (!seasonId || !teamId) return;

  const tdb = tenantDb(membership.schoolId);
  const [season, team] = await Promise.all([
    tdb.seasons.findById(seasonId),
    tdb.leagueTeams.findById(teamId),
  ]);
  if (!season || !team) return;

  await db.insert(seasonTeams).values({ schoolId: membership.schoolId, seasonId, teamId })
    .onConflictDoNothing({ target: [seasonTeams.seasonId, seasonTeams.teamId] });
  revalidateSeason(seasonId);
  });
}

export async function unregisterTeam(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Retirar equipo de temporada", formData, async () => {
  const id = String(formData.get("id") ?? "");
  const seasonId = String(formData.get("seasonId") ?? "");
  if (id) {
    await tenantDb(membership.schoolId).seasonTeams.deleteById(id);
  }
  revalidateSeason(seasonId || undefined);
  });
}

/**
 * Genera el calendario (todos contra todos) de una temporada a partir de sus
 * equipos inscritos. No hace nada si ya hay calendario (primero hay que
 * borrarlo) ni si hay menos de 2 equipos.
 */
export async function generateSchedule(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Generar calendario", formData, async () => {
    const seasonId = String(formData.get("seasonId") ?? "");
    if (!seasonId) return;
    const { schoolId } = membership;
    const created = await db.transaction(async (tx) => {
      const [season] = await tx.select({ id: seasons.id }).from(seasons)
        .where(and(eq(seasons.id, seasonId), eq(seasons.schoolId, schoolId))).for("update");
      if (!season) return false;
      const existing = await tx.query.leagueMatches.findFirst({
        where: and(eq(leagueMatches.seasonId, seasonId), eq(leagueMatches.schoolId, schoolId)),
        columns: { id: true },
      });
      if (existing) return false;
      const registered = await tx.query.seasonTeams.findMany({
        where: and(eq(seasonTeams.seasonId, seasonId), eq(seasonTeams.schoolId, schoolId)),
        columns: { teamId: true },
      });
      const pairings = generateRoundRobin(registered.map((row) => row.teamId));
      if (!pairings.length) return false;
      await tx.insert(leagueMatches).values(pairings.map(({ round, homeId, awayId }) => ({
        schoolId, seasonId, round, homeTeamId: homeId, awayTeamId: awayId,
      })));
      return true;
    });
    if (created) revalidateSeason(seasonId);
  });
}

export async function clearSchedule(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Borrar calendario", formData, async () => {
  const seasonId = String(formData.get("seasonId") ?? "");
  if (seasonId) {
    await tenantDb(membership.schoolId).leagueMatches.deleteBySeason(seasonId);
    revalidateSeason(seasonId);
  }
  });
}

// ---------------------------------------------------------------------------
// Inscripciones (L4)
// ---------------------------------------------------------------------------

/** Define la cuota de inscripción por equipo de la temporada (vacío = sin cuota). */
export async function setRegistrationFee(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Definir precio de torneo", formData, async () => {
  const seasonId = String(formData.get("seasonId") ?? "");
  if (!seasonId) return;
  const raw = String(formData.get("fee") ?? "").trim();
  const cents = raw === "" ? null : pesosToCents(raw);
  await tenantDb(membership.schoolId).seasons.updateById(seasonId, {
    registrationFeeCents: cents && cents > 0 ? cents : null,
  });
  revalidateSeason(seasonId);
  });
}

/** Genera los cargos de inscripción de los equipos inscritos (idempotente). */
export async function generateRegistration(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Generar cargos de torneo", formData, async () => {
  const seasonId = String(formData.get("seasonId") ?? "");
  if (!seasonId) return;
  await generateRegistrationCharges(membership.schoolId, seasonId);
  revalidateSeason(seasonId);
  });
}

export async function markRegistrationPaid(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Registrar pago de torneo", formData, async () => {
  const id = String(formData.get("id") ?? "");
  const seasonId = String(formData.get("seasonId") ?? "");
  if (id) {
    await db.update(leagueCharges).set({
      status: "paid",
      paidAt: new Date(),
    }).where(and(eq(leagueCharges.id, id), eq(leagueCharges.schoolId, membership.schoolId), eq(leagueCharges.status, "pending"),
      seasonId ? eq(leagueCharges.seasonId, seasonId) : undefined));
  }
  revalidateSeason(seasonId || undefined);
  });
}

export async function cancelRegistrationCharge(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Cancelar cargo de torneo", formData, async () => {
  const id = String(formData.get("id") ?? "");
  const seasonId = String(formData.get("seasonId") ?? "");
  if (id) {
    await db.update(leagueCharges).set({ status: "canceled" })
      .where(and(eq(leagueCharges.id, id), eq(leagueCharges.schoolId, membership.schoolId), eq(leagueCharges.status, "pending"),
        seasonId ? eq(leagueCharges.seasonId, seasonId) : undefined));
  }
  revalidateSeason(seasonId || undefined);
  });
}

/**
 * Guarda el marcador y las estadísticas por jugador de un partido (L5). Las
 * claves de estadística (statKeys) y los jugadores (playerIds) viajan como
 * listas separadas por coma; los valores como stat_<playerId>_<clave>.
 */
export async function saveMatchStats(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Guardar estadísticas de liga", formData, async () => {
  const matchId = String(formData.get("matchId") ?? "");
  const seasonId = String(formData.get("seasonId") ?? "");
  if (!matchId) return;
  const tdb = tenantDb(membership.schoolId);
  const match = await tdb.leagueMatches.findById(matchId);
  if (!match) return;

  // Estadísticas por jugador.
  const statKeys = String(formData.get("statKeys") ?? "")
    .split(",")
    .filter(Boolean);
  const playerIds = String(formData.get("playerIds") ?? "")
    .split(",")
    .filter(Boolean);

  const rows = playerIds
    .map((pid) => {
      const teamId = String(formData.get(`team_${pid}`) ?? "");
      const stats: Record<string, number> = {};
      let any = false;
      for (const k of statKeys) {
        const v = Math.max(0, Number(formData.get(`stat_${pid}_${k}`)) || 0);
        if (v > 0) {
          stats[k] = v;
          any = true;
        }
      }
      return any && teamId ? { playerId: pid, teamId, stats } : null;
    })
    .filter((r): r is { playerId: string; teamId: string; stats: Record<string, number> } => r !== null);

  await tdb.leagueMatchStats.replaceForMatch(matchId, rows);
  // Marcador (si es válido, marca el partido como jugado).
  const home = Number(formData.get("homeScore"));
  const away = Number(formData.get("awayScore"));
  if (
    Number.isInteger(home) &&
    Number.isInteger(away) &&
    home >= 0 &&
    away >= 0
  ) {
    await tdb.leagueMatches.updateById(matchId, {
      homeScore: home,
      awayScore: away,
      status: "played",
    });
  }

  revalidateSeason(seasonId);
  if (seasonId) {
    revalidatePath(`/admin/liga/temporadas/${seasonId}/partido/${matchId}`);
  }
  });
}

/** Guarda el marcador de un partido de liga y lo marca como jugado. */
export async function saveLeagueResult(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Guardar resultado de liga", formData, async () => {
  const matchId = String(formData.get("matchId") ?? "");
  const seasonId = String(formData.get("seasonId") ?? "");
  const home = Number(formData.get("homeScore"));
  const away = Number(formData.get("awayScore"));
  if (
    !matchId ||
    !Number.isInteger(home) ||
    !Number.isInteger(away) ||
    home < 0 ||
    away < 0
  ) {
    return;
  }
  await tenantDb(membership.schoolId).leagueMatches.updateById(matchId, {
    homeScore: home,
    awayScore: away,
    status: "played",
  });
  revalidateSeason(seasonId || undefined);
  });
}

export async function saveLeaguePlayerStats(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Guardar estadísticas de jugador", formData, async () => {
    const { schoolId, school } = membership;
    const matchId = String(formData.get("matchId") ?? "");
    const playerId = String(formData.get("id") ?? "");
    const stats: Record<string, number> = {};
    for (const { key } of sportConfig(school.sport).playerStats) {
      const raw = String(formData.get(key) ?? "");
      if (raw && !/^\d{1,4}$/.test(raw)) return { error: "Escribe estadísticas enteras entre 0 y 9999." };
      if (Number(raw) > 0) stats[key] = Number(raw);
    }

    const seasonId = await db.transaction(async (tx) => {
      const [match] = await tx.select().from(leagueMatches)
        .where(and(eq(leagueMatches.id, matchId), eq(leagueMatches.schoolId, schoolId))).for("update");
      if (!match) return;
      const player = await tx.query.rosterPlayers.findFirst({
        where: and(eq(rosterPlayers.id, playerId), eq(rosterPlayers.schoolId, schoolId),
          inArray(rosterPlayers.teamId, [match.homeTeamId, match.awayTeamId])),
        columns: { teamId: true },
      });
      if (!player) return;
      if (Object.keys(stats).length) {
        await tx.insert(leagueMatchStats).values({ schoolId, matchId, playerId, teamId: player.teamId, stats })
          .onConflictDoUpdate({ target: [leagueMatchStats.matchId, leagueMatchStats.playerId], set: { stats } });
      } else {
        await tx.delete(leagueMatchStats).where(and(eq(leagueMatchStats.schoolId, schoolId),
          eq(leagueMatchStats.matchId, matchId), eq(leagueMatchStats.playerId, playerId)));
      }
      return match.seasonId;
    });
    if (!seasonId) return { error: "El jugador no está en el plantel de este partido." };
    revalidateSeason(seasonId);
    revalidatePath(`/admin/liga/temporadas/${seasonId}/partido/${matchId}`);
    return { ok: true };
  });
}
