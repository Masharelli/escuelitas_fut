import { asc, desc, eq } from "drizzle-orm";

import { leagueCharges, leagueMatches, rosterPlayers, seasons } from "@/db/schema";
import { CHARGE_STATUS_LABELS } from "@/lib/billing";
import { formatKickoff } from "@/lib/competition";
import { computeStandings } from "@/lib/league";
import { hasInstitutionAccess } from "@/lib/plan";
import { sportConfig } from "@/lib/sports";
import { tenantDb } from "@/lib/tenant-db";
import { complete, filters, subscriptionView, webLink, type AdminView } from "./admin-views";
import type { requireMobileAdministration } from "./admin-scope";
import { MobileApiError } from "./http";

type Scope = Awaited<ReturnType<typeof requireMobileAdministration>>;

const seasonLabels = { upcoming: "Próxima", active: "En curso", finished: "Terminada" };
const matchLabels = { scheduled: "Programado", played: "Jugado", canceled: "Cancelado" };
const seasonOptions = Object.entries(seasonLabels).map(([value, label]) => ({ value, label }));
const pageSize = 50;

function missing() {
  return new MobileApiError(404, "NOT_FOUND", "Registro de liga no disponible.");
}

export async function getLeagueView(scope: Scope, section: string, params: URLSearchParams) {
  const { school, schoolId, role } = scope.membership;
  const owner = role === "owner";
  const { id, offset } = filters(params);
  const sport = sportConfig(school.sport);
  const tdb = tenantDb(schoolId);

  if (section === "suscripcion") return subscriptionView(school, owner);
  if (section === "inicio" || section === "mas") {
    const available = hasInstitutionAccess(school);
    return complete({
      title: "Liga",
      subtitle: `${school.name} · ${sport.label}`,
      rows: [
        ...(available ? [
          { id: "equipos-liga", title: "Equipos", destination: "equipos-liga", subtitle: "Equipos y plantillas" },
          { id: "temporadas", title: "Temporadas", destination: "temporadas", subtitle: "Calendario, posiciones e inscripciones" },
        ] : []),
        ...(owner || !available ? [{
          id: "suscripcion", title: "Suscripción", destination: "suscripcion",
          subtitle: subscriptionView(school, owner).rows[0].title,
        }] : []),
      ],
    }, owner);
  }

  await scope.authorize(["owner", "admin"]);

  async function load(): Promise<AdminView> {
    switch (section) {
      case "equipos-liga": {
        const teams = await tdb.leagueTeams.findMany({
          orderBy: (team) => [asc(team.name), asc(team.id)], offset, limit: pageSize + 1,
        });
        return {
          title: "Equipos de liga", actions: ["createLeagueTeam"],
          nextOffset: teams.length > pageSize ? offset + pageSize : undefined,
          rows: teams.slice(0, pageSize).map((team) => ({
            id: team.id, title: team.name, subtitle: team.managerName ?? undefined, destination: "equipo-liga",
          })),
        };
      }
      case "equipo-liga": {
        const team = await tdb.leagueTeams.findById(id);
        if (!team) throw missing();
        const players = await tdb.rosterPlayers.findMany({
          where: eq(rosterPlayers.teamId, id),
          orderBy: (player) => [asc(player.name), asc(player.id)], offset, limit: pageSize + 1,
        });
        return {
          title: team.name, subtitle: "Plantilla",
          actions: ["addRosterPlayer", "deleteLeagueTeam"], fixed: { id, teamId: id },
          nextOffset: players.length > pageSize ? offset + pageSize : undefined,
          rows: [
            ...(offset === 0 && (team.managerName || team.managerPhone || team.managerEmail) ? [{
              id: "contacto", title: "Responsable",
              detail: [team.managerName, team.managerPhone, team.managerEmail].filter(Boolean).join("\n"),
            }] : []),
            ...players.slice(0, pageSize).map((player) => ({
              id: player.id, title: player.name, subtitle: [player.number, player.position].filter(Boolean).join(" · "),
              actions: ["removeRosterPlayer" as const], values: { id: player.id, teamId: id },
            })),
          ],
        };
      }
      case "temporadas": {
        const entries = await tdb.seasons.findMany({
          orderBy: (season) => [desc(season.createdAt), asc(season.id)], offset, limit: pageSize + 1,
        });
        return {
          title: "Temporadas", actions: ["createSeason"], fixed: { status: "active" },
          options: { leagueSeasonStatus: seasonOptions },
          nextOffset: entries.length > pageSize ? offset + pageSize : undefined,
          rows: entries.slice(0, pageSize).map((season) => ({
            id: season.id, title: season.name, subtitle: seasonLabels[season.status], destination: "temporada",
          })),
        };
      }
      case "temporada":
      case "posiciones-liga":
      case "inscripciones-liga": {
        const season = await tdb.seasons.findFirst({
          where: eq(seasons.id, id),
          with: { seasonTeams: { with: { team: { columns: { name: true } } } } },
        });
        if (!season) throw missing();

        if (section === "inscripciones-liga") {
          const charges = await tdb.leagueCharges.findMany({
            where: eq(leagueCharges.seasonId, id), with: { team: { columns: { name: true } } },
            orderBy: [asc(leagueCharges.createdAt), asc(leagueCharges.id)],
          });
          return {
            title: "Inscripciones", subtitle: season.name,
            actions: ["setRegistrationFee", ...(season.registrationFeeCents && season.seasonTeams.length
              ? ["generateRegistration" as const] : [])],
            fixed: { seasonId: id, fee: season.registrationFeeCents ? String(season.registrationFeeCents / 100) : "" },
            rows: charges.map((charge) => ({
              id: charge.id, title: charge.team.name, subtitle: CHARGE_STATUS_LABELS[charge.status],
              amountCents: charge.amountCents, currency: charge.currency,
              actions: charge.status === "pending" ? ["markRegistrationPaid", "cancelRegistrationCharge"] : [],
              values: { id: charge.id, seasonId: id },
            })),
          };
        }

        const matches = await tdb.leagueMatches.findMany({
          where: eq(leagueMatches.seasonId, id),
          with: { homeTeam: { columns: { name: true } }, awayTeam: { columns: { name: true } } },
          orderBy: [asc(leagueMatches.round), asc(leagueMatches.id)],
        });
        const registered = new Map(season.seasonTeams.map((entry) => [entry.teamId, entry.team.name]));

        if (section === "posiciones-liga") {
          const played = matches.flatMap((match) => match.status === "played" && match.homeScore !== null && match.awayScore !== null
            ? [{ homeTeamId: match.homeTeamId, awayTeamId: match.awayTeamId, homeScore: match.homeScore, awayScore: match.awayScore }]
            : []);
          const byPoints = sport.standings.rankBy === "points";
          return {
            title: "Posiciones", subtitle: byPoints ? "Por puntos" : "Por porcentaje de victorias",
            rows: computeStandings([...registered.keys()], played, sport.standings).map((row, index) => ({
              id: row.teamId, title: `${index + 1}. ${registered.get(row.teamId)}`,
              subtitle: byPoints ? `${row.points} pts` : `${Math.round(row.winPct * 100)} % de victorias`,
              detail: `${row.played} jugados · ${row.won} ganados · ${row.lost} perdidos` +
                (sport.standings.hasDraws ? ` · ${row.drawn} empatados` : ""),
            })),
          };
        }

        const allTeams = await tdb.leagueTeams.findMany({
          columns: { id: true, name: true }, orderBy: (team) => asc(team.name),
        });
        const options = allTeams.filter((team) => !registered.has(team.id))
          .map((team) => ({ value: team.id, label: team.name }));
        const publicUrl = webLink(`/e/${encodeURIComponent(school.slug)}/temporada/${encodeURIComponent(id)}`);
        return {
          title: season.name, subtitle: `${sport.label} · ${seasonLabels[season.status]}`,
          actions: [
            "setSeasonStatus",
            ...(options.length ? ["registerTeam" as const] : []),
            ...(matches.length ? ["clearSchedule" as const] : registered.size > 1 ? ["generateSchedule" as const] : []),
            "deleteSeason",
          ],
          options: { leagueSeasonStatus: seasonOptions, leagueTeams: options },
          fixed: { id, seasonId: id, status: season.status },
          rows: [
            { id, title: "Posiciones", destination: "posiciones-liga" },
            { id, title: "Inscripciones", destination: "inscripciones-liga" },
            ...(publicUrl ? [{ id: "publica", title: "Página pública", link: publicUrl, linkLabel: "Compartir temporada" }] : []),
            ...season.seasonTeams.map((entry) => ({
              id: entry.id, title: entry.team.name, subtitle: "Equipo inscrito",
              actions: ["unregisterTeam" as const], values: { id: entry.id, seasonId: id },
            })),
            ...matches.map((match) => ({
              id: match.id, title: `${match.homeTeam.name} vs. ${match.awayTeam.name}`,
              subtitle: `Jornada ${match.round} · ${matchLabels[match.status]}` +
                (match.homeScore !== null && match.awayScore !== null ? ` · ${match.homeScore} – ${match.awayScore}` : ""),
              destination: "partido-liga",
            })),
          ],
        };
      }
      case "partido-liga": {
        const match = await tdb.leagueMatches.findFirst({
          where: eq(leagueMatches.id, id),
          with: {
            homeTeam: { with: { roster: { orderBy: [asc(rosterPlayers.name)] } } },
            awayTeam: { with: { roster: { orderBy: [asc(rosterPlayers.name)] } } },
            stats: true,
          },
        });
        if (!match) throw missing();
        const statistics = new Map(match.stats.map((entry) => [entry.playerId, entry.stats]));
        return {
          title: `${match.homeTeam.name} vs. ${match.awayTeam.name}`,
          subtitle: [`Jornada ${match.round}`, matchLabels[match.status],
            match.homeScore !== null && match.awayScore !== null ? `${match.homeScore} – ${match.awayScore}` : null,
            match.scheduledAt ? formatKickoff(match.scheduledAt) : null, match.location].filter(Boolean).join(" · "),
          actions: ["saveLeagueResult"],
          fixed: { matchId: id, seasonId: match.seasonId,
            homeScore: match.homeScore?.toString() ?? "", awayScore: match.awayScore?.toString() ?? "" },
          rows: [match.homeTeam, match.awayTeam].flatMap((team) => team.roster
            .filter((player) => player.schoolId === schoolId)
            .map((player) => {
              const saved = statistics.get(player.id);
              return {
                id: player.id, title: player.name, subtitle: [team.name, player.number].filter(Boolean).join(" · "),
                detail: sport.playerStats.map(({ key, label }) => `${label} ${saved?.[key] ?? 0}`).join(" · "),
                actions: ["saveLeaguePlayerStats" as const],
                values: { id: player.id, matchId: id, ...Object.fromEntries(sport.playerStats.map(({ key }) =>
                  [key, String(saved?.[key] ?? 0)])) },
              };
            })),
        };
      }
      default: throw missing();
    }
  }

  return complete(await load(), owner, sport.sport);
}
