import Link from "next/link";
import { and, count, desc, eq, gte, lt, lte } from "drizzle-orm";

import { PortalIcon, type NavIcon } from "@/components/portal/portal-icon";
import { db } from "@/db";
import { activityLog, attendance, charges, expenses, teams, trainingSessions } from "@/db/schema";
import { attendanceRate, countsAsPresent } from "@/lib/attendance";
import { formatMoney } from "@/lib/billing";
import { billingDate, isBillingPeriod } from "@/lib/billing-rules";
import { addDays } from "@/lib/calendar";
import { monthOf } from "@/lib/finance";
import { tenantDb } from "@/lib/tenant-db";
import { OverviewMonthPicker } from "./overview-month-picker";

const monthName = new Intl.DateTimeFormat("es-MX", { month: "long" });
const activityDate = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Mexico_City",
});
const teamOrder = new Intl.Collator("es-MX", { numeric: true });
const axisMoney = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  notation: "compact",
  maximumFractionDigits: 2,
});
const panel = "min-w-0 rounded-2xl border border-outline-variant bg-surface p-4 sm:p-5";
const panelHeading = "font-display text-xl leading-tight font-extrabold tracking-tight sm:text-2xl";
const panelLink = "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg text-sm font-semibold text-pitch hover:underline";
const maxTeams = 5;
const activityIcons = new Map<string, NavIcon>([
  ["Registrar pago de alumno", "payments"],
  ["Guardar resultado de partido", "matches"],
  ["Registrar asistencias", "attendance"],
]);

type Week = { days: string; income: number; expenses: number };

