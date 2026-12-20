import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";

import { FilterBar } from "@/components/filter-bar";
import { PortalIcon } from "@/components/portal/portal-icon";
import { EmptyState, PageHeader } from "@/components/ui";
import {
  matches as matchesTable,
  teams as teamsTable,
  tournaments as tournamentsTable,
} from "@/db/schema";
import { MATCH_STATUS_LABELS, type MatchStatus } from "@/lib/competition";
import { ADMIN_ROLES, requireInstitutionRole } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import { ScheduleMatchDialog } from "./forms";
import { MatchList } from "./match-list";

const views = ["proximos", "resultados"] as const;
type MatchView = (typeof views)[number];

const viewOptions: Record<MatchView, { label: string; statuses: MatchStatus[] }> = {
  proximos: { label: "Próximos", statuses: ["scheduled", "postponed"] },
  resultados: { label: "Resultados", statuses: ["played", "canceled"] },
};

type Filters = { equipo?: string; torneo?: string; estado?: string };

function agendaHref(view: MatchView, { equipo, torneo, estado }: Filters) {
  const params = new URLSearchParams();
  if (view === "resultados") params.set("vista", view);
  if (equipo) params.set("equipo", equipo);
  if (torneo) params.set("torneo", torneo);
  if (estado && viewOptions[view].statuses.some((status) => status === estado)) params.set("estado", estado);
  return params.size ? `/admin/partidos?${params}` : "/admin/partidos";
}

export default async function AdminPartidosPage({
  searchParams,
}: {
  searchParams: Promise<Filters & { vista?: string }>;
}) {
  const [{ membership }, filters] = await Promise.all([requireInstitutionRole(ADMIN_ROLES), searchParams]);
  const { equipo, torneo, estado, vista } = filters;
  const resultStatus = viewOptions.resultados.statuses.some((status) => status === estado);
  const view = vista === "resultados" || (vista !== "proximos" && resultStatus) ? "resultados" : "proximos";
  const { statuses } = viewOptions[view];
  const selectedStatus = statuses.find((status) => status === estado);

  // Los enlaces anteriores con un estado final siguen abriendo Resultados.
  if ((view === "resultados" && vista !== "resultados") || (estado && !selectedStatus)) {
    redirect(agendaHref(view, filters));
  }

  const tdb = tenantDb(membership.schoolId);
  const [matches, teams, tournaments] = await Promise.all([
    tdb.matches.findMany({
      where: and(
        inArray(matchesTable.status, selectedStatus ? [selectedStatus] : statuses),
        equipo ? eq(matchesTable.teamId, equipo) : undefined,
        torneo ? eq(matchesTable.tournamentId, torneo) : undefined,
      ),
      with: { team: { columns: { name: true } } },
      orderBy: [view === "proximos" ? asc(matchesTable.kickoffAt) : desc(matchesTable.kickoffAt)],
    }),
    tdb.teams.findMany({ columns: { id: true, name: true }, orderBy: [asc(teamsTable.name)] }),
    tdb.tournaments.findMany({ columns: { id: true, name: true }, orderBy: [asc(tournamentsTable.name)] }),
  ]);

  const teamOptions = teams.map(({ id, name }) => ({ value: id, label: name }));
  const tournamentOptions = tournaments.map(({ id, name }) => ({ value: id, label: name }));
  const statusOptions = statuses.map((status) => ({ value: status, label: MATCH_STATUS_LABELS[status] }));
  const hasFilters = Boolean(equipo || torneo || selectedStatus);

  return (
    <div className="@container mx-auto w-full max-w-6xl">
      <PageHeader
        title={<span className="sm:text-5xl">Partidos</span>}
        subtitle="Agenda los partidos de tus equipos y captura los resultados."
        action={<ScheduleMatchDialog teams={teamOptions} tournaments={tournamentOptions} />}
      />

      <nav aria-label="Vistas de partidos" className="mb-5 flex border-b border-outline-variant sm:mb-6">
        {views.map((item) => (
          <Link
            key={item}
            href={agendaHref(item, filters)}
            scroll={false}
            aria-current={item === view ? "page" : undefined}
            className="inline-flex min-h-11 min-w-0 items-center justify-center rounded-t-xl border border-b-0 border-outline-variant bg-surface px-5 py-2.5 text-sm font-semibold text-ink-soft hover:bg-chalk-deep focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pitch aria-[current=page]:border-primary-container aria-[current=page]:bg-primary-container aria-[current=page]:text-on-primary-container sm:min-w-36 sm:text-base"
          >
            {viewOptions[item].label}
          </Link>
        ))}
      </nav>

      <FilterBar
        separated
        selects={[
          { key: "equipo", label: "Filtrar por equipo", allLabel: "Todos los equipos", icon: "teams", options: teamOptions },
          { key: "torneo", label: "Filtrar por torneo", allLabel: "Todos los torneos", icon: "trophy", options: tournamentOptions },
          { key: "estado", label: "Filtrar por estado", allLabel: "Todos los estados", icon: "attendance", options: statusOptions },
        ]}
      />

      {matches.length ? (
        <MatchList matches={matches} />
      ) : (
        <EmptyState
          icon={<PortalIcon icon={view === "proximos" ? "calendar" : "matches"} />}
          title={hasFilters ? "No hay partidos con estos filtros" : view === "proximos" ? "No hay partidos programados" : "Aún no hay resultados"}
          description={!hasFilters && view === "proximos" ? "Usa Agendar partido para añadir un encuentro." : undefined}
        />
      )}
    </div>
  );
}
