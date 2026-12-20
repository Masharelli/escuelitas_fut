import Link from "next/link";
import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";

import { AddButtonLabel, Card, PageHeader, SecondaryLink } from "@/components/ui";
import { PortalIcon, type NavIcon } from "@/components/portal/portal-icon";
import { categories as categoriesTable, plans as plansTable } from "@/db/schema";
import { currentPeriod, formatMoney, KIND_LABELS } from "@/lib/billing";
import { isBillingPeriod } from "@/lib/billing-rules";
import { refreshConnectStatus } from "@/lib/stripe";
import { ADMIN_ROLES, requireInstitutionRole } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import { connectStripe, deletePlan } from "../pagos/actions";
import { BillingScheduleForm, CreatePlanForm, GenerateChargesForm } from "../pagos/forms";

const sections = [
  { id: "calendario", label: "Calendario", icon: "calendar" },
  { id: "planes", label: "Planes", icon: "finance" },
  { id: "cobros", label: "Cobros en línea", icon: "payments" },
] as const satisfies readonly { id: string; label: string; icon: NavIcon }[];

type SectionId = (typeof sections)[number]["id"];

export default async function CuotasPage({ searchParams }: {
  searchParams: Promise<{ connected?: string; mes?: string; vista?: string }>;
}) {
  const [{ membership }, { connected, mes, vista }] = await Promise.all([
    requireInstitutionRole(ADMIN_ROLES),
    searchParams,
  ]);
  if (membership.role !== "owner") redirect("/admin/pagos");
  const { school, schoolId } = membership;
  const selectedMonth = isBillingPeriod(mes) ? mes : undefined;
  const period = selectedMonth ?? currentPeriod();
  const active = connected ? "cobros" : sections.find(({ id }) => id === vista)?.id ?? "calendario";

  function sectionHref(id: SectionId) {
    const search = new URLSearchParams();
    if (id !== "calendario") search.set("vista", id);
    if (selectedMonth) search.set("mes", selectedMonth);
    return search.size ? `/admin/cuotas?${search}` : "/admin/cuotas";
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader
        title="Cuotas y planes"
        subtitle="Administra tus mensualidades y planes de cobro."
        action={<SecondaryLink href={`/admin/pagos?mes=${period}`}>Ver pagos</SecondaryLink>}
      />

      <Card padded={false} className="@container">
        <div className="grid @min-[42rem]:grid-cols-[minmax(12rem,1fr)_minmax(0,2.75fr)]">
          <nav aria-label="Secciones de cuotas y planes" className="min-w-0 rounded-t-3xl border-b border-outline-variant p-2 sm:p-3 @min-[42rem]:rounded-e-none @min-[42rem]:rounded-tl-3xl @min-[42rem]:border-e @min-[42rem]:border-b-0 @min-[42rem]:p-4">
            <ul className="grid grid-cols-3 gap-1 @min-[42rem]:grid-cols-1 @min-[42rem]:gap-1.5">
              {sections.map(({ id, label, icon }) => (
                <li key={id} className="min-w-0">
                  <Link
                    href={sectionHref(id)}
                    aria-current={active === id ? "page" : undefined}
                    prefetch={false}
                    className="flex min-h-13 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-center text-xs font-semibold leading-tight text-ink-soft hover:bg-surface-container hover:text-ink focus-visible:-outline-offset-2 aria-[current=page]:bg-primary-container aria-[current=page]:text-on-primary-container min-[30rem]:flex-row min-[30rem]:gap-2 min-[30rem]:text-sm @min-[42rem]:justify-start @min-[42rem]:gap-3 @min-[42rem]:px-3 @min-[42rem]:text-start"
                  >
                    <PortalIcon icon={icon} size={20} />
                    <span>{label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <section id="configuracion" aria-labelledby="cuotas-panel-title" className="min-w-0 scroll-mt-4">
            {active === "calendario" && (
              <CalendarPanel
                schoolId={schoolId}
                period={period}
                generationDay={school.paymentGenerationDay}
                dueDay={school.paymentDueDay}
              />
            )}
            {active === "planes" && <PlansPanel schoolId={schoolId} />}
            {active === "cobros" && (
              <OnlinePaymentsPanel
                schoolId={schoolId}
                stripeAccountId={school.stripeAccountId}
                chargesEnabled={school.stripeChargesEnabled}
                returnedFromStripe={Boolean(connected)}
              />
            )}
          </section>
        </div>
      </Card>
    </div>
  );
}

function SectionHeader({ title, description }: { title: string; description: string }) {
  return (
    <header className="border-b border-outline-variant bg-surface-container px-4 py-4 sm:px-6 sm:py-5 @min-[42rem]:rounded-tr-3xl">
      <h2 id="cuotas-panel-title" className="font-display text-xl font-bold tracking-tight sm:text-2xl">{title}</h2>
      <p className="mt-1.5 text-sm text-ink-soft sm:text-base">{description}</p>
    </header>
  );
}

function CalendarPanel({ schoolId, period, generationDay, dueDay }: {
  schoolId: string;
  period: string;
  generationDay: number;
  dueDay: number | null;
}) {
  return (
    <>
      <SectionHeader title="Calendario de mensualidades" description="Elige cuándo se generan y vencen tus cuotas." />
      <div className="p-4 sm:p-6">
        <BillingScheduleForm key={schoolId} generationDay={generationDay} dueDay={dueDay} />
        <details id="generar-cuotas" className="group mt-6 scroll-mt-4 border-t border-outline-variant">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface-container focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
            <span className="text-pitch"><PortalIcon icon="calendar" size={22} /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Generar manualmente</span>
              <span className="mt-0.5 block text-sm text-ink-soft">Para adelantar o recuperar un mes.</span>
            </span>
            <svg className="shrink-0 text-pitch group-open:rotate-180" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <div className="max-w-sm px-2 pt-2">
            <GenerateChargesForm key={period} currentPeriod={period} />
          </div>
        </details>
      </div>
    </>
  );
}

async function PlansPanel({ schoolId }: { schoolId: string }) {
  const tdb = tenantDb(schoolId);
  const [plans, categories] = await Promise.all([
    tdb.plans.findMany({
      with: { category: true },
      orderBy: [asc(plansTable.kind), asc(plansTable.name)],
    }),
    tdb.categories.findMany({
      columns: { id: true, name: true },
      orderBy: [asc(categoriesTable.name)],
    }),
  ]);
  const categoryOptions = categories.map(({ id, name }) => ({ value: id, label: name }));

  return (
    <>
      <SectionHeader title="Planes de cobro" description="Define el importe de cada plan y a qué categoría aplica." />
      <div className="p-4 sm:p-6">
        <details open={plans.length === 0}>
          <summary className="md-button md-filled list-none [&::-webkit-details-marker]:hidden">
            <AddButtonLabel>Nuevo plan</AddButtonLabel>
          </summary>
          <div className="mt-3 max-w-md rounded-xl border border-outline-variant bg-surface-container/40 p-4">
            <CreatePlanForm categories={categoryOptions} />
          </div>
        </details>

        {plans.length > 0 ? (
          <ul className="mt-4 divide-y divide-outline-variant rounded-xl border border-outline-variant">
            {plans.map((plan) => (
              <li key={plan.id} className="px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{plan.name}</p>
                    <p className="mt-1 text-sm text-ink-soft">
                      {KIND_LABELS[plan.kind]} · {plan.category?.name ?? "Toda la escuela"}
                      {!plan.active && " · Inactivo"}
                    </p>
                  </div>
                  <p className="font-semibold tabular-nums">{formatMoney(plan.amountCents, plan.currency)}</p>
                </div>
                <div className="mt-2 grid items-start gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <details className="max-w-md">
                    <summary className="cursor-pointer py-3 text-sm font-medium text-pitch">Editar plan</summary>
                    <div className="pb-2">
                      <CreatePlanForm categories={categoryOptions} plan={plan} />
                    </div>
                  </details>
                  <form action={deletePlan}>
                    <input type="hidden" name="id" value={plan.id} />
                    <button type="submit" aria-label={`Eliminar plan ${plan.name}`} data-glass-tone="danger" className="md-button md-outlined min-h-11 px-3 text-xs">
                      Eliminar
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-ink-soft">Aún no tienes planes.</p>}
      </div>
    </>
  );
}

async function OnlinePaymentsPanel({ schoolId, stripeAccountId, chargesEnabled, returnedFromStripe }: {
  schoolId: string;
  stripeAccountId: string | null;
  chargesEnabled: boolean;
  returnedFromStripe: boolean;
}) {
  const status = returnedFromStripe && stripeAccountId && !chargesEnabled
    ? await refreshConnectStatus(schoolId, stripeAccountId)
    : null;
  const active = status?.chargesEnabled ?? chargesEnabled;

  return (
    <>
      <SectionHeader title="Cobros en línea" description="Administra los pagos con tarjeta de tu escuela." />
      <div className="p-4 sm:p-6">
        <div className="rounded-xl border border-outline-variant p-4 sm:p-5">
          <h3 className="flex items-center gap-2 font-semibold">
            <span className="text-pitch"><PortalIcon icon="payments" size={20} /></span>
            Stripe
          </h3>
          {active ? (
            <p className="mt-2 text-sm text-pitch">Los cobros con tarjeta están activos.</p>
          ) : (
            <>
              <p className="mt-2 text-sm text-ink-soft">
                {stripeAccountId
                  ? "Termina de configurar tu cuenta de Stripe para aceptar pagos con tarjeta."
                  : "Conecta Stripe para que las familias puedan pagar con tarjeta."}
              </p>
              <form action={connectStripe} className="mt-4">
                <button type="submit" className="md-button md-outlined">
                  {stripeAccountId ? "Terminar configuración" : "Conectar pagos"}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </>
  );
}
