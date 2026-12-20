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
  const now = new Date();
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
    <div className="mx-auto w-full max-w-[76rem]">
      <PageHeader
        title={<span className="sm:text-5xl">Entrenamientos</span>}
        action={
          <a href={scheduleHash} className={`${primaryAction} sm:px-5`}>
            <AddButtonLabel>Programar entrenamiento</AddButtonLabel>
          </a>
        }
      />

      {teams.length ? (
        <>
          <div className="mb-7 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
            <nav aria-label="Filtrar por equipo" className="flex min-w-0 flex-wrap gap-2.5">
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
                    className={`inline-flex min-h-11 max-w-full items-center rounded-xl border px-4 py-2 text-sm font-semibold transition-colors sm:text-base ${focusRing} ${active ? "border-pitch bg-pitch text-white" : "border-outline-variant bg-surface-container/50 text-pitch hover:bg-primary-container"}`}
                  >
                    {label}
                  </Link>
                );
              })}
            </nav>
            <div className={`${selectedKind ? "w-72" : "w-48"} max-w-full [&>div]:mb-0 [&_[role=group]]:basis-40`}>
              <FilterBar selects={[kindFilter]} />
            </div>
          </div>

          <div className="@container">
            <ul aria-label="Próximas sesiones por equipo" className="grid gap-4 @min-[40rem]:grid-cols-2 @min-[62rem]:grid-cols-3">
              {visibleTeams.map((team) => (
                <li key={team.id} className="min-w-0">
                  <TeamCard name={team.name} sessions={upcomingByTeam.get(team.id) ?? []} />
                </li>
              ))}
            </ul>
          </div>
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
  const shirtNumber = /^sub[ -]?(\d{1,2})$/i.exec(name)?.[1];

  return (
    <article className="flex h-full flex-col rounded-2xl border border-outline-variant bg-surface p-4 sm:p-5">
      <div className="flex min-w-0 items-center gap-4 border-b border-outline-variant pb-4">
        <svg width="52" height="52" viewBox="0 0 48 48" fill="none" className="shrink-0 text-pitch" aria-hidden="true">
          <path d="M18 5l-8 2-8 11 7 6 5-5v22h20V19l5 5 7-6-8-11-8-2a6.5 6.5 0 0 1-12 0Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
          {shirtNumber && <text x="24" y="28" textAnchor="middle" fill="currentColor" fontSize="12" fontWeight="700">{shirtNumber}</text>}
        </svg>
        <h2 className="min-w-0 wrap-anywhere font-display text-2xl leading-tight font-extrabold sm:text-3xl">{name}</h2>
      </div>

      <div className="flex flex-1 flex-col pt-4">
        <h3 className="font-display text-lg leading-tight font-bold sm:text-xl">Próxima sesión</h3>
        {next ? (
          <>
            {(next.kind === "event" || next.title !== SESSION_KIND_LABELS[next.kind]) && (
              <p className="mt-2 text-sm font-medium text-ink-soft">{next.title}</p>
            )}
            <SessionMetadata session={next} />
            <div className="pt-5">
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
        <details className="mt-4 border-t border-outline-variant pt-3">
          <summary className={`cursor-pointer rounded-sm text-sm font-semibold text-pitch ${focusRing}`}>
            Más sesiones ({later.length})
          </summary>
          <ul className="mt-2 divide-y divide-outline-variant">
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

function SessionMetadata({ session }: { session: Session }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-sm text-ink-soft">
      <time dateTime={session.startsAt.toISOString()} className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <span className="inline-flex items-center gap-1">
          <PortalIcon icon="calendar" size={17} />
          <span className="inline-block first-letter:uppercase">{sessionDate.format(session.startsAt)}</span>
        </span>
        <span className="inline-flex items-center gap-1 tabular-nums">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {sessionTime.format(session.startsAt)}
        </span>
      </time>
      {session.location && (
        <span className="inline-flex min-w-0 items-start gap-1 wrap-anywhere">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="shrink-0" aria-hidden="true">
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
    <section aria-labelledby="historial-asistencia" className="mt-8 min-w-0 rounded-2xl border border-outline-variant bg-surface p-3 sm:mt-10 sm:p-5">
      <h2 id="historial-asistencia" className="font-display text-2xl font-extrabold sm:text-3xl">Historial de asistencia</h2>
      {sessions.length ? (
        <table aria-labelledby="historial-asistencia" className="mt-4 w-full table-fixed border-separate border-spacing-0 text-left text-sm sm:text-base">
          <thead className="bg-surface-container text-ink">
            <tr>
              <th scope="col" className="w-[38%] rounded-l-xl px-2 py-3 sm:px-4">Equipo</th>
              <th scope="col" className="w-[36%] px-2 py-3 sm:px-4">Fecha</th>
              <th scope="col" className="rounded-r-xl px-2 py-3 sm:px-4">Presentes</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => {
              const present = session.attendance.filter(({ status }) => countsAsPresent(status)).length;
              const year = session.startsAt.getFullYear();

              return (
                <tr key={session.id} className="transition-colors hover:bg-chalk">
                  <th scope="row" className="border-b border-outline-variant px-2 py-3 align-top sm:px-4">
                    <Link href={`${pagePath}/${session.id}`} prefetch={false} className={`rounded-sm font-bold break-words hover:text-pitch hover:underline ${focusRing}`} aria-label={`Ver ${session.title} de ${session.team.name}, ${formatKickoff(session.startsAt)}`}>
                      {session.team.name}
                    </Link>
                    <span className="block text-xs font-normal text-ink-soft">{session.title}</span>
                  </th>
                  <td className="border-b border-outline-variant px-2 py-3 align-top sm:px-4">
                    <time dateTime={session.startsAt.toISOString()}>
                      <span className="block first-letter:uppercase">{sessionDate.format(session.startsAt)}{year !== currentYear && ` ${year}`}</span>
                      <span className="block text-xs text-ink-soft">{sessionTime.format(session.startsAt)}</span>
                    </time>
                  </td>
                  <td className="border-b border-outline-variant px-2 py-3 align-top tabular-nums sm:px-4">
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
