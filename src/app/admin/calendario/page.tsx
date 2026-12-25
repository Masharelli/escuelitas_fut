import Link from "next/link";
import { and, gte, lt } from "drizzle-orm";

import { requireInstitutionRole, ADMIN_ROLES } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import {
  trainingSessions as sessionsTable,
  matches as matchesTable,
} from "@/db/schema";
import {
  startOfMonth,
  addMonths,
  startOfWeek,
  monthLabel,
  toDayKey,
  schoolNow,
} from "@/lib/calendar";
import { AddButtonLabel, PageHeader } from "@/components/ui";
import { MonthCalendar, type CalEvent, type DayCell } from "./month-calendar";

export default async function CalendarioPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string }>;
}) {
  const [{ membership }, { m }] = await Promise.all([requireInstitutionRole(ADMIN_ROLES), searchParams]);
  const tdb = tenantDb(membership.schoolId);

  const today = schoolNow();
  const currentMonth = startOfMonth(today);
  const requestedOffset = Number.parseInt(m ?? "0", 10) || 0;
  const requestedMonth = addMonths(currentMonth, requestedOffset);
  const validMonth = Number.isFinite(requestedMonth.getTime());
  const offset = validMonth ? requestedOffset : 0;
  const base = validMonth ? requestedMonth : currentMonth;
  const gridStart = startOfWeek(base);
  const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const daysBeforeMonth = (base.getDay() + 6) % 7;
  const dayCount = Math.ceil((daysBeforeMonth + lastDay) / 7) * 7;
  const gridDay = (index: number) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index);
  const gridEnd = gridDay(dayCount);

  const [sessions, matches] = await Promise.all([
    tdb.sessions.findMany({
      where: and(
        gte(sessionsTable.startsAt, gridStart),
        lt(sessionsTable.startsAt, gridEnd)
      ),
      with: { team: true },
    }),
    tdb.matches.findMany({
      where: and(
        gte(matchesTable.kickoffAt, gridStart),
        lt(matchesTable.kickoffAt, gridEnd)
      ),
      with: { team: true },
    }),
  ]);

  const events: CalEvent[] = [
    ...sessions.map((s) => ({
      id: s.id,
      dayKey: toDayKey(s.startsAt),
      startsAt: s.startsAt.getTime(),
      time: clockLabel.format(s.startsAt),
      type: s.kind,
      title: s.title,
      teamName: s.team.name,
      location: s.location,
      href: `/admin/asistencias/${s.id}`,
    })),
    ...matches.map((mt) => ({
      id: mt.id,
      dayKey: toDayKey(mt.kickoffAt),
      startsAt: mt.kickoffAt.getTime(),
      time: clockLabel.format(mt.kickoffAt),
      type: "match" as const,
      title: `${mt.team.name} ${mt.isHome ? "vs" : "@"} ${mt.opponentName}`,
      location: mt.location,
      href: `/admin/partidos/${mt.id}`,
    })),
  ];

  const todayKey = toDayKey(today);
  const days: DayCell[] = Array.from({ length: dayCount }, (_, i) => {
    const d = gridDay(i);
    const key = toDayKey(d);
    return {
      key,
      num: d.getDate(),
      inMonth: d.getMonth() === base.getMonth(),
      isToday: key === todayKey,
    };
  });

  // Día seleccionado por defecto: hoy si el mes mostrado es el actual; si no, el día 1.
  const defaultSelected =
    base.getMonth() === today.getMonth() &&
    base.getFullYear() === today.getFullYear()
      ? todayKey
      : toDayKey(base);

  return (
    <div className="mx-auto w-full max-w-[76rem]">
      <PageHeader
        title={<span className="sm:text-5xl">Calendario</span>}
        subtitle="Entrenamientos, partidos y eventos. Selecciona un día para ver su agenda."
        action={
          <Link
            href="/admin/asistencias#programar-entrenamiento"
            className="inline-flex min-h-12 items-center gap-2.5 rounded-xl bg-pitch px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-pitch-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch sm:min-h-13 sm:px-5 sm:text-base"
          >
            <AddButtonLabel>Programar entrenamiento</AddButtonLabel>
          </Link>
        }
      />

      <MonthCalendar
        key={toDayKey(base)}
        days={days}
        events={events}
        defaultSelected={defaultSelected}
        title={monthLabel(base)}
        offset={offset}
      />
    </div>
  );
}

const clockLabel = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
