import Link from "next/link";
import { and, desc, eq, lt, or } from "drizzle-orm";

import { Card, PageHeader, SecondaryLink } from "@/components/ui";
import { db } from "@/db";
import { activityLog } from "@/db/schema";
import { OWNER_ROLES, requireInstitutionRole } from "@/lib/tenant";

const roles: Record<string, string> = {
  owner: "Dueño",
  admin: "Administrador",
  coach: "Profesor",
  parent: "Tutor",
  scorekeeper: "Estadístico del partido",
};

const statuses: Record<string, string> = {
  started: "Iniciada",
  completed: "Procesada",
  failed: "Con error",
  rejected: "Datos rechazados",
};

const dateFormat = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "America/Mexico_City",
});

export default async function HistorialPage({ searchParams }: {
  searchParams: Promise<{ antes?: string; id?: string }>;
}) {
  const [{ membership }, { antes, id }] = await Promise.all([
    requireInstitutionRole(OWNER_ROLES),
    searchParams,
  ]);
  const before = typeof antes === "string" ? new Date(antes) : undefined;
  const cursor = before && typeof id === "string" && !Number.isNaN(before.getTime())
    ? or(lt(activityLog.createdAt, before), and(eq(activityLog.createdAt, before), lt(activityLog.id, id)))
    : undefined;
  const rows = await db.query.activityLog.findMany({
    where: and(eq(activityLog.schoolId, membership.schoolId), cursor),
    orderBy: [desc(activityLog.createdAt), desc(activityLog.id)],
    limit: 101,
  });
  const visible = rows.slice(0, 100);
  const last = visible.at(-1);
  const next = rows.length > 100 && last
    ? new URLSearchParams({ antes: last.createdAt.toISOString(), id: last.id })
    : null;

  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader
        title="Historial de actividad"
        subtitle="Consulta quién registró un pago, un egreso o un cambio operativo y cuándo lo hizo."
        action={<SecondaryLink href="/admin/escuela">Volver a Escuela</SecondaryLink>}
      />
      {visible.length ? (
        <Card padded={false}>
          <ul className="divide-y divide-outline-variant">
            {visible.map((row) => (
              <li key={row.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">{row.action}</p>
                  <span className="rounded-lg bg-surface-container px-2 py-1 text-xs font-medium text-ink-soft">
                    {statuses[row.status] ?? row.status}
                  </span>
                </div>
                <p className="mt-1 text-sm text-ink-soft">
                  {row.actorName ?? row.actorId} · {roles[row.actorRole] ?? row.actorRole} · {dateFormat.format(row.createdAt)}
                </p>
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer font-medium text-pitch">Ver datos de la operación</summary>
                  <dl className="mt-2 space-y-1">
                    {Object.entries(row.details).map(([key, values]) => (
                      <div key={key}>
                        <dt className="font-medium">{key}</dt>
                        <dd className="text-ink-soft">{values.join(", ")}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </li>
            ))}
          </ul>
        </Card>
      ) : <p className="rounded-xl border border-dashed border-outline-variant p-5 text-sm text-ink-soft">Todavía no hay actividad registrada.</p>}
      {next && (
        <Link href={`/admin/escuela/historial?${next}`} className="md-button md-outlined mt-5">
          Ver actividad anterior
        </Link>
      )}
    </div>
  );
}
