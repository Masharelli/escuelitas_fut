import Link from "next/link";

import { PortalIcon } from "@/components/portal/portal-icon";
import { dayHeading, toDayKey, schoolNow } from "@/lib/calendar";
import { MATCH_STATUS_LABELS, resultOf, scoreLabel, type MatchStatus } from "@/lib/competition";

type Match = {
  id: string;
  opponentName: string;
  isHome: boolean;
  kickoffAt: Date;
  location: string | null;
  status: MatchStatus;
  ourScore: number | null;
  opponentScore: number | null;
  team: { name: string };
};

const kickoffTime = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

const statusColors: Record<MatchStatus, string> = {
  scheduled: "bg-primary-container text-on-primary-container",
  played: "bg-chalk-deep text-ink-soft",
  postponed: "bg-tertiary-container text-on-tertiary-container",
  canceled: "bg-chalk-deep text-ink-soft",
};

export function MatchList({ matches }: { matches: Match[] }) {
  const byDate = new Map<string, { date: Date; matches: Match[] }>();
  for (const match of matches) {
    const key = toDayKey(match.kickoffAt);
    const group = byDate.get(key);
    if (group) group.matches.push(match);
    else byDate.set(key, { date: match.kickoffAt, matches: [match] });
  }

  const currentYear = schoolNow().getFullYear();
  return (
    <div className="space-y-5">
      {[...byDate].map(([key, group]) => (
        <section key={key} aria-labelledby={`partidos-${key}`} className="rounded-2xl border border-outline-variant bg-surface">
          <h2 id={`partidos-${key}`} className="flex items-center gap-2.5 rounded-t-2xl border-b border-outline-variant bg-surface-container px-4 py-3 font-display text-lg font-extrabold text-on-primary-container sm:px-6 @min-[43rem]:text-[1.375rem]">
            <PortalIcon icon="calendar" size={21} />
            <time className="block first-letter:uppercase" dateTime={key}>
              {dayHeading(group.date).replace(" de ", " ")}
              {group.date.getFullYear() !== currentYear ? ` ${group.date.getFullYear()}` : null}
            </time>
          </h2>
          <ul className="divide-y divide-outline-variant px-3 sm:px-4">
            {group.matches.map((match) => <MatchRow key={match.id} match={match} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}

function MatchRow({ match }: { match: Match }) {
  const result = resultOf(match.ourScore, match.opponentScore);
  const scoreTone = result === "win" ? "text-pitch" : result === "loss" ? "text-red-700" : "text-ink";
  const showScore = match.status === "played" && match.ourScore !== null && match.opponentScore !== null;

  return (
    <li>
      <Link
        href={`/admin/partidos/${match.id}`}
        prefetch={false}
        className="grid min-h-14 grid-cols-[3.25rem_minmax(0,1fr)_1rem] items-start gap-x-2.5 gap-y-1 rounded-lg px-1.5 py-3 hover:bg-chalk focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pitch sm:px-2 @min-[43rem]:grid-cols-[5.3rem_minmax(0,1.5fr)_minmax(0,1fr)_7rem_1rem] @min-[43rem]:items-center @min-[43rem]:gap-x-4 @min-[50rem]:gap-x-5"
      >
        <time dateTime={match.kickoffAt.toISOString()} className="col-start-1 row-start-1 font-display text-base font-extrabold tabular-nums @min-[43rem]:border-e @min-[43rem]:border-outline-variant @min-[43rem]:text-xl">
          {kickoffTime.format(match.kickoffAt)}
        </time>
        <p className="col-start-2 row-start-1 min-w-0 text-sm font-semibold leading-snug wrap-anywhere @min-[43rem]:border-e @min-[43rem]:border-outline-variant @min-[43rem]:pe-3 @min-[43rem]:font-display @min-[43rem]:text-lg @min-[43rem]:font-bold">
          {match.team.name}{" "}<span className="font-medium text-ink-soft">{match.isHome ? "vs" : "@"}</span>{" "}{match.opponentName}
        </p>
        {match.location ? (
          <span className="col-start-2 row-start-2 flex min-w-0 items-start gap-1.5 text-xs text-ink-soft @min-[43rem]:col-start-3 @min-[43rem]:row-start-1 @min-[43rem]:gap-2 @min-[43rem]:text-sm">
            <svg className="shrink-0" width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z" stroke="currentColor" strokeWidth="1.7" />
              <circle cx="12" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.7" />
            </svg>
            <span className="min-w-0 wrap-anywhere">{match.location}</span>
          </span>
        ) : null}
        <span className="col-start-2 row-start-3 justify-self-start @min-[43rem]:col-start-4 @min-[43rem]:row-start-1 @min-[43rem]:justify-self-center">
          {showScore ? (
            <span className={`font-display text-lg font-extrabold leading-none tabular-nums ${scoreTone}`} aria-label={`Marcador ${match.ourScore} a ${match.opponentScore}`}>
              {scoreLabel(match.ourScore, match.opponentScore)}
            </span>
          ) : (
            <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold leading-none @min-[43rem]:text-sm ${statusColors[match.status]}`}>
              {MATCH_STATUS_LABELS[match.status]}
            </span>
          )}
        </span>
        <svg className="col-start-3 row-start-1 self-center text-ink-soft @min-[43rem]:col-start-5" width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Link>
    </li>
  );
}
