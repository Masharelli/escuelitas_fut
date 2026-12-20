import Link from "next/link";
import { asc, eq } from "drizzle-orm";

import { discounts as discountsTable, students as studentsTable } from "@/db/schema";
import { requireInstitutionRole, OWNER_ROLES } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import { formatMoney } from "@/lib/billing";
import { AddButtonLabel, Card, EmptyState, PageHeader } from "@/components/ui";
import { PortalIcon } from "@/components/portal/portal-icon";
import { StudentAvatar } from "@/components/student-avatar";
import { FilterBar } from "@/components/filter-bar";
import { CreateDiscountForm } from "../pagos/forms";
import { deleteDiscount, unassignDiscount } from "../pagos/actions";
import { AssignmentForm, ScholarshipDialog } from "./discount-controls";
import { matchesStudent } from "./student-search";

type Student = Pick<typeof studentsTable.$inferSelect, "id" | "firstName" | "lastName">;
type Discount = typeof discountsTable.$inferSelect & {
  students: { id: string; student: Student }[];
};

function studentName({ firstName, lastName }: Student) {
  return `${firstName} ${lastName}`;
}

function discountAmount({ kind, value }: Discount) {
  return kind === "percent" ? `${value}%` : formatMoney(value);
}

export default async function BecasPage({ searchParams }: {
  searchParams: Promise<{ q?: string; filtro?: string; beca?: string }>;
}) {
  const [{ membership }, { q, filtro, beca }] = await Promise.all([
    requireInstitutionRole(OWNER_ROLES),
    searchParams,
  ]);
  const schoolId = membership.schoolId;
  const discounts = await tenantDb(schoolId).discounts.findMany({
    with: { students: { with: { student: { columns: { id: true, firstName: true, lastName: true } } } } },
    orderBy: [asc(discountsTable.name)],
  });

  const query = typeof q === "string" ? q.trim() : "";
  const scope = discounts.find(({ id }) => id === filtro)?.id;
  const results = discounts
    .filter(({ id }) => !scope || id === scope)
    .map((discount) => ({
      discount,
      matches: discount.students.filter(({ student }) => !query || matchesStudent(studentName(student), query)),
    }))
    .filter(({ matches }) => scope || !query || matches.length > 0);
  const selected = results.find(({ discount }) => discount.id === beca) ?? results[0];

  function discountHref(id: string) {
    const search = new URLSearchParams({ beca: id });
    if (scope) search.set("filtro", scope);
    if (query) search.set("q", query);
    return `/admin/becas?${search}`;
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader
        title="Becas"
        subtitle="Crea y asigna descuentos para la mensualidad."
        action={
          <ScholarshipDialog title="Nueva beca o promoción" trigger={<AddButtonLabel>Nueva beca</AddButtonLabel>} className="md-filled">
            <CreateDiscountForm />
          </ScholarshipDialog>
        }
      />
      {discounts.length > 0 && (
        <FilterBar
          search={{ key: "q", placeholder: "Buscar jugador por nombre o apellido…", grouped: true }}
          selects={[{
            key: "filtro",
            label: "Filtrar por beca",
            allLabel: "Todas las becas",
            icon: "trophy",
            options: discounts.map(({ id, name }) => ({ value: id, label: name })),
          }]}
        />
      )}
      {selected ? (
        <>
          <Card padded={false} className="@container overflow-hidden">
            <div className="grid @min-[43rem]:grid-cols-[minmax(13rem,1fr)_minmax(0,2fr)]">
              <nav aria-labelledby="becas-list-title" className="min-w-0 border-b border-outline-variant @min-[43rem]:border-e @min-[43rem]:border-b-0">
                <h2 id="becas-list-title" className="border-b border-outline-variant bg-surface-container px-4 py-3 font-display text-lg font-bold sm:px-5">
                  Becas y promociones
                </h2>
                <ul className="max-h-64 divide-y divide-outline-variant overflow-y-auto overscroll-contain @min-[43rem]:max-h-[34rem]">
                  {results.map(({ discount, matches }) => (
                    <li key={discount.id}>
                      <Link
                        href={discountHref(discount.id)}
                        aria-current={selected.discount.id === discount.id ? "page" : undefined}
                        scroll={false}
                        prefetch={false}
                        className="flex min-h-13 items-start justify-between gap-2 border-s-4 border-transparent px-3 py-3 hover:bg-surface-container focus-visible:-outline-offset-2 aria-[current=page]:border-s-pitch aria-[current=page]:bg-primary-container/65 sm:px-4"
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold">{discount.name}</span>
                          <span className="mt-0.5 block text-xs text-ink-soft">
                            {matches.length} {query
                              ? matches.length === 1 ? "coincidencia" : "coincidencias"
                              : matches.length === 1 ? "alumno" : "alumnos"}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-pitch">{discountAmount(discount)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>

              <DiscountPanel key={selected.discount.id} schoolId={schoolId} discount={selected.discount} assigned={selected.matches} searching={Boolean(query)} />
            </div>
          </Card>
          <p className="mt-4 text-sm text-ink-soft">Si un alumno tiene varias becas, se aplica la que más reduce su mensualidad. Puedes consultar la fecha límite en su ficha.</p>
        </>
      ) : (
        <EmptyState
          icon={<PortalIcon icon="trophy" />}
          title={discounts.length ? "No encontramos jugadores con esos filtros" : "Aún no tienes becas ni promociones"}
          description={discounts.length ? "Busca por otro nombre o apellido." : "Crea una beca para asignar un descuento en la mensualidad."}
        />
      )}
    </div>
  );
}

async function DiscountPanel({ schoolId, discount, assigned, searching }: {
  schoolId: string;
  discount: Discount;
  assigned: Discount["students"];
  searching: boolean;
}) {
  const students = discount.active ? await tenantDb(schoolId).students.findMany({
    where: eq(studentsTable.status, "active"),
    orderBy: [asc(studentsTable.lastName), asc(studentsTable.firstName)],
    columns: { id: true, firstName: true, lastName: true },
  }) : [];
  const assignedIds = new Set(discount.students.map(({ student }) => student.id));
  const available = students.filter(({ id }) => !assignedIds.has(id)).map((student) => ({
    id: student.id, name: studentName(student),
  }));

  return (
    <section aria-labelledby="selected-discount-title" className="min-w-0 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="selected-discount-title" className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">{discount.name}</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            <span className="rounded-lg bg-primary-container px-2.5 py-1 text-sm font-semibold text-on-primary-container">
              {discountAmount(discount)} de descuento
            </span>
            {!discount.active && <span className="rounded-lg bg-surface-container px-2.5 py-1 text-sm text-ink-soft">Inactiva</span>}
          </div>
        </div>
        <ScholarshipDialog title="Editar beca o promoción" trigger="Editar" className="md-outlined min-h-11 px-3 py-2">
          <CreateDiscountForm discount={{ id: discount.id, name: discount.name, kind: discount.kind, value: discount.value }} />
          <form action={deleteDiscount} className="mt-5 border-t border-outline-variant pt-4">
            <input type="hidden" name="id" value={discount.id} />
            <button type="submit" data-glass-tone="danger" className="md-button md-outlined min-h-11">Eliminar beca</button>
          </form>
        </ScholarshipDialog>
      </header>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-container px-3 py-2 sm:px-4">
        <h3 className="font-display text-lg font-bold">Alumnos asignados</h3>
        {discount.active && (
          <ScholarshipDialog title={`Asignar ${discount.name}`} trigger="Asignar alumnos" className="md-tonal min-h-11 px-3 py-2">
            <AssignmentForm discountId={discount.id} students={available} />
          </ScholarshipDialog>
        )}
      </div>
      {assigned.length > 0 ? (
        <ul className="divide-y divide-outline-variant">
          {assigned.map(({ id, student }) => (
            <li key={id} className="flex min-w-0 items-center justify-between gap-3 px-1 py-2.5 sm:px-3">
              <Link href={`/admin/alumnos/${student.id}`} className="flex min-w-0 items-center gap-3 font-medium hover:text-pitch">
                <StudentAvatar name={student.firstName} surname={student.lastName} photoUrl={null} />
                <span>{studentName(student)}</span>
              </Link>
              <form action={unassignDiscount} className="shrink-0">
                <input type="hidden" name="id" value={id} />
                <button type="submit" data-plain aria-label={`Quitar a ${studentName(student)}`} className="min-h-11 cursor-pointer rounded-lg px-2 text-sm font-semibold text-red-700 hover:bg-red-50">
                  Quitar
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-2 py-5 text-sm text-ink-soft">
          {searching ? "No hay alumnos asignados con ese nombre." : "Aún no hay alumnos asignados a esta beca."}
        </p>
      )}
    </section>
  );
}