export async function MonthlyOverview({ schoolId, month }: { schoolId: string; month?: string | string[] }) {
  const period = isBillingPeriod(month) ? month : monthOf(new Date());
  const [year, monthNumber] = period.split("-").map(Number);
  const start = new Date(year, monthNumber - 1, 1);
  const end = new Date(year, monthNumber, 1);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  const tenant = tenantDb(schoolId);

  const [income, spending, recordedAttendance, recentActivity] = await Promise.all([
    tenant.charges.findMany({
      columns: { paidAt: true, amountCents: true },
      where: and(eq(charges.status, "paid"), gte(charges.paidAt, addDays(start, -1)), lt(charges.paidAt, addDays(end, 1))),
    }),
    tenant.expenses.findMany({
      columns: { spentOn: true, amountCents: true },
      where: and(gte(expenses.spentOn, `${period}-01`), lte(expenses.spentOn, `${period}-${lastDay}`)),
    }),
    db.select({ teamId: teams.id, name: teams.name, status: attendance.status, total: count() })
      .from(trainingSessions)
      .innerJoin(teams, tenant.teams.scope(eq(teams.id, trainingSessions.teamId)))
      .innerJoin(attendance, tenant.attendance.scope(eq(attendance.sessionId, trainingSessions.id)))
      .where(tenant.sessions.scope(and(gte(trainingSessions.startsAt, start), lt(trainingSessions.startsAt, end))))
      .groupBy(teams.id, teams.name, attendance.status),
    db.select({
      id: activityLog.id,
      action: activityLog.action,
      actor: activityLog.actorName,
      date: activityLog.createdAt,
    })
      .from(activityLog)
      .where(and(eq(activityLog.schoolId, schoolId), eq(activityLog.status, "completed")))
      .orderBy(desc(activityLog.createdAt), desc(activityLog.id))
      .limit(3),
  ]);

  const weeks: Week[] = ["1–7", "8–14", "15–21", `22–${lastDay}`].map((days) => ({ days, income: 0, expenses: 0 }));
  const weekIndex = (day: number) => Math.min(Math.floor((day - 1) / 7), 3);
  for (const payment of income) {
    // La consulta trae un día de margen; el mes se decide en hora de la escuela.
    if (!payment.paidAt || monthOf(payment.paidAt) !== period) continue;
    weeks[weekIndex(Number(billingDate(payment.paidAt).slice(8)))].income += payment.amountCents;
  }
  for (const expense of spending) {
    weeks[weekIndex(Number(expense.spentOn.slice(8)))].expenses += expense.amountCents;
  }
  const incomeCents = weeks.reduce((total, week) => total + week.income, 0);
  const expensesCents = weeks.reduce((total, week) => total + week.expenses, 0);
  const balance = incomeCents - expensesCents;

  const attendanceByTeam = new Map<string, { id: string; name: string; present: number; total: number }>();
  for (const row of recordedAttendance) {
    const team = attendanceByTeam.get(row.teamId) ?? { id: row.teamId, name: row.name, present: 0, total: 0 };
    team.total += row.total;
    if (countsAsPresent(row.status)) team.present += row.total;
    attendanceByTeam.set(row.teamId, team);
  }
  const teamRates = [...attendanceByTeam.values()].sort((a, b) => teamOrder.compare(a.name, b.name));

  return (
    <>
      <section aria-labelledby="monthly-heading" className="@container mt-6 sm:mt-7">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:mb-4">
          <h2 id="monthly-heading" className="font-display text-2xl leading-tight font-extrabold tracking-tight sm:text-4xl">
            Resumen de {monthName.format(start)}
          </h2>
          <OverviewMonthPicker month={period} />
        </header>

        <dl className="grid gap-2.5 @min-[38rem]:grid-cols-3 sm:gap-4">
          <MoneyCard label="Ingresos cobrados" amount={incomeCents} icon="payments" />
          <MoneyCard label="Egresos" amount={expensesCents} icon="payments" />
          <MoneyCard label="Balance" amount={balance} icon="finance" highlight />
        </dl>

        <div className="mt-4 grid gap-4 @min-[52rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] sm:mt-5">
          <section className={panel} aria-labelledby="weekly-flow">
            <header className="flex flex-wrap items-center justify-between gap-x-3">
              <h3 className={panelHeading} id="weekly-flow">Flujo semanal</h3>
              <Link className={panelLink} href={`/admin/finanzas?mes=${period}`}>
                Ver finanzas <span aria-hidden="true">→</span>
              </Link>
            </header>
            {income.length || spending.length ? <WeeklyFlow weeks={weeks} /> : (
              <p className="mt-3 rounded-xl bg-surface-container p-4 text-sm text-ink-soft">
                No hay ingresos cobrados ni egresos registrados en este mes.
              </p>
            )}
          </section>

          <section className={`${panel} flex flex-col`} aria-labelledby="team-attendance">
            <h3 className={panelHeading} id="team-attendance">Asistencia por equipo</h3>
            {teamRates.length > 0 ? (
              <>
                <ul className="mt-4 space-y-3.5">
                  {teamRates.slice(0, maxTeams).map(({ id, name, present, total }) => {
                    const rate = attendanceRate(present, total);
                    return (
                      <li key={id} className="grid grid-cols-[minmax(0,7rem)_minmax(3rem,1fr)_2.75rem] items-center gap-2.5 text-sm">
                        <span className="font-semibold wrap-anywhere">{name}</span>
                        <span aria-hidden="true" className="h-2.5 overflow-hidden rounded bg-primary-container">
                          <span className="block h-full rounded bg-pitch" style={{ width: `${rate}%` }} />
                        </span>
                        <span className="text-right font-semibold tabular-nums">{rate}%</span>
                      </li>
                    );
                  })}
                </ul>
                {teamRates.length > maxTeams && (
                  <p className="mt-3 text-xs text-ink-soft">{maxTeams} de {teamRates.length} equipos con registros</p>
                )}
              </>
            ) : (
              <p className="mt-3 rounded-xl bg-surface-container p-4 text-sm text-ink-soft">
                Todavía no se ha pasado lista en este mes.
              </p>
            )}
            <div className="mt-auto flex justify-end pt-3">
              <Link className={panelLink} href="/admin/asistencias#historial-asistencia">
                Ver asistencias <span aria-hidden="true">→</span>
              </Link>
            </div>
          </section>
        </div>
      </section>

      <section aria-labelledby="recent-activity" className={`${panel} mt-4 sm:mt-5`}>
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="recent-activity" className={panelHeading}>Actividad reciente</h2>
          <Link className={`${panelLink} border border-outline-variant px-2.5 hover:border-pitch`} href="/admin/escuela/historial">
            Ver historial <span aria-hidden="true">→</span>
          </Link>
        </header>
        {recentActivity.length > 0 ? (
          <ul className="mt-2 divide-y divide-outline-variant">
            {recentActivity.map(({ id, action, actor, date }) => (
              <li key={id} className="flex items-center gap-3 py-3 last:pb-0">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-container text-pitch">
                  <PortalIcon icon={activityIcons.get(action) ?? "calendar"} size={19} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-x-3 gap-y-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between">
                  <p className="min-w-0 wrap-anywhere text-sm font-semibold">
                    {action}{actor && <span className="font-normal text-ink-soft"> · {actor}</span>}
                  </p>
                  <time dateTime={date.toISOString()} className="text-xs text-ink-soft sm:text-sm">{activityDate.format(date)}</time>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-ink-soft">Todavía no hay actividad registrada.</p>}
      </section>
    </>
  );
}

function MoneyCard({ label, amount, icon, highlight }: {
  label: string;
  amount: number;
  icon: NavIcon;
  highlight?: boolean;
}) {
  return (
    <div className={`grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-center gap-x-2 rounded-2xl border border-outline-variant px-3 py-3 @min-[38rem]:grid-cols-[auto_minmax(0,1fr)] @min-[38rem]:gap-x-3 @min-[38rem]:px-4 @min-[38rem]:py-4 ${highlight ? "bg-primary-container/40" : "bg-surface"}`}>
      <dt className="flex min-w-0 items-center gap-2 text-xs font-semibold @min-[38rem]:contents">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-container text-pitch @min-[38rem]:row-span-2 @min-[38rem]:size-10">
          <PortalIcon icon={icon} size={21} />
        </span>
        <span className="text-ink-soft sm:text-sm">{label}</span>
      </dt>
      <dd className={`text-right font-display text-lg leading-tight font-extrabold tracking-tight wrap-anywhere tabular-nums @min-[38rem]:col-start-2 @min-[38rem]:text-left @min-[38rem]:text-2xl @min-[56rem]:text-3xl ${amount < 0 ? "text-red-800" : ""}`}>
        {formatMoney(amount)}
      </dd>
    </div>
  );
}

function WeeklyFlow({ weeks }: { weeks: Week[] }) {
  const maxValue = Math.max(3, ...weeks.flatMap(({ income, expenses }) => [income, expenses]));
  const targetStep = maxValue / 3;
  const magnitude = 10 ** Math.floor(Math.log10(targetStep));
  const step = ([1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= targetStep) ?? 10) * magnitude;
  const ceiling = step * 3;

  return (
    <>
      <div aria-hidden="true" className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5">
        <div className="-my-2 flex flex-col justify-between text-right text-[.6875rem] leading-4 text-ink-soft tabular-nums sm:text-xs">
          {[ceiling, step * 2, step, 0].map((value) => <span key={value}>{axisMoney.format(value / 100)}</span>)}
        </div>
        <div className="relative h-36 border-b border-outline sm:h-44">
          <div className="absolute inset-0 flex flex-col justify-between">
            <span className="border-t border-outline-variant" />
            <span className="border-t border-outline-variant" />
            <span className="border-t border-outline-variant" />
            <span />
          </div>
          <div className="relative grid h-full grid-cols-4 gap-1.5 px-1.5 sm:gap-3">
            {weeks.map((week) => (
              <div key={week.days} className="flex min-w-0 items-end justify-center gap-0.5 sm:gap-1">
                <div className="w-full max-w-10 rounded-t bg-pitch" style={{ height: `${week.income / ceiling * 100}%` }} />
                <div className="w-full max-w-10 rounded-t bg-[#a7c9a0]" style={{ height: `${week.expenses / ceiling * 100}%` }} />
              </div>
            ))}
          </div>
        </div>
        <div className="col-start-2 mt-1.5 grid grid-cols-4 gap-1.5 px-1.5 text-center text-xs text-ink-soft tabular-nums sm:gap-3">
          {weeks.map(({ days }) => <span key={days}>{days}</span>)}
        </div>
        <div className="col-span-2 mt-3 flex justify-center gap-4 text-xs font-medium text-ink-soft sm:text-sm">
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-pitch" />Ingresos</span>
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-[#a7c9a0]" />Egresos</span>
        </div>
      </div>
      <details className="mt-3 border-t border-outline-variant pt-2">
        <summary className="cursor-pointer rounded-sm py-2 text-xs font-semibold text-pitch sm:text-sm">Ver importes por semana</summary>
        <table className="mt-2 w-full table-fixed text-left text-xs tabular-nums sm:text-sm">
          <thead className="text-ink-soft">
            <tr>
              <th scope="col" className="py-1 font-semibold">Días del mes</th>
              <th scope="col" className="py-1 text-right font-semibold">Ingresos</th>
              <th scope="col" className="py-1 text-right font-semibold">Egresos</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {weeks.map(({ days, income, expenses }) => (
              <tr key={days}>
                <th scope="row" className="py-1 font-medium">{days}</th>
                <td className="py-1 text-right wrap-anywhere">{formatMoney(income)}</td>
                <td className="py-1 text-right wrap-anywhere">{formatMoney(expenses)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
