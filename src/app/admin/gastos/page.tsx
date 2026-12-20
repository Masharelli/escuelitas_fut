import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";

import { Card, PageHeader } from "@/components/ui";
import { categories as categoriesTable } from "@/db/schema";
import { isBillingPeriod } from "@/lib/billing-rules";
import { ADMIN_ROLES, requireInstitutionRole } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import { CreateExpenseForm } from "./forms";

export default async function GastosPage({ searchParams }: {
  searchParams: Promise<{ mes?: string; tipo?: string }>;
}) {
  const [{ membership }, { mes, tipo }] = await Promise.all([
    requireInstitutionRole(ADMIN_ROLES),
    searchParams,
  ]);

  if (membership.role === "owner") {
    const query = new URLSearchParams({ vista: "egresos" });
    if (isBillingPeriod(mes)) query.set("mes", mes);
    if (typeof tipo === "string" && tipo) query.set("tipo", tipo);
    redirect(`/admin/finanzas?${query}`);
  }

  const categories = await tenantDb(membership.schoolId).categories.findMany({
    columns: { id: true, name: true },
    orderBy: [asc(categoriesTable.name)],
  });
  return (
    <div className="mx-auto w-full max-w-xl">
      <PageHeader eyebrow="Operación" title="Registrar gasto" subtitle="Registra el concepto, monto y fecha del gasto. El dueño revisará el movimiento." />
      <Card>
        <CreateExpenseForm categories={categories.map(({ id, name }) => ({ value: id, label: name }))} />
      </Card>
    </div>
  );
}
