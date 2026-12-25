import Link from "next/link";
import { asc, desc } from "drizzle-orm";

import { FilterBar } from "@/components/filter-bar";
import { PortalIcon } from "@/components/portal/portal-icon";
import { AddButtonLabel, PageHeader, SecondaryLink } from "@/components/ui";
import { teams as teamsTable, trainingSessions as sessionsTable } from "@/db/schema";
import { type AttendanceStatus, countsAsPresent, SESSION_KIND_LABELS } from "@/lib/attendance";
import { formatKickoff } from "@/lib/competition";
import { ADMIN_ROLES, requireInstitutionRole } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import { schoolNow } from "@/lib/calendar";
import { CreateSessionForm } from "./forms";
import { SchedulePanel } from "./schedule-panel";

const pagePath = "/admin/asistencias";
const scheduleHash = "#programar-entrenamiento";
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch";
const primaryAction = `inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-pitch px-4 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-pitch-deep sm:text-base ${focusRing}`;
const sessionDate = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short" });
const sessionTime = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const kindFilter = {
  key: "tipo",
  label: "Filtrar por tipo",
  allLabel: "Todos los tipos",
  icon: "calendar" as const,
  options: Object.entries(SESSION_KIND_LABELS).map(([value, label]) => ({ value, label })),
};

type Session = typeof sessionsTable.$inferSelect;
type HistorySession = Session & {
  team: { name: string };
  attendance: { status: AttendanceStatus }[];
};

