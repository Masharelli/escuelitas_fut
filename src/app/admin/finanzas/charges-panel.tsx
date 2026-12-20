import Link from "next/link";
import { desc } from "drizzle-orm";

import { FilterBar } from "@/components/filter-bar";
import { charges as chargesTable } from "@/db/schema";
import {
  CHARGE_STATUS_LABELS,
  KIND_LABELS,
  effectiveMonth,
  formatDueDate,
  formatMoney,
  isOverdue,
  periodLabel,
  type ChargeKind,
} from "@/lib/billing";
import { tenantDb } from "@/lib/tenant-db";
import { waLink } from "@/lib/whatsapp";
import { cancelCharge, markChargePaid } from "./actions";

const statusOptions = [
  { value: "pending", label: "Pendiente" },
  { value: "vencido", label: "Vencido" },
  { value: "paid", label: "Pagado" },
  { value: "canceled", label: "Cancelado" },
];

const kindOptions = (Object.keys(KIND_LABELS) as ChargeKind[]).map((value) => ({ value, label: KIND_LABELS[value] }));

export async function ChargesPanel({ schoolId, schoolName, month, status, kind }: {
  schoolId: string;
  schoolName: string;
  month?: string;
  status?: string;
  kind?: string;
}) {
  const charges = await tenantDb(schoolId).charges.findMany({
    with: { student: { columns: { firstName: true, lastName: true, guardianName: true, guardianPhone: true } } },
    orderBy: [desc(chargesTable.createdAt)],
  });
  const filtered = charges.filter((charge) => {
    if (status === "vencido" ? !isOverdue(charge) : status && charge.status !== status) return false;
    if (kind && charge.kind !== kind) return false;
    return !month || effectiveMonth(charge) === month;
  });
  const exportQuery = new URLSearchParams();
  if (month) exportQuery.set("mes", month);
  if (status) exportQuery.set("estado", status);
  if (kind) exportQuery.set("tipo", kind);

  return (
    <>
      <div className="mb-4 grid items-start gap-2 [&>div]:mb-0">
        <FilterBar
          month={{ key: "mes" }}
          selects={[
            { key: "estado", label: "Filtrar por estado", allLabel: "Todos los estados", icon: "attendance", options: statusOptions },
            { key: "tipo", label: "Filtrar por tipo de cargo", allLabel: "Todos los tipos", icon: "payments", options: kindOptions },
          ]}
        />
        <a href={`/admin/finanzas/export${exportQuery.size ? `?${exportQuery}` : ""}`} className="md-button md-outlined justify-self-start">
          Exportar CSV
        </a>
      </div>

      {filtered.length ? (
        <>
          {filtered.length > 200 && <p className="mb-2 text-sm text-ink-soft">Se muestran los primeros 200 de {filtered.length} cargos. El CSV incluye todos los resultados.</p>}
          <ul className="divide-y divide-outline-variant rounded-xl border border-outline-variant">
            {filtered.slice(0, 200).map((charge) => (
              <li key={charge.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-3 sm:px-4">
                <div className="min-w-0">
                  <Link href={`/admin/finanzas/${charge.studentId}`} className="block font-semibold hover:text-pitch">
                    {charge.student.firstName} {charge.student.lastName}
                  </Link>
                  <p className="mt-1 text-sm text-ink-soft">
                    {charge.description} · {KIND_LABELS[charge.kind]}
                    {charge.periodMonth && ` · ${periodLabel(charge.periodMonth)}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold tabular-nums">{formatMoney(charge.amountCents, charge.currency)}</span>
                  {isOverdue(charge)
                    ? <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700">Vencido</span>
                    : <StatusBadge status={charge.status} />}
                </div>
                {charge.status === "pending" && (
                  <div className="flex w-full flex-wrap items-center justify-end gap-2">
                    <WhatsAppReminder schoolName={schoolName} charge={charge} />
                    <ChargeAction action={markChargePaid} id={charge.id} label="Marcar pagado" primary />
                    <ChargeAction action={cancelCharge} id={charge.id} label="Cancelar cargo" />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : <p className="rounded-xl border border-dashed border-outline-variant p-5 text-sm text-ink-soft">No hay cargos con esos filtros.</p>}
    </>
  );
}

/** Abre WhatsApp al tutor con el recordatorio del cargo prellenado. */
function WhatsAppReminder({
  schoolName,
  charge,
}: {
  schoolName: string;
  charge: {
    description: string;
    amountCents: number;
    currency: string;
    dueDate: string | null;
    student: {
      firstName: string;
      lastName: string;
      guardianName: string | null;
      guardianPhone: string | null;
    };
  };
}) {
  const s = charge.student;
  const due = charge.dueDate ? ` (vence el ${formatDueDate(charge.dueDate)})` : "";
  const text =
    `Hola${s.guardianName ? ` ${s.guardianName}` : ""} 👋. Te recordamos el pago de ` +
    `${charge.description} de ${s.firstName} ${s.lastName} por ` +
    `${formatMoney(charge.amountCents, charge.currency)}${due}. — ${schoolName}`;
  const href = waLink(s.guardianPhone, text);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="md-button md-outlined min-h-10 px-3 py-1.5 text-xs"
    >
      WhatsApp
    </a>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: "bg-tangerine/15 text-tangerine",
    paid: "bg-pitch/15 text-pitch",
    failed: "bg-red-100 text-red-700",
    canceled: "bg-ink/10 text-ink-soft",
    refunded: "bg-ink/10 text-ink-soft",
  };
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status] ?? "bg-ink/10 text-ink-soft"}`}
    >
      {CHARGE_STATUS_LABELS[status] ?? status}
    </span>
  );
}

function ChargeAction({
  action,
  id,
  label,
  primary = false,
}: {
  action: (formData: FormData) => void;
  id: string;
  label: string;
  primary?: boolean;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value="/admin/finanzas" />
      <button
        type="submit"
        className={`md-button min-h-10 px-3 py-1.5 text-xs ${primary ? "md-tonal" : "md-outlined"}`}
      >
        {label}
      </button>
    </form>
  );
}
