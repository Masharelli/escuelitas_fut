import Link from "next/link";

import { PortalIcon } from "@/components/portal/portal-icon";
import { RsvpButtons } from "@/components/rsvp-buttons";
import { EmptyState, PageHeader } from "@/components/ui";
import { rankTournamentStandings, scoreLabel, TOURNAMENT_FORMAT_LABELS } from "@/lib/competition";
import { getFamilyPortal } from "@/lib/guardians";
import { schoolNow } from "@/lib/calendar";
import { getFamilyAgenda, type AgendaCompetition, type AgendaEvent, type AgendaFilter, type AgendaResponse } from "./data";

const TYPES: { id: AgendaFilter; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "partidos", label: "Partidos" },
  { id: "entrenamientos", label: "Entrenamientos" },
];
const calendarDay = new Intl.DateTimeFormat("es-MX", { day: "numeric" });
const calendarLabel = new Intl.DateTimeFormat("es-MX", { weekday: "short", month: "short" });
const calendarTime = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit" });
const HISTORY_SIZE = 12;

type AgendaChild = Awaited<ReturnType<typeof getFamilyPortal>>["children"][number];

export default async function FamilyAgendaPage({ searchParams }: {
  searchParams: Promise<{ tipo?: string; hijo?: string; historial?: string }>;
}) {
  const { tipo, hijo, historial } = await searchParams;
  const { session, children } = await getFamilyPortal();
  const category = TYPES.find((type) => type.id === tipo)?.id ?? "todos";
  const child = children.find((candidate) => candidate.id === hijo);
  const agendaChildren = child ? [child] : children;
  const duplicateNames = new Set(children
    .filter((candidate, index) => children.findIndex((other) => other.firstName === candidate.firstName) !== index)
    .map((candidate) => candidate.firstName));
  const now = schoolNow();
  const { events, responses, competitions } = await getFamilyAgenda(agendaChildren, category);
  const upcoming: AgendaEvent[] = [];
  const postponed: AgendaEvent[] = [];
  const history: AgendaEvent[] = [];
  for (const event of events) {
    if (event.kind === "match" && event.status === "postponed") {
      postponed.push(event);
    } else if (event.date >= now && (event.kind === "session" || event.status === "scheduled")) {
      upcoming.push(event);
    } else {
      history.push(event);
    }
  }
  upcoming.sort(byDate);
  postponed.sort((a, b) => byDate(b, a));
  history.sort((a, b) => byDate(b, a));

  const responsesByMatch = new Map<string, AgendaResponse[]>();
  for (const response of responses) {
    if (!response.matchId) continue;
    const list = responsesByMatch.get(response.matchId) ?? [];
    list.push(response);
    responsesByMatch.set(response.matchId, list);
  }
  const number = typeof historial === "string" && /^[1-9]\d*$/.test(historial) ? Number(historial) : 1;
  const pages = Math.max(1, Math.ceil(history.length / HISTORY_SIZE));
  const currentPage = Math.min(number, pages);
  const first = (currentPage - 1) * HISTORY_SIZE;
  const visibleHistory = history.slice(first, first + HISTORY_SIZE);
  const tables = competitions.filter((competition) => competition.standings.length > 0);
  const feed = (items: AgendaEvent[]) => (
    <ul className="space-y-2.5">
      {items.map((event) => (
        <EventCard
          key={eventId(event)}
          event={event}
          kids={agendaChildren.filter((candidate) => candidate.teamId === event.teamId)}
          responses={responsesByMatch.get(event.id) ?? []}
          userId={session.user.id}
          now={now}
        />
      ))}
    </ul>
  );

  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageHeader title="Agenda" subtitle="Partidos y entrenamientos de tus hijos." />
      <div className="mb-6 space-y-2.5">
        <nav className="flex flex-wrap gap-2" aria-label="Tipo de evento">
          {TYPES.map((type) => (
            <FilterLink key={type.id} active={category === type.id} href={agendaHref(type.id, child?.id)}>
              {type.label}
            </FilterLink>
          ))}
        </nav>
        {children.length > 1 && (
          <nav className="flex flex-wrap gap-2" aria-label="Filtrar agenda por hijo">
            <FilterLink active={!child} href={agendaHref(category)}>Todos los hijos</FilterLink>
            {children.map((candidate) => {
              const fullName = `${candidate.firstName} ${candidate.lastName}`;
              return (
                <FilterLink key={candidate.id} label={fullName} active={child?.id === candidate.id} href={agendaHref(category, candidate.id)}>
                  {duplicateNames.has(candidate.firstName) ? fullName : candidate.firstName}
                </FilterLink>
              );
            })}
          </nav>
        )}
      </div>

      {events.length === 0 ? (
        <EmptyState
          icon={<PortalIcon icon="calendar" />}
          title="Sin eventos por ahora"
          description="Aquí verás los partidos y entrenamientos que programe la escuela."
        />
      ) : (
        <div className="space-y-6">
          <section aria-labelledby="agenda-proximos" className="space-y-3">
            <h2 id="agenda-proximos" className="font-display text-2xl font-extrabold tracking-tight">Próximos eventos</h2>
            {upcoming.length ? feed(upcoming) : (
              <p className="rounded-2xl border border-outline-variant bg-surface p-4 text-sm text-ink-soft">No hay fechas próximas con este filtro.</p>
            )}
          </section>

          {postponed.length > 0 && (
            <section aria-labelledby="agenda-pospuestos" className="space-y-3">
              <h2 id="agenda-pospuestos" className="font-display text-2xl font-extrabold tracking-tight">Por reprogramar</h2>
              {feed(postponed)}
            </section>
          )}

          {visibleHistory.length > 0 && (
            <section id="historial-agenda" aria-labelledby="agenda-historial" className="scroll-mt-20 space-y-3">
              <h2 id="agenda-historial" className="font-display text-2xl font-extrabold tracking-tight">Historial y resultados</h2>
              {feed(visibleHistory)}
              {pages > 1 && (
                <nav aria-label="Páginas del historial" className="flex flex-wrap items-center gap-2 text-sm">
                  {currentPage > 1 && <FilterLink href={agendaHref(category, child?.id, currentPage - 1)}>Anterior</FilterLink>}
                  <span className="text-ink-soft">Página {currentPage} de {pages}</span>
                  {currentPage < pages && <FilterLink href={agendaHref(category, child?.id, currentPage + 1)}>Siguiente</FilterLink>}
                </nav>
              )}
            </section>
          )}

          {tables.map((competition) => <Standings key={competition.id} competition={competition} />)}
        </div>
      )}
    </div>
  );
}

