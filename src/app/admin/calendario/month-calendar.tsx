"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { WEEKDAY_HEADERS } from "@/lib/calendar";

export type CalEvent = {
  id: string;
  dayKey: string;
  startsAt: number;
  time: string;
  type: "training" | "event" | "match";
  title: string;
  teamName?: string;
  location: string | null;
  href: string;
};

export type DayCell = {
  key: string;
  num: number;
  inMonth: boolean;
  isToday: boolean;
};

const eventTypes = {
  training: { label: "Entrenamiento", color: "bg-pitch" },
  match: { label: "Partido", color: "bg-sky-600" },
  event: { label: "Evento", color: "bg-amber-500" },
};

const sevenColumns = {
  display: "grid",
  gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
};

const monthControl = "inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-outline-variant bg-surface-container px-2.5 text-sm font-semibold text-pitch transition-colors hover:bg-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch @min-[51rem]:px-4 @min-[51rem]:text-base";

const dayLabel = new Intl.DateTimeFormat("es-MX", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

export function MonthCalendar({ days, events, defaultSelected, title, offset }: {
  days: DayCell[];
  events: CalEvent[];
  defaultSelected: string;
  title: string;
  offset: number;
}) {
  const [selected, setSelected] = useState(defaultSelected);
  const byDay = useMemo(() => {
    const groups = new Map<string, CalEvent[]>();
    for (const event of events) {
      const list = groups.get(event.dayKey);
      if (list) list.push(event);
      else groups.set(event.dayKey, [event]);
    }
    for (const list of groups.values()) list.sort((a, b) => a.startsAt - b.startsAt);
    return groups;
  }, [events]);

  const selectedEvents = byDay.get(selected) ?? [];

  return (
    <div className="@container">
      <div className="grid gap-4 @min-[51rem]:grid-cols-[minmax(0,1.56fr)_minmax(16rem,1fr)]">
        <section aria-labelledby="calendario-mes" className="min-w-0 rounded-2xl border border-outline-variant bg-surface p-3 sm:p-4 @min-[51rem]:p-5">
          <div className="mb-4 grid grid-cols-[2.5rem_minmax(0,1fr)_auto_2.5rem] items-center gap-1.5 sm:gap-2 @min-[51rem]:mb-6 @min-[51rem]:grid-cols-[3rem_minmax(0,1fr)_auto_3rem] @min-[51rem]:gap-4">
            <Link href={monthHref(offset - 1)} scroll={false} aria-label="Mes anterior" className={monthControl}>
              <span aria-hidden="true">←</span>
            </Link>
            <h2 id="calendario-mes" className="text-balance text-center font-display text-base font-extrabold leading-tight sm:text-xl @min-[51rem]:text-2xl">
              {title}
            </h2>
            {offset === 0 ? (
              <button type="button" data-plain className={monthControl} onClick={() => setSelected(defaultSelected)}>Hoy</button>
            ) : (
              <Link href="/admin/calendario" scroll={false} className={monthControl}>Hoy</Link>
            )}
            <Link href={monthHref(offset + 1)} scroll={false} aria-label="Mes siguiente" className={monthControl}>
              <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="mb-2 gap-1 text-center text-xs font-medium text-ink-soft sm:text-sm @min-[51rem]:mb-3 @min-[51rem]:text-base" style={sevenColumns} aria-hidden="true">
            {WEEKDAY_HEADERS.map((weekday) => (
              <span key={weekday} className="first-letter:uppercase">{weekday}</span>
            ))}
          </div>

          <div role="group" aria-label="Días del mes" className="gap-1 sm:gap-1.5" style={sevenColumns}>
            {days.map((day) => {
              const dayEvents = byDay.get(day.key) ?? [];
              const active = selected === day.key;
              const countLabel = dayEvents.length === 1 ? "1 actividad" : `${dayEvents.length} actividades`;
              const dayStyle = active
                ? "border-pitch! bg-primary-container text-ink shadow-none!"
                : `border-outline-variant hover:border-pitch hover:bg-chalk-deep ${day.inMonth ? "bg-surface-container/65 text-ink" : "bg-surface-container/30 text-ink-soft/65"}`;

              return (
                <button
                  key={day.key}
                  type="button"
                  data-plain
                  onClick={() => setSelected(day.key)}
                  aria-label={`${formatDay(day.key)}, ${countLabel}`}
                  aria-pressed={active}
                  aria-current={day.isToday ? "date" : undefined}
                  className={`flex min-h-12 min-w-0 cursor-pointer flex-col items-center justify-start gap-0.5 rounded-xl border p-0.5 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pitch sm:min-h-16 sm:gap-1 sm:p-1.5 @min-[51rem]:min-h-28 @min-[51rem]:items-start @min-[51rem]:p-2 ${dayStyle}`}
                >
                  <span className={`inline-flex min-h-6 min-w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums sm:min-h-7 sm:min-w-7 sm:text-sm @min-[51rem]:min-w-8 @min-[51rem]:text-base ${active ? "bg-pitch text-white" : day.isToday ? "ring-1 ring-inset ring-pitch" : ""}`}>
                    {day.num}
                  </span>
                  {dayEvents.length ? (
                    <span className="flex flex-wrap items-center justify-center gap-0.5 sm:gap-1 @min-[51rem]:justify-start @min-[51rem]:px-1" aria-hidden="true">
                      {dayEvents.slice(0, 3).map((event) => (
                        <span key={`${event.type}-${event.id}`} className={`size-1 shrink-0 rounded-full sm:size-1.5 @min-[51rem]:size-2 ${eventTypes[event.type].color}`} />
                      ))}
                      {dayEvents.length > 3 ? <span className="text-[10px] leading-none text-ink-soft">+{dayEvents.length - 3}</span> : null}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <ul aria-label="Tipos de actividad" className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-soft sm:text-sm @min-[51rem]:mt-6 @min-[51rem]:gap-x-6 @min-[51rem]:text-base">
            {Object.values(eventTypes).map(({ label, color }) => (
              <li key={label} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={`size-2 shrink-0 rounded-full @min-[51rem]:size-2.5 ${color}`} />
                {label}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="calendario-agenda" className="min-w-0 rounded-2xl border border-outline-variant bg-surface px-4 py-4 sm:p-5">
          <h2 id="calendario-agenda" aria-live="polite" className="font-display text-xl font-extrabold leading-tight @min-[51rem]:text-2xl">
            <time dateTime={selected}>{formatDay(selected)}</time>
          </h2>
          {selectedEvents.length ? (
            <ul className="mt-3 divide-y divide-outline-variant @min-[51rem]:mt-5">
              {selectedEvents.map((event) => <AgendaRow key={`${event.type}-${event.id}`} event={event} />)}
            </ul>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-outline-variant px-4 py-5 text-sm text-ink-soft">
              Sin actividades este día.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function AgendaRow({ event }: { event: CalEvent }) {
  const { label, color } = eventTypes[event.type];
  return (
    <li>
      <Link
        href={event.href}
        prefetch={false}
        className="grid grid-cols-[auto_minmax(0,1fr)_1rem] items-start gap-2.5 rounded-lg py-4 transition-colors hover:bg-chalk focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pitch sm:gap-3 @min-[51rem]:gap-4 @min-[51rem]:py-5"
      >
        <time dateTime={new Date(event.startsAt).toISOString()} className="rounded-xl border border-outline-variant bg-surface-container px-2 py-1.5 text-sm font-bold tabular-nums text-on-primary-container sm:px-2.5 @min-[51rem]:px-3 @min-[51rem]:text-base">
          {event.time}
        </time>
        <span className="min-w-0">
          <span className="flex items-start gap-2 text-sm font-semibold leading-snug text-ink sm:text-base @min-[51rem]:text-lg">
            <span aria-hidden="true" className={`mt-[.35rem] size-2.5 shrink-0 rounded-full ${color}`} />
            <span className="min-w-0 wrap-anywhere"><span className="sr-only">{label}. </span>{event.title}</span>
          </span>
          {event.teamName || event.location ? (
            <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 pl-[1.125rem] text-xs leading-snug text-ink-soft sm:text-sm">
              {event.teamName ? <span className="min-w-0 wrap-anywhere">{event.teamName}</span> : null}
              {event.location ? (
                <span className="flex min-w-0 items-start gap-1">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" className="shrink-0 text-pitch" aria-hidden="true">
                    <path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z" stroke="currentColor" strokeWidth="1.7" />
                    <circle cx="12" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.7" />
                  </svg>
                  <span className="min-w-0 wrap-anywhere">{event.location}</span>
                </span>
              ) : null}
            </span>
          ) : null}
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="self-center text-ink-soft" aria-hidden="true">
          <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Link>
    </li>
  );
}

function formatDay(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  const label = dayLabel.format(new Date(year, month - 1, day)).replace(", ", " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function monthHref(offset: number) {
  return offset ? `/admin/calendario?m=${offset}` : "/admin/calendario";
}
