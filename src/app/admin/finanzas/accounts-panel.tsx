import Link from "next/link";
import { and, asc, eq, ilike, inArray, or, sql } from "drizzle-orm";

import { FilterBar } from "@/components/filter-bar";
import { StudentAvatar } from "@/components/student-avatar";
import { charges as chargesTable, students as studentsTable } from "@/db/schema";
import { formatMoney } from "@/lib/billing";
import { tenantDb } from "@/lib/tenant-db";

export async function AccountsPanel({ schoolId, query }: { schoolId: string; query: string }) {
  const tdb = tenantDb(schoolId);
  const like = `%${query}%`;
  const students = query ? await tdb.students.findMany({
    where: or(
      ilike(studentsTable.firstName, like),
      ilike(studentsTable.lastName, like),
      sql`(${studentsTable.firstName} || ' ' || ${studentsTable.lastName}) ilike ${like}`,
    ),
    columns: { id: true, firstName: true, lastName: true },
    orderBy: [asc(studentsTable.lastName), asc(studentsTable.firstName)],
    limit: 12,
  }) : [];
  const charges = students.length ? await tdb.charges.findMany({
    where: and(
      eq(chargesTable.status, "pending"),
      inArray(chargesTable.studentId, students.map(({ id }) => id)),
    ),
    columns: { studentId: true, amountCents: true },
  }) : [];
  const balances = new Map<string, number>();
  for (const { studentId, amountCents } of charges) {
    balances.set(studentId, (balances.get(studentId) ?? 0) + amountCents);
  }

  return (
    <>
      <FilterBar search={{ key: "q", placeholder: "Buscar por nombre o apellido…" }} />
      {students.length ? (
        <ul className="divide-y divide-outline-variant rounded-xl border border-outline-variant">
          {students.map(({ id, firstName, lastName }) => {
            const pending = balances.get(id) ?? 0;
            return (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-4">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <StudentAvatar name={firstName} surname={lastName} photoUrl={null} />
                  <div className="min-w-0">
                    <p className="font-semibold">{firstName} {lastName}</p>
                    <p className={`mt-1 text-sm ${pending ? "text-on-tertiary-container" : "text-pitch"}`}>
                      {pending ? `Pendiente · ${formatMoney(pending)}` : "Sin adeudos"}
                    </p>
                  </div>
                </div>
                <Link href={`/admin/finanzas/${id}`} className="md-button md-outlined min-h-11 px-3 py-1.5">
                  Ver estado
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-outline-variant px-4 py-5 text-sm text-ink-soft">
          {query ? `Sin alumnos que coincidan con “${query}”.` : "Escribe el nombre o apellido de un alumno para consultar su estado de cuenta."}
        </p>
      )}
    </>
  );
}
