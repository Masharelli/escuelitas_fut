import Link from "next/link";
import { desc, eq } from "drizzle-orm";

import { matches, tournamentStandings, type tournaments } from "@/db/schema";
import { rankTournamentStandings, TOURNAMENT_FORMAT_LABELS } from "@/lib/competition";
import { tenantDb } from "@/lib/tenant-db";
import { MatchList } from "../partidos/match-list";
import { AddStandingDialog, ResultsImageForm } from "./forms";
import { removeResultsImage } from "./actions";

type Tournament = typeof tournaments.$inferSelect & { category: { name: string } | null };

export const tournamentViews = [
  { key: "posiciones", label: "Posiciones" },
  { key: "partidos", label: "Partidos" },
  { key: "resultados", label: "Resultados oficiales" },
] as const;

export type TournamentView = typeof tournamentViews[number]["key"];

const shortDate = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function describeTournament(tournament: Tournament, today: string) {
  const dateLabels = [tournament.startsOn, tournament.endsOn].filter((date): date is string => !!date);
  const currentYear = today.slice(0, 4);
  const formatter = dateLabels.every((date) => date.startsWith(currentYear)) ? shortDate : fullDate;
  const dateValues = dateLabels.map((date) => new Date(`${date}T00:00:00Z`));
  const [start, end] = dateValues;
  const dates = end && start <= end
    ? formatter.formatRange(start, end)
    : dateValues.map((date) => formatter.format(date)).join(" – ");

  return {
    format: tournament.format === "league" ? "Liga" : TOURNAMENT_FORMAT_LABELS[tournament.format],
    dates: dateLabels.length === 1 ? `${tournament.startsOn ? "Desde" : "Hasta"} ${dates}` : dates,
  };
}