export default async function AsistenciasPage({
  searchParams,
}: {
  searchParams: Promise<{ equipo?: string | string[]; tipo?: string | string[] }>;
}) {
  const [{ membership }, { equipo, tipo }] = await Promise.all([
    requireInstitutionRole(ADMIN_ROLES),
    searchParams,
  ]);
  const tdb = tenantDb(membership.schoolId);
  const [allSessions, teams] = await Promise.all([
    tdb.sessions.findMany({
      with: { team: true, attendance: { columns: { status: true } } },
      orderBy: [desc(sessionsTable.startsAt), asc(sessionsTable.id)],
    }),
    tdb.teams.findMany({ orderBy: [asc(teamsTable.name)] }),
  ]);

  const selectedTeam = teams.find((team) => team.id === equipo);
  const selectedKind = tipo === "training" || tipo === "event" ? tipo : undefined;
  const visibleTeams = selectedTeam ? [selectedTeam] : teams;
  const now = schoolNow();
  const upcomingByTeam = new Map<string, Session[]>();
  const past: HistorySession[] = [];
  for (const session of allSessions) {
    if (selectedTeam && session.teamId !== selectedTeam.id) continue;
    if (selectedKind && session.kind !== selectedKind) continue;

    if (session.startsAt < now) {
      past.push(session);
    } else {
      const list = upcomingByTeam.get(session.teamId);
      if (list) list.push(session);
      else upcomingByTeam.set(session.teamId, [session]);
    }
  }
  // La consulta ordena de más reciente a más antigua para el historial.
  for (const list of upcomingByTeam.values()) list.reverse();

  const teamOptions = teams.map((team) => ({ value: team.id, label: team.name }));

  return (
    <div className="@container mx-auto w-full max-w-[80rem]">
      <PageHeader
        title={<span className="sm:text-[clamp(2rem,3.45vw,3.5rem)]">Entrenamientos</span>}
        action={
          <a href={scheduleHash} className={`${primaryAction} w-full sm:w-auto sm:px-5`}>
            <AddButtonLabel>Programar entrenamiento</AddButtonLabel>
          </a>
        }
      />

      {teams.length ? (
        <>
          <div className="mb-5 grid items-start gap-3 sm:mb-7 @min-[44rem]:grid-cols-[minmax(0,1fr)_minmax(14rem,18rem)]">
            <nav aria-label="Filtrar por equipo" className="flex min-w-0 flex-wrap gap-2 sm:gap-2.5">
              {[{ value: "", label: "Todos los equipos" }, ...teamOptions].map(({ value, label }) => {
                const active = value === (selectedTeam?.id ?? "");
                const params = new URLSearchParams();
                if (value) params.set("equipo", value);
                if (selectedKind) params.set("tipo", selectedKind);

                return (
                  <Link
                    key={value}
                    href={params.size ? `${pagePath}?${params}` : pagePath}
                    scroll={false}
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-[3.125rem] max-w-full items-center rounded-xl border px-3.5 py-2 text-sm font-semibold wrap-anywhere transition-colors sm:px-4 sm:text-base @max-[25rem]:grow @max-[25rem]:justify-center @max-[25rem]:text-center @max-[25rem]:first:basis-full ${focusRing} ${active ? "border-pitch bg-pitch text-white" : "border-outline-variant bg-surface text-ink hover:border-pitch hover:bg-primary-container"}`}
                  >
                    {label}
                  </Link>
                );
              })}
            </nav>
            <div className="w-full min-w-0 [&>div]:mb-0 [&_[role=group]]:basis-40">
              <FilterBar selects={[kindFilter]} />
            </div>
          </div>

          <ul aria-label="Próximas sesiones por equipo" className="grid gap-4 @min-[36rem]:grid-cols-2 @min-[54rem]:grid-cols-3">
            {visibleTeams.map((team) => (
              <li key={team.id} className="min-w-0">
                <TeamCard name={team.name} sessions={upcomingByTeam.get(team.id) ?? []} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="rounded-2xl border border-outline-variant bg-surface p-5 sm:p-6">
          <h2 className="font-display text-xl font-bold">Crea tu primer equipo</h2>
          <p className="mt-2 text-sm text-ink-soft">Agrega un equipo para programar su primer entrenamiento.</p>
          <div className="mt-4"><SecondaryLink href="/admin/equipos">Ir a Equipos</SecondaryLink></div>
        </div>
      )}

      <AttendanceHistory sessions={past} currentYear={now.getFullYear()} />

      <SchedulePanel>
        {teamOptions.length ? (
          <div className="max-w-lg">
            <CreateSessionForm teams={teamOptions} />
          </div>
        ) : (
          <SecondaryLink href="/admin/equipos">Ir a Equipos</SecondaryLink>
        )}
      </SchedulePanel>
    </div>
  );
}

function TeamCard({ name, sessions }: { name: string; sessions: Session[] }) {
  const [next, ...later] = sessions;

  return (
    <article className="flex h-full flex-col rounded-2xl border border-outline-variant bg-surface p-4 sm:p-5">
      <div className="flex min-w-0 items-center gap-3 border-b border-outline-variant pb-3 sm:gap-4 sm:pb-4">
        <TeamShirt name={name} className="size-12 sm:size-15" />
        <h2 className="min-w-0 font-display text-2xl leading-tight font-extrabold wrap-anywhere sm:text-3xl">{name}</h2>
      </div>

      <div className="flex flex-1 flex-col pt-4">
        <h3 className="font-display text-lg leading-tight font-bold sm:text-xl">Próxima sesión</h3>
        {next ? (
          <>
            {(next.kind === "event" || next.title !== SESSION_KIND_LABELS[next.kind]) && (
              <p className="mt-2 text-sm font-medium text-ink-soft">{next.title}</p>
            )}
            <SessionMetadata session={next} />
            <div className="pt-4 sm:pt-5">
              <Link href={`${pagePath}/${next.id}`} className={`${primaryAction} w-full`} aria-label={`Pasar lista de ${name}`}>
                Pasar lista
              </Link>
            </div>
          </>
        ) : (
          <p className="mt-3 text-sm text-ink-soft">No hay sesiones programadas.</p>
        )}
      </div>

      {later.length > 0 && (
        <details className="group mt-3 border-t border-outline-variant pt-1">
          <summary className={`flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-sm text-sm font-semibold text-pitch hover:underline [&::-webkit-details-marker]:hidden ${focusRing}`}>
            <span>Más sesiones ({later.length})</span>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 group-open:rotate-180">
              <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <ul className="divide-y divide-outline-variant">
            {later.map((session) => (
              <li key={session.id}>
                <Link href={`${pagePath}/${session.id}`} className={`block rounded-sm py-2.5 text-sm hover:text-pitch ${focusRing}`}>
                  <span className="font-semibold">{session.title}</span>
                  <span className="block text-xs text-ink-soft">{formatKickoff(session.startsAt)}{session.location && ` · ${session.location}`}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

function TeamShirt({ name, className }: { name: string; className: string }) {
  const number = /^sub[ -]?(\d{1,2})$/i.exec(name)?.[1];

  return (
    <svg viewBox="0 0 48 48" fill="none" className={`shrink-0 text-pitch ${className}`} aria-hidden="true">
      <path d="M18 5l-8 2-8 11 7 6 5-5v22h20V19l5 5 7-6-8-11-8-2a6.5 6.5 0 0 1-12 0Z" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
      {number && <text x="24" y="28" textAnchor="middle" fill="currentColor" fontSize="12" fontWeight="800">{number}</text>}
    </svg>
  );
}

function SessionMetadata({ session }: { session: Session }) {
  return (
    <div className="mt-3 grid gap-2 text-sm text-ink-soft sm:text-base">
      <time dateTime={session.startsAt.toISOString()} className="flex min-w-0 items-start gap-2 tabular-nums">
        <span className="mt-0.5 shrink-0 text-pitch"><PortalIcon icon="calendar" size={19} /></span>
        <span className="first-letter:uppercase">
          {sessionDate.format(session.startsAt)}{" · "}{sessionTime.format(session.startsAt)}
        </span>
      </time>
      {session.location && (
        <span className="flex min-w-0 items-start gap-2 wrap-anywhere">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="mt-0.5 shrink-0 text-pitch" aria-hidden="true">
            <path d="M19 10c0 4.5-7 10-7 10s-7-5.5-7-10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.5" />
          </svg>
          {session.location}
        </span>
      )}
    </div>
  );
}

function AttendanceHistory({ sessions, currentYear }: { sessions: HistorySession[]; currentYear: number }) {
  return (
    <section aria-labelledby="historial-asistencia" className="mt-6 min-w-0 rounded-2xl border border-outline-variant bg-surface p-3 sm:mt-8 sm:p-5">
      <h2 id="historial-asistencia" className="font-display text-2xl font-extrabold sm:text-3xl">Historial de asistencia</h2>
      {sessions.length ? (
        <table aria-labelledby="historial-asistencia" className="mt-4 w-full table-fixed border-separate border-spacing-0 text-left text-sm sm:text-base">
          <thead className="bg-chalk-deep text-ink">
            <tr>
              <th scope="col" className="w-[40%] rounded-s-xl px-2 py-3 sm:w-[36%] sm:px-4">Equipo</th>
              <th scope="col" className="w-[32%] px-2 py-3 sm:w-[34%] sm:px-4">Fecha</th>
              <th scope="col" className="rounded-e-xl px-2 py-3 sm:px-4">Presentes</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => {
              const present = session.attendance.filter(({ status }) => countsAsPresent(status)).length;
              const year = session.startsAt.getFullYear();

              return (
                <tr key={session.id} className="transition-colors hover:bg-chalk [&:not(:last-child)>*]:border-b [&>*]:border-outline-variant">
                  <th scope="row" className="px-2 py-3 align-middle sm:px-4">
                    <Link href={`${pagePath}/${session.id}`} prefetch={false} className={`flex items-center gap-2.5 rounded-sm font-bold wrap-anywhere hover:text-pitch hover:underline ${focusRing}`} aria-label={`Ver ${session.title} de ${session.team.name}, ${formatKickoff(session.startsAt)}`}>
                      <TeamShirt name={session.team.name} className="hidden size-8 sm:block" />
                      <span className="min-w-0">
                        {session.team.name}
                        <span className="block text-xs font-normal text-ink-soft">{session.title}</span>
                      </span>
                    </Link>
                  </th>
                  <td className="px-2 py-3 align-middle sm:px-4">
                    <time dateTime={session.startsAt.toISOString()}>
                      <span className="block first-letter:uppercase">{sessionDate.format(session.startsAt)}{year !== currentYear && ` ${year}`}</span>
                      <span className="block text-xs text-ink-soft">{sessionTime.format(session.startsAt)}</span>
                    </time>
                  </td>
                  <td className="px-2 py-3 align-middle tabular-nums sm:px-4">
                    {session.attendance.length ? `${present} de ${session.attendance.length}` : <span className="text-xs text-ink-soft sm:text-sm">Sin pase de lista</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="mt-4 rounded-xl border border-dashed border-outline-variant px-4 py-5 text-sm text-ink-soft">Aún no hay sesiones anteriores para mostrar.</p>
      )}
    </section>
  );
}
