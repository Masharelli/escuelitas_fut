import { desc } from "drizzle-orm";

import { tenantDb } from "@/lib/tenant-db";
import { billingDate } from "@/lib/billing-rules";
import { charges as chargesTable } from "@/db/schema";
import {
  KIND_LABELS,
  CHARGE_STATUS_LABELS,
  periodLabel,
  effectiveMonth,
  isOverdue,
  type ChargeKind,
} from "@/lib/billing";

/** Escapa un valor para CSV (comillas dobles + envoltura). */
function cell(value: string | number): string {
  const raw = String(value);
  const s = /^[\s]*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return `"${s.replace(/"/g, '""')}"`;
}

function isoDate(d: Date | null): string {
  return d ? billingDate(d) : "";
}

export async function exportChargesCsv(
  schoolId: string,
  filter: { mes?: string; estado?: string; tipo?: string; studentId?: string; q?: string },
) {
  const tdb = tenantDb(schoolId);
  const { mes, estado, tipo, studentId, q } = filter;

  const rows = await tdb.charges.findMany({
    with: { student: true },
    orderBy: [desc(chargesTable.createdAt)],
  });

  const filtered = rows.filter((c) => {
    if (studentId && c.studentId !== studentId) return false;
    if (q && !c.description.toLocaleLowerCase("es-MX").includes(q.toLocaleLowerCase("es-MX"))) return false;
    if (estado === "vencido") {
      if (!isOverdue(c)) return false;
    } else if (estado && c.status !== estado) {
      return false;
    }
    if (tipo && c.kind !== tipo) return false;
    if (mes && effectiveMonth(c) !== mes) return false;
    return true;
  });

  const header = [
    "Alumno",
    "Concepto",
    "Tipo",
    "Monto",
    "Estado",
    "Periodo",
    "Pagado el",
    "Creado",
  ];

  const lines = [header.map(cell).join(",")];
  for (const c of filtered) {
    lines.push(
      [
        cell(`${c.student.firstName} ${c.student.lastName}`),
        cell(c.description),
        cell(KIND_LABELS[c.kind as ChargeKind] ?? c.kind),
        cell((c.amountCents / 100).toFixed(2)),
        cell(CHARGE_STATUS_LABELS[c.status] ?? c.status),
        cell(c.periodMonth ? periodLabel(c.periodMonth) : ""),
        cell(isoDate(c.paidAt)),
        cell(isoDate(c.createdAt)),
      ].join(",")
    );
  }

  // BOM para que Excel respete los acentos.
  return "\uFEFF" + lines.join("\r\n");
}
