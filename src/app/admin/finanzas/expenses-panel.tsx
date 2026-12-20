import { asc, desc } from "drizzle-orm";

import { FilterBar } from "@/components/filter-bar";
import { AddButtonLabel } from "@/components/ui";
import { categories as categoriesTable, expenses as expensesTable } from "@/db/schema";
import { formatMoney } from "@/lib/billing";
import { EXPENSE_CATEGORY_LABELS, EXPENSE_CATEGORY_OPTIONS, monthOf, sumExpenses } from "@/lib/finance";
import { tenantDb } from "@/lib/tenant-db";
import { deleteExpense } from "../gastos/actions";
import { CreateExpenseForm } from "../gastos/forms";

const dateFormat = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });

export async function ExpensesPanel({ schoolId, month, kind }: { schoolId: string; month?: string; kind?: string }) {
  const period = month ?? monthOf(new Date());
  const tdb = tenantDb(schoolId);
  const [expenses, categories] = await Promise.all([
    tdb.expenses.findMany({
      with: { sportsCategory: { columns: { name: true } } },
      orderBy: [desc(expensesTable.spentOn)],
    }),
    tdb.categories.findMany({
      columns: { id: true, name: true },
      orderBy: [asc(categoriesTable.name)],
    }),
  ]);
  const filtered = expenses.filter((expense) => expense.spentOn.slice(0, 7) === period && (!kind || expense.category === kind));

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container px-4 py-3">
        <p className="text-sm font-semibold">Egresos del mes</p>
        <p className="font-display text-lg font-bold tabular-nums">{formatMoney(sumExpenses(expenses, period))}</p>
      </div>
      <FilterBar
        month={{ key: "mes", defaultValue: period }}
        selects={[{
          key: "tipo", label: "Filtrar por tipo de gasto", allLabel: "Todos los tipos de gasto",
          icon: "finance", options: EXPENSE_CATEGORY_OPTIONS,
        }]}
      />
      <details className="mb-4">
        <summary className="md-button md-filled list-none [&::-webkit-details-marker]:hidden">
          <AddButtonLabel>Nuevo egreso</AddButtonLabel>
        </summary>
        <div className="mt-3 max-w-md rounded-xl border border-outline-variant bg-surface-container/40 p-4">
          <CreateExpenseForm categories={categories.map(({ id, name }) => ({ value: id, label: name }))} />
        </div>
      </details>

      {filtered.length ? (
        <ul className="divide-y divide-outline-variant rounded-xl border border-outline-variant">
          {filtered.map((expense) => (
            <li key={expense.id} className="flex flex-wrap items-start justify-between gap-3 px-3 py-3 sm:px-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{expense.description}</p>
                <p className="mt-1 text-sm text-ink-soft">
                  {EXPENSE_CATEGORY_LABELS[expense.category]} · {dateFormat.format(new Date(`${expense.spentOn}T00:00:00`))}
                  {expense.sportsCategory && ` · ${expense.sportsCategory.name}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold tabular-nums">{formatMoney(expense.amountCents, expense.currency)}</p>
                <form action={deleteExpense}>
                  <input type="hidden" name="id" value={expense.id} />
                  <button type="submit" data-glass-tone="danger" aria-label={`Eliminar gasto ${expense.description}`} className="md-button md-outlined min-h-11 px-2.5 py-1 text-xs">
                    Eliminar
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-outline-variant p-5 text-sm text-ink-soft">
          {kind ? "No hay gastos de ese tipo en este mes." : "No hay gastos registrados en este mes."}
        </p>
      )}
    </>
  );
}
