"use server";

import { recordActivity } from "@/lib/activity";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { matches } from "@/db/schema";
import { requireInstitutionRole, STAFF_ROLES } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import { assertTeamAccess } from "@/lib/coach";
import { addDays, schoolNow } from "@/lib/calendar";
import { formatKickoff, toDatetimeLocal } from "@/lib/competition";
import { syncOwnStanding } from "@/lib/match-events";
import { guardiansOfTeam, notifyUsers } from "@/lib/notifications";
import { getTeamGuardianUsers } from "@/lib/guardians";

export type FormState = { error?: string; ok?: boolean } | undefined;

const createSchema = z.object({
  teamId: z.string().min(1, "Elige un equipo"),
  opponentName: z.string().min(1, "Escribe el rival"),
  kickoff: z.string().min(1, "Elige fecha y hora"),
  isHome: z.string().nullish(), // "home" | "away"
  location: z.string().nullish(),
  mapUrl: z.string().nullish(),
  requiredUniform: z.string().nullish(),
  tournamentId: z.string().nullish(),
});

export async function createMatch(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  return scheduleMatch(formData, false);
}

export async function createMatchInAgenda(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return scheduleMatch(formData, true);
}

async function scheduleMatch(formData: FormData, modal: boolean): Promise<FormState> {
  const { membership, session } = await requireInstitutionRole(STAFF_ROLES);
  return recordActivity(membership, session.user.name, "Crear partido", formData, async () => {
  const parsed = createSchema.safeParse({
    teamId: formData.get("teamId"),
    opponentName: formData.get("opponentName"),
    kickoff: formData.get("kickoff"),
    isHome: formData.get("isHome"),
    location: formData.get("location"),
    mapUrl: formData.get("mapUrl"),
    requiredUniform: formData.get("requiredUniform"),
    tournamentId: formData.get("tournamentId"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const kickoffAt = new Date(parsed.data.kickoff);
  if (Number.isNaN(kickoffAt.getTime())) {
    return { error: "Fecha y hora inválidas" };
  }

  const tdb = tenantDb(membership.schoolId);

  const team = await tdb.teams.findById(parsed.data.teamId);
  if (!team) return { error: "Equipo inválido" };
  await assertTeamAccess(membership, team.id);

  let tournamentId: string | null = null;
  if (parsed.data.tournamentId) {
    const t = await tdb.tournaments.findById(parsed.data.tournamentId);
    if (t) tournamentId = t.id;
  }

  await tdb.matches.insert({
    teamId: team.id,
    opponentName: parsed.data.opponentName.trim(),
    kickoffAt,
    isHome: parsed.data.isHome !== "away",
    location: parsed.data.location?.trim() || null,
    mapUrl: parsed.data.mapUrl?.trim() || null,
    requiredUniform: parsed.data.requiredUniform?.trim() || null,
    tournamentId,
  });

  revalidatePath("/admin/partidos");
  revalidatePath(`/coach/equipos/${team.id}`);
  if (membership.role === "coach") redirect(`/coach/equipos/${team.id}`);
  if (!modal) redirect("/admin/partidos");
  return { ok: true };
  });
}

const editSchema = createSchema.omit({ teamId: true, tournamentId: true });

type NoticeMatch = {
  schoolId: string;
  teamId: string;
  opponentName: string;
  isHome: boolean;
};

/** Avisa a los tutores del equipo un cambio en el partido. */
async function notifyMatchChange(match: NoticeMatch, teamName: string, heading: string, body: string) {
  await notifyUsers(await guardiansOfTeam(match.teamId), {
    schoolId: match.schoolId,
    type: "match_upcoming",
    title: `${heading}: ${teamName} ${match.isHome ? "vs" : "@"} ${match.opponentName}`,
    body,
    link: "/padres/agenda?tipo=partidos",
  });
}

/** Cambia los datos de un partido sin perder su convocatoria ni las respuestas. */
export async function updateMatch(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await requireInstitutionRole(STAFF_ROLES);
  return recordActivity(membership, session.user.name, "Modificar partido", formData, async () => {
    const parsed = editSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    }
    const kickoffAt = new Date(parsed.data.kickoff);
    if (Number.isNaN(kickoffAt.getTime())) return { error: "Fecha y hora inválidas" };

    const tdb = tenantDb(membership.schoolId);
    const match = await tdb.matches.findFirst({
      where: eq(matches.id, String(formData.get("matchId") ?? "")),
      with: { team: true },
    });
    if (!match) return { error: "Partido no encontrado" };
    await assertTeamAccess(membership, match.teamId);

    const moved = toDatetimeLocal(kickoffAt) !== toDatetimeLocal(match.kickoffAt);
    const location = parsed.data.location?.trim() || null;
    // Dar nueva fecha a un partido pospuesto lo vuelve a programar.
    const status = moved && match.status === "postponed" ? "scheduled" : match.status;
    const details = {
      opponentName: parsed.data.opponentName.trim(),
      isHome: parsed.data.isHome !== "away",
      location,
      status,
    };
    await tdb.matches.updateById(match.id, {
      ...details,
      ...(moved ? { kickoffAt } : {}),
      mapUrl: parsed.data.mapUrl?.trim() || null,
      requiredUniform: parsed.data.requiredUniform?.trim() || null,
    });

    if (status === "scheduled" && kickoffAt > schoolNow() && (moved || location !== match.location)) {
      await notifyMatchChange(
        { ...match, ...details },
        match.team.name,
        moved ? "Nueva fecha" : "Cambio de lugar",
        `${formatKickoff(kickoffAt)}${location ? ` · ${location}` : ""}. Revisa tu respuesta a la convocatoria.`
      );
    }

    revalidatePath(`/admin/partidos/${match.id}`);
    revalidatePath(`/coach/partidos/${match.id}`);
    revalidatePath("/admin/partidos");
    revalidatePath("/admin/calendario");
    return { ok: true };
  });
}

/**
 * Guarda el marcador de un partido y las estadísticas por jugador. Marca el
 * partido como jugado. Las stats vienen como campos goals_<id> / assists_<id>;
 * la lista de alumnos viaja en `studentIds` (separados por coma).
 */
export async function saveResult(
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await requireInstitutionRole(STAFF_ROLES);
  return recordActivity(membership, session.user.name, "Guardar resultado de partido", formData, async () => {
  const matchId = String(formData.get("matchId") ?? "");
  const ourScore = Number(formData.get("ourScore"));
  const opponentScore = Number(formData.get("opponentScore"));

  if (!matchId) return { error: "Partido no encontrado" };
  if (
    !Number.isInteger(ourScore) ||
    !Number.isInteger(opponentScore) ||
    ourScore < 0 ||
    opponentScore < 0
  ) {
    return { error: "Marcador inválido" };
  }

  const tdb = tenantDb(membership.schoolId);
  const match = await tdb.matches.findById(matchId);
  if (!match) return { error: "Partido no encontrado" };
  await assertTeamAccess(membership, match.teamId);

  // Estadísticas por jugador (solo guarda filas con goles o asistencias).
  const ids = String(formData.get("studentIds") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const rows = ids
    .map((studentId) => ({
      studentId,
      goals: Math.max(0, Number(formData.get(`goals_${studentId}`)) || 0),
      assists: Math.max(0, Number(formData.get(`assists_${studentId}`)) || 0),
      yellowCards: Math.max(0, Number(formData.get(`yellow_${studentId}`)) || 0),
      redCards: Math.max(0, Number(formData.get(`red_${studentId}`)) || 0),
      minutesPlayed: Math.max(0, Number(formData.get(`min_${studentId}`)) || 0),
    }))
    .filter(
      (r) =>
        r.goals > 0 ||
        r.assists > 0 ||
        r.yellowCards > 0 ||
        r.redCards > 0 ||
        r.minutesPlayed > 0
    );

  await tdb.matchPlayerStats.replaceForMatch(matchId, rows);
  await tdb.matches.updateById(matchId, {
    ourScore,
    opponentScore,
    status: "played",
  });

  const team = await tdb.teams.findById(match.teamId);
  if (team) await syncOwnStanding({ ...match, team }, { keepLonger: true });

  // Avisa a los tutores del equipo que ya hay resultado.
  const recipients = await guardiansOfTeam(match.teamId);
  if (team && recipients.length > 0) {
    const outcome =
      ourScore > opponentScore
        ? "Victoria"
        : ourScore < opponentScore
          ? "Derrota"
          : "Empate";
    const scoreline = match.isHome
      ? `${team.name} ${ourScore}-${opponentScore} ${match.opponentName}`
      : `${match.opponentName} ${opponentScore}-${ourScore} ${team.name}`;
    await notifyUsers(recipients, {
      schoolId: membership.schoolId,
      type: "match_result",
      title: `${outcome}: ${scoreline}`,
      body: `Ya está disponible el resultado del partido de ${team.name}.`,
      link: "/padres/partidos",
    });
  }

  revalidatePath(`/admin/partidos/${matchId}`);
  revalidatePath(`/coach/partidos/${matchId}`);
  revalidatePath("/admin/partidos");
  return { ok: true };
  });
}

export async function setMatchStatus(formData: FormData) {
  const { membership, session } = await requireInstitutionRole(STAFF_ROLES);
  return recordActivity(membership, session.user.name, "Cambiar estado de partido", formData, async () => {
  const matchId = String(formData.get("matchId") ?? "");
  const status = String(formData.get("status") ?? "");
  const allowed = ["scheduled", "canceled", "postponed"] as const;
  if (matchId && (allowed as readonly string[]).includes(status)) {
    const tdb = tenantDb(membership.schoolId);
    const match = await tdb.matches.findFirst({ where: eq(matches.id, matchId), with: { team: true } });
    if (!match) return;
    await assertTeamAccess(membership, match.teamId);
    if (match.status === status) return;
    await tdb.matches.updateById(matchId, {
      status: status as (typeof allowed)[number],
    });
    if (match.status === "played") {
      await syncOwnStanding(match);
    } else if (match.kickoffAt > addDays(schoolNow(), -1)) {
      const when = formatKickoff(match.kickoffAt);
      const [heading, body] = status === "canceled"
        ? ["Partido cancelado", `Ya no se jugará el partido del ${when}.`]
        : status === "postponed"
          ? ["Partido pospuesto", `No se jugará el ${when}. Te avisaremos la nueva fecha.`]
          : ["Partido confirmado", `Se jugará el ${when}.`];
      await notifyMatchChange(match, match.team.name, heading, body);
    }
    revalidatePath(`/admin/partidos/${matchId}`);
    revalidatePath(`/coach/partidos/${matchId}`);
    revalidatePath("/admin/partidos");
  }
  });
}

export async function deleteMatch(formData: FormData) {
  const { membership, session } = await requireInstitutionRole(STAFF_ROLES);
  return recordActivity(membership, session.user.name, "Eliminar partido", formData, async () => {
  const matchId = String(formData.get("matchId") ?? "");
  if (!matchId) redirect("/admin/partidos");

  const tdb = tenantDb(membership.schoolId);
  const match = await tdb.matches.findFirst({ where: eq(matches.id, matchId), with: { team: true } });
  if (!match) redirect("/admin/partidos");
  await assertTeamAccess(membership, match.teamId);

  await tdb.matches.deleteById(matchId);
  if (match.status === "played") {
    await syncOwnStanding(match);
  } else if (match.status === "scheduled" && match.kickoffAt > schoolNow()) {
    await notifyMatchChange(match, match.team.name, "Partido cancelado",
      `Ya no se jugará el partido del ${formatKickoff(match.kickoffAt)}.`);
  }

  revalidatePath("/admin/partidos");
  revalidatePath(`/coach/equipos/${match.teamId}`);
  redirect(
    membership.role === "coach"
      ? `/coach/equipos/${match.teamId}`
      : "/admin/partidos"
  );
  });
}

/**
 * Designa (o quita) al "papá estadístico" de un partido: un tutor que capturará
 * el partido en vivo. `scorekeeperUserId` vacío lo quita.
 */
export async function designateScorekeeper(formData: FormData) {
  const { membership, session } = await requireInstitutionRole(STAFF_ROLES);
  return recordActivity(membership, session.user.name, "Designar estadístico del partido", formData, async () => {
  const matchId = String(formData.get("matchId") ?? "");
  const userId = String(formData.get("scorekeeperUserId") ?? "").trim();
  if (!matchId) redirect("/admin/partidos");

  const tdb = tenantDb(membership.schoolId);
  const match = await tdb.matches.findById(matchId);
  if (!match) redirect("/admin/partidos");
  await assertTeamAccess(membership, match.teamId);

  if (userId && !(await getTeamGuardianUsers(match.teamId)).some((user) => user.id === userId)) return;
  await tdb.matches.updateById(matchId, {
    scorekeeperUserId: userId || null,
  });

  revalidatePath(`/admin/partidos/${matchId}`);
  revalidatePath(`/coach/partidos/${matchId}`);
  });
}