export function TournamentPanel({
  schoolId,
  tournament,
  today,
  view,
  tabHrefs,
}: {
  schoolId: string;
  tournament: Tournament;
  today: string;
  view: TournamentView;
  tabHrefs: string[];
}) {
  const { format, dates } = describeTournament(tournament, today);
  return (
    <section
      id="torneo-seleccionado"
      aria-labelledby="torneo-nombre"
      tabIndex={-1}
      className="min-w-0 scroll-mt-4 px-3 py-4 outline-none sm:p-5 @min-[45rem]:scroll-mt-64 @min-[60rem]:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 id="torneo-nombre" className="min-w-0 font-display text-2xl leading-tight font-extrabold wrap-anywhere sm:text-3xl @min-[60rem]:text-4xl">
            {tournament.name}
          </h2>
          <p className="mt-1 text-sm wrap-anywhere text-ink-soft sm:text-base">
            {[format, tournament.category?.name, dates].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Link
          href={`/admin/torneos/${tournament.id}`}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-outline-variant px-3 py-2 text-sm font-semibold text-pitch transition-colors hover:border-pitch hover:bg-surface-container"
        >
          Ver torneo
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M4 12 12 4M6 4h6v6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
      </div>
      <nav aria-label="Vistas del torneo" className="mt-5 grid grid-cols-[1fr_0.8fr_1.3fr] gap-1 border-b border-outline-variant pb-1 sm:mt-6 sm:flex sm:gap-2">
        {tournamentViews.map(({ key, label }, index) => (
          <Link
            key={key}
            href={tabHrefs[index]}
            scroll={false}
            prefetch={false}
            aria-current={view === key ? "page" : undefined}
            className="flex min-h-11 items-center justify-center rounded-xl px-1.5 py-2.5 text-center text-sm leading-tight font-semibold text-ink-soft transition-colors hover:bg-surface-container aria-[current=page]:bg-primary-container aria-[current=page]:text-on-primary-container sm:px-4"
          >
            {label}
          </Link>
        ))}
      </nav>
      <div className="@container mt-4 sm:mt-5">
        {view === "posiciones" && <Standings schoolId={schoolId} tournamentId={tournament.id} />}
        {view === "partidos" && <TournamentMatches schoolId={schoolId} tournamentId={tournament.id} />}
        {view === "resultados" && <OfficialTournamentResults tournament={tournament} />}
      </div>
    </section>
  );
}

async function Standings({ schoolId, tournamentId }: { schoolId: string; tournamentId: string }) {
  const standings = await tenantDb(schoolId).tournamentStandings.findMany({
    where: eq(tournamentStandings.tournamentId, tournamentId),
  });
  const table = rankTournamentStandings(standings);

  return (
    <>
      {table.length ? (
        <div className="rounded-xl border border-outline-variant">
          <table className="w-full table-fixed border-separate border-spacing-0 text-sm sm:text-base">
            <caption className="sr-only">Tabla de posiciones</caption>
            <thead className="bg-surface-container text-ink">
              <tr>
                <th scope="col" className="w-9 rounded-s-xl py-2.5 text-center sm:w-13"><abbr title="Posición" className="no-underline">Pos.</abbr></th>
                <th scope="col" className="px-1.5 py-2.5 text-start sm:px-3">Equipo</th>
                <th scope="col" className="w-9 py-2.5 text-center sm:w-14"><abbr title="Partidos jugados" className="no-underline">PJ</abbr></th>
                <th scope="col" className="w-9 py-2.5 text-center sm:w-14"><abbr title="Diferencia de goles" className="no-underline">DG</abbr></th>
                <th scope="col" className="w-9 rounded-e-xl py-2.5 text-center sm:w-15"><abbr title="Puntos" className="no-underline">Pts</abbr></th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {table.map((standing, index) => (
                <tr key={standing.id} className={`[&:not(:last-child)>*]:border-b [&>*]:border-outline-variant ${standing.isOurs ? "bg-primary-container/75 font-bold text-on-primary-container" : "text-ink"}`}>
                  <td className="py-3 text-center">{index + 1}</td>
                  <th scope="row" className="px-1.5 py-3 text-start font-semibold wrap-anywhere sm:px-3">{standing.teamName}{standing.isOurs && <span className="sr-only"> (mi equipo)</span>}</th>
                  <td className="px-0.5 text-center wrap-anywhere">{standing.played}</td>
                  <td className="px-0.5 text-center wrap-anywhere">{standing.gd > 0 ? `+${standing.gd}` : standing.gd}</td>
                  <td className="px-0.5 text-center font-bold wrap-anywhere">{standing.pts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-outline-variant p-4 text-sm text-ink-soft">Aún no hay equipos en la tabla de posiciones.</p>
      )}
      <div className="mt-4">
        <AddStandingDialog key={tournamentId} tournamentId={tournamentId} />
      </div>
    </>
  );
}

async function TournamentMatches({ schoolId, tournamentId }: { schoolId: string; tournamentId: string }) {
  const tournamentMatches = await tenantDb(schoolId).matches.findMany({
    where: eq(matches.tournamentId, tournamentId),
    with: { team: { columns: { name: true } } },
    orderBy: [desc(matches.kickoffAt)],
  });

  return tournamentMatches.length ? (
    <MatchList matches={tournamentMatches} />
  ) : (
    <p className="rounded-xl border border-dashed border-outline-variant p-4 text-sm text-ink-soft">
      Aún no hay partidos en este torneo. Puedes vincular uno al agendarlo en <Link href="/admin/partidos" className="font-semibold text-pitch underline">Partidos</Link>.
    </p>
  );
}

export function OfficialTournamentResults({ tournament }: {
  tournament: Pick<Tournament, "id" | "name" | "resultsImageUrl">;
}) {
  return tournament.resultsImageUrl ? (
    <div className="space-y-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={tournament.resultsImageUrl} alt={`Resultados de ${tournament.name}`} className="max-h-[520px] w-auto max-w-full rounded-xl border border-outline-variant" />
      <form action={removeResultsImage}>
        <input type="hidden" name="tournamentId" value={tournament.id} />
        <button type="submit" className="md-button md-outlined" data-glass-tone="danger">Quitar imagen</button>
      </form>
    </div>
  ) : (
    <div className="rounded-xl border border-outline-variant bg-surface p-4">
      <p className="mb-3 text-sm text-ink-soft">Sube una foto de la tabla o de los resultados publicados por el organizador.</p>
      <ResultsImageForm key={tournament.id} tournamentId={tournament.id} />
    </div>
  );
}
