import { FilterBar } from "@/components/filter-bar";
import { formatMoney } from "@/lib/billing";
import { financeSummary, monthOf, profitByCategory, sumExpenses } from "@/lib/finance";
import { tenantDb } from "@/lib/tenant-db";

export async function SummaryPanel({ schoolId, month }: { schoolId: string; month?: string }) {
  const tdb = tenantDb(schoolId);
  const period = month ?? monthOf(new Date());
  const [charges, expenses, categories] = await Promise.all([
    tdb.charges.findMany({
      columns: { status: true, amountCents: true, paidAt: true },
      with: { student: { columns: { categoryId: true } } },
    }),
    tdb.expenses.findMany({ columns: { amountCents: true, spentOn: true, categoryId: true } }),
    tdb.categories.findMany({ columns: { id: true, name: true } }),
  ]);
  const { incomeCents, expensesCents, profitCents, coveragePct } = financeSummary(charges, expenses, period);
  const byCategory = profitByCategory(charges, expenses, categories, period);
  let incomeAll = 0;
  let pendingAll = 0;
  let pendingCount = 0;
  for (const charge of charges) {
    if (charge.status === "paid") incomeAll += charge.amountCents;
    if (charge.status === "pending") {
      pendingAll += charge.amountCents;
      pendingCount += 1;
    }
  }
  const expensesAll = sumExpenses(expenses);

  return (
    <>
      <FilterBar month={{ key: "mes", defaultValue: period }} />
      <dl className="grid divide-y divide-outline-variant overflow-hidden rounded-xl border border-outline-variant min-[35rem]:grid-cols-3 min-[35rem]:divide-x min-[35rem]:divide-y-0">
        <SummaryValue label="Ingresos cobrados" cents={incomeCents} />
        <SummaryValue label="Egresos" cents={expensesCents} />
        <SummaryValue label="Resultado del mes" cents={profitCents} highlight />
      </dl>

      <section aria-labelledby="category-result-title" className="mt-6">
        <h3 id="category-result-title" className="mb-3 font-display text-lg font-bold">Resultado por categoría</h3>
        {byCategory.length ? (
          <div className="overflow-x-auto rounded-xl border border-outline-variant">
            <table aria-labelledby="category-result-title" className="w-full min-w-[23rem] text-sm tabular-nums">
              <thead className="bg-surface-container text-xs text-ink-soft">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left font-semibold">Categoría</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Ingresos</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Egresos</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Resultado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant border-t border-outline-variant">
                {byCategory.map((row) => (
                  <tr key={row.categoryId ?? "sin-categoria"}>
                    <th scope="row" className="px-3 py-2 text-left font-medium">{row.name}</th>
                    <td className="px-3 py-2 text-right">{formatMoney(row.incomeCents)}</td>
                    <td className="px-3 py-2 text-right">{formatMoney(row.expensesCents)}</td>
                    <td className={`px-3 py-2 text-right font-semibold ${row.profitCents < 0 ? "text-red-700" : ""}`}>{formatMoney(row.profitCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-ink-soft">Aún no hay datos por categoría para este mes.</p>}
        {expensesCents > 0 && <p className="mt-2 text-sm text-ink-soft">Cobertura de egresos del mes <strong>{coveragePct}%</strong></p>}
      </section>

      <details className="mt-6 rounded-xl border border-outline-variant">
        <summary className="cursor-pointer rounded-xl bg-surface-container px-4 py-3 text-sm font-semibold text-pitch focus-visible:-outline-offset-2">Totales acumulados</summary>
        <dl className="grid gap-3 p-4 text-sm sm:grid-cols-2">
          <Total label="Ingresos acumulados" value={formatMoney(incomeAll)} />
          <Total label="Egresos acumulados" value={formatMoney(expensesAll)} />
          <Total label="Resultado acumulado" value={formatMoney(incomeAll - expensesAll)} />
          <Total label={`Por cobrar (${pendingCount} ${pendingCount === 1 ? "cargo" : "cargos"})`} value={formatMoney(pendingAll)} />
        </dl>
      </details>
    </>
  );
}

function SummaryValue({ label, cents, highlight = false }: { label: string; cents: number; highlight?: boolean }) {
  return (
    <div className={`min-w-0 px-4 py-3 ${highlight ? cents < 0 ? "bg-red-50 text-red-800" : "bg-primary-container/70 text-on-primary-container" : ""}`}>
      <dt className="text-sm font-medium">{label}</dt>
      <dd className="mt-1 font-display text-xl font-extrabold tracking-tight tabular-nums xl:text-2xl">{formatMoney(cents)}</dd>
    </div>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg bg-surface-container px-3 py-2">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
