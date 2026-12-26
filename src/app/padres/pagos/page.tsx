import Link from "next/link";

import { PortalIcon } from "@/components/portal/portal-icon";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState } from "@/components/ui";
import {
  CHARGE_STATUS_LABELS,
  formatDueDate,
  formatMoney,
  getMyChildrenCharges,
  isOverdue,
  periodLabel,
} from "@/lib/billing";
import { billingDate } from "@/lib/billing-rules";
import { getFamilyPortal, getMyChildrenAutopay, type getMyChildren } from "@/lib/guardians";
import { confirmCheckoutForUser } from "@/lib/stripe";
import { confirmAutopaySetup } from "@/lib/family-payments";
import { disableAutopay, enableAutopay, payCharge } from "./actions";
import { acceptsFamilyPayments } from "./availability";

type FamilyChild = Awaited<ReturnType<typeof getMyChildren>>[number];
type FamilyCharge = Awaited<ReturnType<typeof getMyChildrenCharges>>[number];
type PaymentSearchParams = {
  confirm?: string;
  nopay?: string;
  paymentchange?: string;
  autopay?: string;
  s?: string;
  hijo?: string;
};

export default async function PadresPagosPage({ searchParams }: {
  searchParams: Promise<PaymentSearchParams>;
}) {
  const { confirm, nopay, paymentchange, autopay: autopaySession, s, hijo } = await searchParams;
  const { session, school, children } = await getFamilyPortal();
  const userId = session.user.id;

  const justPaid = typeof confirm === "string" && Boolean(process.env.STRIPE_SECRET_KEY)
    && await confirmCheckoutForUser(userId, confirm);
  const autopayActivated = typeof autopaySession === "string" && typeof s === "string"
    && Boolean(process.env.STRIPE_SECRET_KEY) && await confirmAutopaySetup(userId, s, autopaySession);

  const [charges, autopayMap] = await Promise.all([
    getMyChildrenCharges(userId, { schoolId: school?.id }),
    getMyChildrenAutopay(userId),
  ]);
  const selected = children.find((child) => child.id === hijo);
  const kids = selected ? [selected] : children;
  const schoolsById = new Map(children.map((child) => [child.schoolId, child.tenant]));
  const visibleCharges = selected ? charges.filter((charge) => charge.studentId === selected.id) : charges;
  const pending = visibleCharges.filter(isOutstanding).sort(compareDueDates);
  const history = visibleCharges.filter((charge) => !isOutstanding(charge));
  const totals = new Map<string, number>();
  for (const charge of pending) {
    totals.set(charge.currency, (totals.get(charge.currency) ?? 0) + charge.amountCents);
  }
  const autopayChildren = kids.filter((child) =>
    acceptsFamilyPayments(child.tenant) || autopayMap.get(child.id) === "active",
  );

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 sm:space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-4xl font-extrabold leading-tight tracking-tight">Pagos</h1>
        {children.length > 1 && (
          <nav aria-label="Filtrar pagos por hijo" className="flex min-w-0 flex-wrap gap-2">
            <ChildFilter href="/padres/pagos" active={!selected}>Todos los hijos</ChildFilter>
            {children.map((child) => (
              <ChildFilter key={child.id} href={`/padres/pagos?hijo=${encodeURIComponent(child.id)}`} active={child.id === selected?.id}>
                {child.firstName} {child.lastName}
              </ChildFilter>
            ))}
          </nav>
        )}
      </header>

      {justPaid && (
        <p role="status" className="rounded-2xl border border-pitch/30 bg-primary-container px-4 py-3 text-sm font-medium text-on-primary-container">
          Pago recibido. Ya aparece en tu historial.
        </p>
      )}
      {paymentchange && (
        <p role="status" className="rounded-2xl border border-outline-variant bg-surface p-4 text-sm text-ink">
          Actualiza el estado del pago. Solo el tutor que registró la tarjeta puede cambiar o desactivar el pago automático.
        </p>
      )}
      {autopayActivated && (
        <p role="status" className="rounded-2xl border border-pitch/30 bg-primary-container px-4 py-3 text-sm font-medium text-on-primary-container">
          Pago automático activado. La tarjeta quedó guardada para las próximas mensualidades.
        </p>
      )}
      {nopay && (
        <p role="status" className="rounded-2xl border border-tertiary-container bg-tertiary-container/40 px-4 py-3 text-sm text-on-tertiary-container">
          El pago en línea no está disponible para esta escuela. Busca «Cómo pagar» en la cuota para consultar su contacto.
        </p>
      )}

      {visibleCharges.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-pitch/15 bg-primary-container px-4 py-4 text-on-primary-container sm:px-5">
          <div>
            <h2 className="font-display text-xl font-extrabold tracking-tight">{pending.length ? "Total por pagar" : "Sin pagos pendientes"}</h2>
            {pending.length > 0 && (
              <p className="text-sm">{pending.length} {pending.length === 1 ? "cargo pendiente" : "cargos pendientes"}</p>
            )}
          </div>
          {totals.size > 0 && (
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-display text-3xl font-extrabold tracking-tight">
              {[...totals].map(([currency, amount]) => (
                <span key={currency}>{formatMoney(amount, currency)}{totals.size > 1 && <span className="ml-1 text-sm">{currency}</span>}</span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <EmptyState
          icon={<PortalIcon icon="payments" />}
          title={selected ? `Sin cargos de ${selected.firstName}` : "Sin cargos por ahora"}
          description="Cuando la escuela genere cuotas o cobros, aparecerán aquí."
        />
      )}

      {pending.length > 0 && (
        <section aria-labelledby="cargos-por-pagar" className="space-y-3">
          <h2 id="cargos-por-pagar" className="font-display text-2xl font-extrabold tracking-tight">Por pagar</h2>
          <ul className="space-y-3">
            {pending.map((charge) => (
              <ChargeRow key={charge.id} charge={charge} school={schoolsById.get(charge.schoolId)} pending />
            ))}
          </ul>
        </section>
      )}

      {history.length > 0 && (
        <details open={justPaid || undefined} className="rounded-2xl border border-outline-variant bg-surface">
          <summary className="min-h-12 cursor-pointer rounded-2xl px-4 py-3 font-display text-lg font-extrabold sm:px-5">
            Historial de pagos <span className="ml-1 font-sans text-xs font-medium text-ink-soft">({history.length})</span>
          </summary>
          <ul className="space-y-2 border-t border-outline-variant px-3 py-3 sm:px-4">
            {history.map((charge) => (
              <ChargeRow key={charge.id} charge={charge} school={schoolsById.get(charge.schoolId)} />
            ))}
          </ul>
        </details>
      )}

      {autopayChildren.length > 0 && (
        <details open={autopayActivated || undefined} className="rounded-2xl border border-outline-variant bg-surface">
          <summary className="min-h-12 cursor-pointer rounded-2xl px-4 py-3 font-display text-lg font-extrabold sm:px-5">
            Pago automático
          </summary>
          <div className="space-y-3 border-t border-outline-variant px-4 py-4 sm:px-5">
            <p className="text-sm text-ink-soft">
              Guarda una tarjeta para cobrar la mensualidad al vencer. Si la cuota no tiene vencimiento, el intento se hace al generarla.
            </p>
            <ul className="divide-y divide-outline-variant">
              {autopayChildren.map((child) => {
                const active = autopayMap.get(child.id) === "active";
                return (
                  <li key={child.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="text-sm font-semibold">{child.firstName} {child.lastName}</p>
                      <p className="text-xs text-ink-soft">{child.tenant?.name} · {active ? "Activo" : "Sin tarjeta guardada"}</p>
                    </div>
                    <form action={active ? disableAutopay : enableAutopay}>
                      <input type="hidden" name="studentId" value={child.id} />
                      <SubmitButton inline>{active ? "Desactivar" : "Activar"}</SubmitButton>
                    </form>
                  </li>
                );
              })}
            </ul>
          </div>
        </details>
      )}
    </div>
  );
}

function isOutstanding(charge: FamilyCharge) {
  return charge.status === "pending" && charge.amountCents > 0;
}

function compareDueDates(a: FamilyCharge, b: FamilyCharge) {
  if (a.dueDate !== b.dueDate) {
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate);
  }
  return a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);
}

function ChildFilter({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-10 items-center rounded-xl border px-3 py-1.5 text-sm font-semibold ${active ? "border-pitch/40 bg-primary-container text-on-primary-container" : "border-outline-variant bg-surface text-ink-soft hover:border-pitch/40"}`}>
      {children}
    </Link>
  );
}

function ChargeRow({ charge, school, pending = false }: {
  charge: FamilyCharge;
  school?: FamilyChild["tenant"];
  pending?: boolean;
}) {
  const overdue = isOverdue(charge);
  const online = acceptsFamilyPayments(school);
  const amount = formatMoney(charge.amountCents, charge.currency);
  return (
    <li id={`cuota-${charge.id}`} className={`scroll-mt-20 rounded-2xl border bg-surface p-3.5 target:ring-2 target:ring-pitch sm:p-4 ${pending && overdue ? "border-red-200 border-l-[3px] border-l-red-500" : "border-outline-variant"}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-0 flex-1 basis-40">
          <h3 className="font-display text-lg font-extrabold leading-tight">{charge.description}</h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-soft">
            {charge.student.firstName} {charge.student.lastName}
            {school && ` · ${school.name}`}
            {charge.periodMonth && ` · ${periodLabel(charge.periodMonth)}`}
          </p>
          {pending && charge.dueDate && (
            <p className={`mt-0.5 text-xs font-medium ${overdue ? "text-red-800" : "text-ink-soft"}`}>
              {overdue ? "Venció" : "Vence"} el {formatDueDate(charge.dueDate)}
            </p>
          )}
          {!pending && charge.paidAt && charge.status === "paid" && (
            <p className="mt-0.5 text-xs text-ink-soft">Pago registrado el {formatDueDate(billingDate(charge.paidAt))}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:flex-col sm:items-end">
          <p className="font-display text-xl font-extrabold leading-none tracking-tight">{amount}</p>
          <StatusBadge status={charge.status} overdue={pending && overdue} zero={charge.amountCents <= 0} />
        </div>
      </div>
      {pending && (online ? (
        <form action={payCharge} className="mt-3">
          <input type="hidden" name="chargeId" value={charge.id} />
          <SubmitButton inline>Pagar cuota</SubmitButton>
        </form>
      ) : <OfflinePayment school={school} />)}
    </li>
  );
}

function OfflinePayment({ school }: { school?: FamilyChild["tenant"] }) {
  const phone = school?.phone?.replace(/[^+\d]/g, "");
  const email = school?.email?.trim();

  return (
    <details className="mt-3">
      <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-xl border border-outline-variant bg-surface px-3 text-sm font-semibold text-pitch hover:bg-surface-container">
        Cómo pagar
      </summary>
      <div className="mt-2 space-y-1 rounded-xl bg-surface-container px-3 py-2.5 text-sm text-ink-soft">
        <p>Coordina el pago directamente con {school?.name ?? "tu escuela"}.</p>
        {phone && /^\+?\d{7,15}$/.test(phone) && (
          <p>Teléfono <a href={`tel:${phone}`} className="font-semibold text-pitch underline">{school?.phone}</a></p>
        )}
        {email && /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email) && (
          <p>Correo <a href={`mailto:${encodeURIComponent(email).replace("%40", "@")}`} className="font-semibold text-pitch underline">{email}</a></p>
        )}
      </div>
    </details>
  );
}

function StatusBadge({ status, overdue, zero }: { status: string; overdue: boolean; zero: boolean }) {
  const styles: Record<string, string> = {
    pending: "bg-tertiary-container text-on-tertiary-container",
    paid: "bg-primary-container text-on-primary-container",
    failed: "bg-red-100 text-red-800",
  };
  return (
    <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${overdue ? "bg-red-100 text-red-800" : styles[status] ?? "bg-surface-container text-ink-soft"}`}>
      {overdue ? "Vencido" : status === "pending" && zero ? "Sin importe por pagar" : CHARGE_STATUS_LABELS[status] ?? status}
    </span>
  );
}
