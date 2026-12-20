import Link from "next/link";
import { redirect } from "next/navigation";

import { Card, PageHeader, SecondaryLink } from "@/components/ui";
import { PortalIcon, type NavIcon } from "@/components/portal/portal-icon";
import { isBillingPeriod } from "@/lib/billing-rules";
import { ADMIN_ROLES, requireInstitutionRole } from "@/lib/tenant";
import { AccountsPanel } from "./accounts-panel";
import { ChargesPanel } from "./charges-panel";
import { ExpensesPanel } from "./expenses-panel";
import { SummaryPanel } from "./summary-panel";

const sections = [
  { id: "resumen", label: "Resumen", description: "Consulta los ingresos cobrados, egresos y resultado de cada mes.", icon: "finance" },
  { id: "egresos", label: "Egresos", description: "Registra y consulta los gastos de tu escuela.", icon: "payments" },
  { id: "estados", label: "Estados de cuenta", description: "Busca a un alumno para consultar su saldo pendiente.", icon: "students" },
  { id: "cargos", label: "Cargos y exportación", description: "Filtra cargos, registra pagos y descarga los resultados en CSV.", icon: "attendance" },
] as const satisfies readonly { id: string; label: string; description: string; icon: NavIcon }[];

type FinanceSection = (typeof sections)[number]["id"];

export default async function FinanzasPage({ searchParams }: {
  searchParams: Promise<{ vista?: string; mes?: string; estado?: string; tipo?: string; q?: string }>;
}) {
  const [{ membership }, { vista, mes, estado, tipo, q }] = await Promise.all([
    requireInstitutionRole(ADMIN_ROLES),
    searchParams,
  ]);
  if (membership.role !== "owner") redirect("/admin/gastos");

  const month = isBillingPeriod(mes) ? mes : undefined;
  const query = typeof q === "string" ? q.trim() : "";
  const chargeStatus = typeof estado === "string" ? estado : undefined;
  const kind = typeof tipo === "string" ? tipo : undefined;

  function sectionHref(id: FinanceSection) {
    const params = new URLSearchParams({ vista: id });
    if (month) params.set("mes", month);
    return `/admin/finanzas?${params}`;
  }

  if (!vista && (query || chargeStatus || kind)) {
    const params = new URLSearchParams({ vista: query ? "estados" : "cargos" });
    if (month) params.set("mes", month);
    if (query) params.set("q", query);
    if (chargeStatus) params.set("estado", chargeStatus);
    if (kind) params.set("tipo", kind);
    redirect(`/admin/finanzas?${params}`);
  }

  const current = sections.find(({ id }) => id === vista) ?? sections[0];
  const schoolId = membership.schoolId;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        title="Finanzas"
        subtitle="Consulta los resultados y administra las cuentas de tu escuela."
        action={<SecondaryLink href={month ? `/admin/pagos?mes=${month}` : "/admin/pagos"}>Ver pagos</SecondaryLink>}
      />
      <Card padded={false} className="@container">
        <div className="grid @min-[44rem]:grid-cols-[12rem_minmax(0,1fr)]">
          <nav aria-label="Secciones de finanzas" className="min-w-0 border-b border-outline-variant p-2 sm:p-3 @min-[44rem]:border-e @min-[44rem]:border-b-0 @min-[44rem]:p-4">
            <ul className="grid grid-cols-2 gap-1 sm:grid-cols-4 @min-[44rem]:grid-cols-1 @min-[44rem]:gap-1.5">
              {sections.map(({ id, label, icon }) => (
                <li key={id} className="min-w-0">
                  <Link
                    href={sectionHref(id)}
                    aria-current={current.id === id ? "page" : undefined}
                    prefetch={false}
                    className="flex min-h-12 items-center gap-2 rounded-xl px-2 py-2 text-xs font-semibold leading-tight text-ink-soft hover:bg-surface-container hover:text-ink focus-visible:-outline-offset-2 aria-[current=page]:bg-primary-container aria-[current=page]:text-on-primary-container sm:text-sm @min-[44rem]:px-3"
                  >
                    <PortalIcon icon={icon} size={19} />
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <section aria-labelledby="finance-panel-title" className="min-w-0">
            <header className="border-b border-outline-variant bg-surface-container px-4 py-4 sm:px-6 @min-[44rem]:rounded-tr-3xl">
              <h2 id="finance-panel-title" className="font-display text-xl font-bold tracking-tight sm:text-2xl">{current.label}</h2>
              <p className="mt-1 text-sm text-ink-soft">{current.description}</p>
            </header>
            <div className="p-4 sm:p-6">
              {current.id === "resumen" && <SummaryPanel schoolId={schoolId} month={month} />}
              {current.id === "egresos" && <ExpensesPanel schoolId={schoolId} month={month} kind={kind} />}
              {current.id === "estados" && <AccountsPanel schoolId={schoolId} query={query} />}
              {current.id === "cargos" && (
                <ChargesPanel
                  schoolId={schoolId}
                  schoolName={membership.school.name}
                  month={month}
                  status={chargeStatus}
                  kind={kind}
                />
              )}
            </div>
          </section>
        </div>
      </Card>
    </div>
  );
}