function byDate(a: AgendaEvent, b: AgendaEvent) {
  return a.date.getTime() - b.date.getTime() || a.id.localeCompare(b.id);
}

function agendaHref(category: AgendaFilter, childId?: string, page?: number) {
  const query = new URLSearchParams();
  if (category !== "todos") query.set("tipo", category);
  if (childId) query.set("hijo", childId);
  if (page && page > 1) query.set("historial", String(page));
  return `/padres/agenda${query.size ? `?${query}` : ""}${page ? "#historial-agenda" : ""}`;
}

function FilterLink({ href, active, label, children }: { href: string; active?: boolean; label?: string; children: React.ReactNode }) {
  return (
    <Link href={href} aria-label={label} aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-11 items-center rounded-xl border px-3 py-1.5 text-sm font-semibold ${active ? "border-pitch/40 bg-primary-container text-on-primary-container" : "border-outline-variant bg-surface text-ink-soft hover:border-pitch/40"}`}>
      {children}
    </Link>
  );
}

function eventId(event: AgendaEvent) {
  return event.kind === "match" ? `partido-${event.id}` : `entrenamiento-${event.id}`;
}

function locationHref(event: AgendaEvent, city?: string | null) {
  const map = event.kind === "match" && event.mapUrl ? URL.parse(event.mapUrl) : null;
  if (map?.protocol === "https:" || map?.protocol === "http:") return map.href;
  if (!event.location) return undefined;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([event.location, city].filter(Boolean).join(", "))}`;
}

function EventCard({ event, kids, responses, userId, now }: {
  event: AgendaEvent;
  kids: AgendaChild[];
  responses: AgendaResponse[];
  userId: string;
  now: Date;
}) {
  const match = event.kind === "match" ? event : null;
  const postponed = match?.status === "postponed";
  const future = event.date >= now;
  const scheduled = future && (!match || match.status === "scheduled");
  const mapUrl = scheduled && locationHref(event, kids[0]?.tenant.city);
  const title = event.kind === "match"
    ? `${event.isHome ? "vs." : "Visita a"} ${event.opponentName}`
    : event.title;
  const matchStatus = match?.status === "played" ? "Jugado"
    : match?.status === "canceled" ? "Cancelado"
    : postponed ? "Pospuesto"
    : future ? "Partido" : "Sin resultado";
  const status = event.kind === "match" ? matchStatus
    : event.activity === "event" ? "Evento" : "Entrenamiento";
  const kidsById = new Map(kids.map((child) => [child.id, child]));
  const callups = match && scheduled
    ? responses.filter((response) => kidsById.has(response.studentId))
    : [];

  return (
    <li id={eventId(event)} className="scroll-mt-20 rounded-2xl border border-outline-variant bg-surface p-3.5 target:ring-2 target:ring-pitch sm:p-4">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
        {postponed ? (
          <span aria-hidden="true" className="grid size-12 place-items-center rounded-xl bg-tertiary-container text-on-tertiary-container">
            <PortalIcon icon="calendar" size={21} />
          </span>
        ) : (
          <time dateTime={event.date.toISOString()} className="grid w-13 justify-items-center rounded-xl bg-surface-container px-1 py-2 text-pitch">
            <span className="font-display text-xl font-extrabold leading-none">{calendarDay.format(event.date)}</span>
            <span className="mt-1 text-center text-[0.6875rem] leading-tight">{calendarLabel.format(event.date)}</span>
          </time>
        )}
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-xs font-semibold text-pitch">
              {kids.map((child) => child.firstName).join(" y ")}{kids.length > 0 && " · "}{event.team.name}
            </span>
            <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${postponed || match?.status === "canceled" ? "bg-tertiary-container text-on-tertiary-container" : "bg-surface-container text-ink-soft"}`}>
              {status}
            </span>
          </div>
          <h3 className="font-display text-lg font-extrabold leading-tight">{title}</h3>
          {postponed ? <p className="text-sm text-ink-soft">Sin nueva fecha</p> : (
            <p className="text-sm leading-relaxed text-ink-soft">
              {calendarTime.format(event.date)}{event.location && ` · ${event.location}`}
            </p>
          )}
          {match?.status === "played" && (
            <p className="font-display text-lg font-extrabold text-pitch">{scoreLabel(match.ourScore, match.opponentScore)}</p>
          )}
          {scheduled && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              {mapUrl && <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center font-semibold text-pitch hover:underline">Ver ubicación</a>}
              {match?.requiredUniform && <span className="text-ink-soft">Uniforme · {match.requiredUniform}</span>}
              {match?.scorekeeperUserId === userId && match.status === "scheduled" && (
                <Link href={`/estadistico/${encodeURIComponent(match.id)}`} className="inline-flex min-h-10 items-center font-semibold text-pitch hover:underline">
                  Capturar partido en vivo
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
      {callups.length > 0 && (
        <div className="mt-3 grid gap-2 border-t border-outline-variant pt-3">
          {callups.map((response) => (
            <RsvpButtons key={response.id} callupId={response.id} rsvp={response.rsvp} studentName={kidsById.get(response.studentId)?.firstName} />
          ))}
        </div>
      )}
    </li>
  );
}

function Standings({ competition }: { competition: AgendaCompetition }) {
  const rows = rankTournamentStandings(competition.standings);
  return (
    <section className="rounded-2xl border border-outline-variant bg-surface p-3.5 sm:p-4">
      <h2 className="font-display text-xl font-extrabold tracking-tight">{competition.name}</h2>
      <p className="mb-3 text-sm text-ink-soft">Posiciones · {TOURNAMENT_FORMAT_LABELS[competition.format] ?? competition.format}</p>
      <table className="w-full text-sm">
        <thead className="bg-surface-container text-xs font-medium text-ink-soft">
          <tr>
            <th scope="col" className="px-1.5 py-2 text-center"><abbr title="Posición" className="no-underline">Pos.</abbr></th>
            <th scope="col" className="px-1.5 py-2 text-left">Equipo</th>
            <th scope="col" className="px-1.5 py-2 text-center"><abbr title="Partidos jugados" className="no-underline">PJ</abbr></th>
            <th scope="col" className="px-1.5 py-2 text-center"><abbr title="Diferencia de goles" className="no-underline">DG</abbr></th>
            <th scope="col" className="px-1.5 py-2 text-center"><abbr title="Puntos" className="no-underline">Pts</abbr></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id} className={`border-t border-outline-variant ${row.isOurs ? "bg-primary-container/60" : ""}`}>
              <td className="px-1.5 py-2 text-center">{index + 1}</td>
              <th scope="row" className="min-w-0 px-1.5 py-2 text-left font-semibold">
                {row.teamName}
                <span className="block text-xs font-normal text-ink-soft">{row.won} G · {row.drawn} E · {row.lost} P</span>
              </th>
              <td className="px-1.5 py-2 text-center">{row.won + row.drawn + row.lost}</td>
              <td className="px-1.5 py-2 text-center">{row.gd}</td>
              <td className="px-1.5 py-2 text-center font-bold">{row.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
