import Link from "next/link";

import { formatDueDate, formatMoney, getMyChildrenCharges, isOverdue } from "@/lib/billing";
import { formatKickoff } from "@/lib/competition";
import { getFamilyPortal } from "@/lib/guardians";
import { schoolNow } from "@/lib/calendar";
import { EmptyState, PrimaryLink } from "@/components/ui";
import { PortalIcon, type NavIcon } from "@/components/portal/portal-icon";
import { ChildrenGrid } from "./children-grid";
import { getFamilyHomeAgenda } from "./home-data";

const calendarDay = new Intl.DateTimeFormat("es-MX", { day: "numeric" });
const calendarLabel = new Intl.DateTimeFormat("es-MX", { weekday: "short", month: "short" });
const calendarTime = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit" });
const sectionTitle = "font-display text-xl font-extrabold tracking-tight sm:text-2xl";
const quietLink = "inline-flex min-h-10 items-center rounded-lg text-sm font-semibold text-pitch hover:underline";

export default async function PadresHomePage() {
  const { session, children, school } = await getFamilyPortal();
  const firstName = session.user.name?.trim().split(/\s+/)[0];
  const now = schoolNow();
  const [pending, { callup, events }] = await Promise.all([
    getMyChildrenCharges(session.user.id, { nextPending: true, schoolId: school?.id }),
    getFamilyHomeAgenda(children, now),
  ]);
  const childrenById = new Map(children.map((child) => [child.id, child]));
  const charge = pending[0];
  const chargeChild = charge ? childrenById.get(charge.studentId) : undefined;
  const callupChild = callup ? childrenById.get(callup.studentId) : undefined;
  const overdue = charge ? isOverdue(charge) : false;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 sm:space-y-8">
      <header className="pitch-panel rounded-[1.75rem] bg-primary-container p-5 text-on-primary-container sm:px-7 sm:py-6">
        <h1 className="font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
          {firstName ? `Hola, ${firstName}` : "Inicio"}
        </h1>
        {children.length > 0 && <p className="mt-2 text-sm font-medium sm:text-base">Cuotas y convocatorias de tus hijos.</p>}
      </header>

      {children.length === 0 ? (
        <EmptyState
          icon={<PortalIcon icon="kids" />}
          title="Aún no vemos a tus hijos"
          description="Pide a tu escuela un enlace de invitación por cada hijo y ábrelos con esta misma cuenta."
        />
      ) : (
        <>
          <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr] lg:gap-5">
            <section aria-labelledby="por-resolver" className="min-w-0 space-y-3">
              <h2 id="por-resolver" className={sectionTitle}>Por resolver</h2>
              {charge && chargeChild && (
                <ActionCard icon="payments" title={charge.description} status={overdue ? "Vencida" : "Por pagar"} tone="payment">
                  <p className="text-sm text-ink-soft">
                    {chargeChild.firstName} · {chargeChild.tenant.name}
                    {charge.dueDate && ` · ${overdue ? "Venció" : "Vence"} el ${formatDueDate(charge.dueDate)}`}
                  </p>
                  <p className="font-display text-2xl font-extrabold tracking-tight">{formatMoney(charge.amountCents, charge.currency)}</p>
                  <div className="mt-2">
                    <PrimaryLink href={`/padres/pagos?hijo=${encodeURIComponent(chargeChild.id)}#cuota-${encodeURIComponent(charge.id)}`}>Ver cuota</PrimaryLink>
                  </div>
                </ActionCard>
              )}
              {callup && callupChild && (
                <ActionCard icon="matches" title="Confirmar partido" status="Por confirmar" tone="match">
                  <p className="text-sm text-ink-soft">{callupChild.firstName} · {formatKickoff(callup.kickoff)}</p>
                  <p className="text-sm font-medium">{callupChild.team?.name} vs. {callup.opponent}</p>
                  <div className="mt-2">
                    <Link href={`/padres/agenda?tipo=partidos#partido-${encodeURIComponent(callup.matchId)}`} className="inline-flex min-h-12 items-center rounded-xl border border-outline-variant bg-surface px-4 py-2 text-sm font-semibold text-pitch hover:bg-chalk-deep">
                      Responder convocatoria
                    </Link>
                  </div>
                </ActionCard>
              )}
              {!chargeChild && !callupChild && (
                <p className="rounded-2xl border border-outline-variant bg-surface p-4 text-sm text-ink-soft">Estás al día con tus cuotas y convocatorias.</p>
              )}
            </section>

            <section aria-labelledby="lo-que-viene" className="min-w-0 space-y-3">
              <h2 id="lo-que-viene" className={sectionTitle}>Lo que viene</h2>
              {events.length ? (
                <ul className="space-y-2">
                  {events.map((event) => {
                    const participants = children.filter((child) => child.teamId === event.teamId);
                    return (
                      <li key={event.href}>
                        <Link href={event.href} className="flex min-w-0 gap-3 rounded-2xl border border-outline-variant bg-surface p-3 hover:border-pitch/50 sm:p-4">
                          <time dateTime={event.date.toISOString()} className="grid w-14 shrink-0 content-center justify-items-center self-start rounded-xl bg-surface-container px-1 py-2 text-pitch">
                            <span className="font-display text-xl font-extrabold leading-none">{calendarDay.format(event.date)}</span>
                            <span className="mt-1 text-center text-[0.6875rem] leading-tight">{calendarLabel.format(event.date)}</span>
                          </time>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-pitch">
                              {participants.map((child) => child.firstName).join(" y ")} · {participants[0]?.team?.name}
                            </p>
                            <h3 className="font-display text-lg font-extrabold leading-tight">{event.title}</h3>
                            <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                              {event.kind !== event.title && `${event.kind} · `}{calendarTime.format(event.date)}{event.location && ` · ${event.location}`}
                            </p>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="rounded-2xl border border-outline-variant bg-surface p-4 text-sm text-ink-soft">Aún no hay partidos ni entrenamientos programados.</p>
              )}
              <div className="flex flex-wrap gap-x-4">
                <Link href="/padres/agenda" className={quietLink}>Ver agenda</Link>
              </div>
            </section>
          </div>

          <section aria-labelledby="inicio-mis-hijos" className="space-y-3">
            <h2 id="inicio-mis-hijos" className={sectionTitle}>Mis hijos</h2>
            <ChildrenGrid kids={children} />
          </section>
        </>
      )}
    </div>
  );
}

function ActionCard({ icon, title, status, tone, children }: {
  icon: NavIcon;
  title: string;
  status: string;
  tone: "payment" | "match";
  children: React.ReactNode;
}) {
  const payment = tone === "payment";
  return (
    <article className={`grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-2xl border p-3.5 sm:p-4 ${payment ? "border-tertiary-container bg-[#fdf7ec]" : "border-outline-variant bg-[#f0f6ed]"}`}>
      <span aria-hidden="true" className={`grid size-9 place-items-center rounded-xl ${payment ? "bg-tertiary-container text-on-tertiary-container" : "bg-primary-container text-pitch"}`}>
        <PortalIcon icon={icon} size={20} />
      </span>
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <h3 className="font-display text-lg font-extrabold leading-tight">{title}</h3>
          <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${status === "Vencida" ? "bg-red-100 text-red-800" : "bg-tertiary-container text-on-tertiary-container"}`}>{status}</span>
        </div>
        {children}
      </div>
    </article>
  );
}
