import Link from "next/link";
import { asc, desc } from "drizzle-orm";

import { FilterBar } from "@/components/filter-bar";
import { PortalIcon } from "@/components/portal/portal-icon";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { categories as categoriesTable, tournaments as tournamentsTable } from "@/db/schema";
import { billingDate } from "@/lib/billing-rules";
import { ADMIN_ROLES, requireInstitutionRole } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import { CreateTournamentDialog } from "./forms";
import { describeTournament, TournamentPanel, tournamentViews, type TournamentView } from "./tournament-panel";

const statusLabels = {
  upcoming: { label: "Próximo", className: "bg-tertiary-container text-on-tertiary-container" },
  active: { label: "En curso", className: "bg-primary-container text-on-primary-container" },
  finished: { label: "Finalizado", className: "bg-chalk-deep text-ink-soft" },
};

export default async function AdminTorneosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; cat?: string | string[]; torneo?: string | string[]; vista?: string | string[] }>;
}) {
  const [{ membership }, { q, cat, torneo, vista }] = await Promise.all([
    requireInstitutionRole(ADMIN_ROLES),
    searchParams,
  ]);
  const tdb = tenantDb(membership.schoolId);
  const [tournaments, categories] = await Promise.all([
    tdb.tournaments.findMany({
      with: { category: { columns: { name: true } } },
      orderBy: [desc(tournamentsTable.createdAt), asc(tournamentsTable.id)],
    }),
    tdb.categories.findMany({ orderBy: [asc(categoriesTable.name)] }),
  ]);

  const categoryOptions = categories.map(({ id, name }) => ({ value: id, label: name }));
  const category = categories.find(({ id }) => id === cat)?.id;
  const query = typeof q === "string" ? q.trim() : "";
  const searchTerm = normalize(query);
  const results = tournaments.filter(({ categoryId, name }) =>
    (!category || categoryId === category) && (!searchTerm || normalize(name).includes(searchTerm)),
  );
  const selected = results.find(({ id }) => id === torneo) ?? results[0];
  const view = tournamentViews.find(({ key }) => key === vista)?.key ?? "posiciones";
  const selectedView = !torneo || selected?.id === torneo ? view : "posiciones";
  const today = billingDate();

  function tournamentHref(id: string, nextView: TournamentView = "posiciones") {
    const params = new URLSearchParams({ torneo: id });
    if (query) params.set("q", query);
    if (category) params.set("cat", category);
    if (nextView !== "posiciones") params.set("vista", nextView);
    return `/admin/torneos?${params}`;
  }

  return (
    <div className="mx-auto w-full max-w-[80rem]">
      <PageHeader
        title={<span className="sm:text-5xl">Torneos</span>}
        subtitle="Consulta partidos y tablas de posiciones."
        action={<CreateTournamentDialog categories={categoryOptions} />}
      />
      {tournaments.length > 0 && (
        <div className="max-w-3xl">
          <FilterBar
            key={typeof torneo === "string" ? torneo : undefined}
            separated
            search={{ key: "q", placeholder: "Buscar torneo", grouped: true }}
            selects={[{
              key: "cat",
              label: "Filtrar por categoría",
              allLabel: "Todas las categorías",
              icon: "trophy",
              options: categoryOptions,
            }]}
          />
        </div>
      )}
      {selected ? (
        <Card padded={false} className="@container">
          <div className="grid @min-[45rem]:grid-cols-[minmax(13rem,1fr)_minmax(0,2fr)]">
            <nav aria-labelledby="lista-torneos" className="min-w-0 border-b border-outline-variant @min-[45rem]:border-e @min-[45rem]:border-b-0">
              <h2 id="lista-torneos" className="px-4 pt-4 pb-2 font-display text-xl font-extrabold sm:px-5 sm:pt-5 sm:text-2xl">
                Mis torneos
              </h2>
              <ul className="max-h-[27rem] space-y-2 overflow-y-auto overscroll-contain p-3 sm:p-4 @min-[45rem]:max-h-[35rem]">
                {results.map((tournament) => {
                  const { format, dates } = describeTournament(tournament, today);
                  const status = statusLabels[displayStatus(tournament, today)];
                  const active = selected.id === tournament.id;
                  return (
                    <li key={tournament.id}>
                      <Link
                        href={`${tournamentHref(tournament.id)}#torneo-seleccionado`}
                        aria-current={active ? "true" : undefined}
                        prefetch={false}
                        className="block rounded-xl border border-outline-variant bg-surface px-3 py-2.5 transition-colors hover:bg-surface-container aria-[current=true]:bg-primary-container/65 aria-[current=true]:shadow-[inset_3px_0_0_var(--color-pitch)]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                          <span className="min-w-0 flex-1 font-semibold wrap-anywhere">{tournament.name}</span>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${status.className}`}>{status.label}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-xs text-ink-soft sm:text-sm">
                          <span className="min-w-0 wrap-anywhere">{[format, tournament.category?.name].filter(Boolean).join(" · ")}</span>
                          {dates && <span>{dates}</span>}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <TournamentPanel
              schoolId={membership.schoolId}
              tournament={selected}
              today={today}
              view={selectedView}
              tabHrefs={tournamentViews.map(({ key }) => tournamentHref(selected.id, key))}
            />
          </div>
        </Card>
      ) : (
        <EmptyState
          icon={<PortalIcon icon="trophy" />}
          title={tournaments.length ? "No encontramos torneos con esos filtros" : "Aún no tienes torneos"}
          description={tournaments.length ? "Prueba con otro nombre o categoría." : "Crea un torneo para agrupar partidos y llevar su tabla de posiciones."}
        />
      )}
    </div>
  );
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function displayStatus(tournament: typeof tournamentsTable.$inferSelect, today: string) {
  if (tournament.status === "finished" || (tournament.endsOn && tournament.endsOn < today)) return "finished";
  if (tournament.startsOn && tournament.startsOn > today) return "upcoming";
  return tournament.status;
}
