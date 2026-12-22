import Link from "next/link";
import { and, asc, eq, inArray } from "drizzle-orm";

import { FilterBar } from "@/components/filter-bar";
import { PortalIcon, type NavIcon } from "@/components/portal/portal-icon";
import { Card, EmptyState } from "@/components/ui";
import { db } from "@/db";
import { coachTeams, memberships, teams } from "@/db/schema";
import { hasCoachAccess } from "@/lib/tenant";
import { grantStaffAdministration, removeStaffAccess } from "./actions";

type StaffRole = "admin" | "coach";
type Staff = Pick<typeof memberships.$inferSelect, "id" | "userId" | "role" | "alsoCoach"> & {
  user: { name: string | null; email: string };
};

const roleOptions = [
  { value: "admin", label: "Administrador" },
  { value: "coach", label: "Entrenador" },
];
const roleFilter = {
  key: "rol",
  label: "Filtrar por rol",
  allLabel: "Todos los roles",
  icon: "teams" as const,
  options: roleOptions,
};

export async function ActiveStaff({ schoolId, query, role, selectedId }: {
  schoolId: string;
  query: string;
  role?: StaffRole;
  selectedId?: string;
}) {
  const staff = await db.query.memberships.findMany({
    where: and(eq(memberships.schoolId, schoolId), inArray(memberships.role, ["admin", "coach"])),
    columns: { id: true, userId: true, role: true, alsoCoach: true },
    with: { user: { columns: { name: true, email: true } } },
    orderBy: [asc(memberships.createdAt), asc(memberships.id)],
  });
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const results = staff.filter((person) => {
    const identity = normalize(`${person.user.name ?? ""} ${person.user.email}`);
    return (!role || (role === "admin" ? person.role === "admin" : hasCoachAccess(person))) &&
      words.every((word) => identity.includes(word));
  });
  const selected = results.find(({ id }) => id === selectedId) ?? results[0];

  function personHref(id: string) {
    const params = new URLSearchParams({ usuario: id });
    if (query) params.set("q", query);
    if (role) params.set("rol", role);
    return `/admin/usuarios?${params}#permisos-usuario`;
  }

  return (
    <>
      {staff.length > 0 && (
        <FilterBar separated search={{ key: "q", placeholder: "Buscar por nombre o correo", grouped: true }} selects={[roleFilter]} />
      )}
      {selected ? (
        <Card padded={false} className="@container">
          <div className="grid @min-[45rem]:grid-cols-[minmax(13rem,3fr)_minmax(0,5fr)]">
            <nav aria-labelledby="personal-titulo" className="min-w-0 border-b border-outline-variant @min-[45rem]:border-e @min-[45rem]:border-b-0">
              <h2 id="personal-titulo" className="px-4 pt-4 pb-2 font-display text-xl font-extrabold sm:px-5 sm:pt-5 sm:text-2xl">
                Personal de la escuela
              </h2>
              <ul className="max-h-[25rem] space-y-1 overflow-y-auto overscroll-contain p-3 sm:p-4 @min-[45rem]:max-h-[35rem]">
                {results.map((person) => (
                  <li key={person.id}>
                    <Link
                      href={personHref(person.id)}
                      aria-current={selected.id === person.id ? "true" : undefined}
                      prefetch={false}
                      className="flex min-h-16 items-center gap-3 rounded-xl border border-outline-variant px-3 py-2.5 transition-colors hover:bg-surface-container aria-[current=true]:bg-primary-container/65 aria-[current=true]:shadow-[inset_3px_0_0_var(--color-pitch)]"
                    >
                      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-container font-display text-base font-extrabold text-on-primary-container">
                        {personName(person).slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 wrap-anywhere">
                        <span className="block font-semibold">{personName(person)}</span>
                        <span className="block text-sm text-ink-soft">{person.user.email}</span>
                        <span className="block text-xs text-ink-soft">{roleLabel(person)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <StaffPermissions schoolId={schoolId} person={selected} />
          </div>
        </Card>
      ) : (
        <EmptyState
          icon={<PortalIcon icon="teams" />}
          title={staff.length ? "No encontramos personal con esos filtros" : "Aún no hay accesos activos"}
          description={staff.length ? "Prueba con otro nombre, correo o rol." : "Invita administradores o entrenadores para que puedan acceder a tu escuela."}
        />
      )}
    </>
  );
}

async function StaffPermissions({ schoolId, person }: { schoolId: string; person: Staff }) {
  const admin = person.role === "admin";
  const coach = hasCoachAccess(person);
  const bothRoles = admin && coach;
  const assignedTeams = coach ? await db
    .select({ id: teams.id, name: teams.name })
    .from(coachTeams)
    .innerJoin(teams, and(eq(teams.id, coachTeams.teamId), eq(teams.schoolId, schoolId)))
    .where(and(eq(coachTeams.schoolId, schoolId), eq(coachTeams.userId, person.userId)))
    .orderBy(asc(teams.name)) : [];

  return (
    <section
      id="permisos-usuario"
      aria-labelledby="nombre-usuario"
      tabIndex={-1}
      className="min-w-0 scroll-mt-4 p-4 outline-none sm:p-5 @min-[45rem]:scroll-mt-64 @min-[60rem]:p-6"
    >
      <h2 id="nombre-usuario" className="font-display text-2xl leading-tight font-extrabold wrap-anywhere sm:text-3xl @min-[60rem]:text-4xl">
        {personName(person)}
      </h2>
      <p className="mt-1 text-sm text-ink-soft wrap-anywhere sm:text-base">{person.user.email}</p>

      <h3 className="mt-5 mb-3 font-display text-lg font-bold sm:mt-6 sm:text-xl">Permisos asignados</h3>
      <div className="space-y-3">
        {admin && (
          <PermissionCard
            title="Administración"
            scope="Operación de toda la escuela"
            icon="teams"
            action={<RemoveAccess person={person} role="admin" label={bothRoles ? "Retirar administración" : "Retirar acceso"} />}
          >
            <p className="text-sm text-ink-soft">Alumnos, equipos, asistencias, pagos manuales y gastos.</p>
          </PermissionCard>
        )}
        {coach && (
          <PermissionCard
            title="Entrenador"
            scope="Solo sus equipos asignados"
            icon="attendance"
            action={<RemoveAccess person={person} role="coach" label={bothRoles ? "Retirar acceso de entrenador" : "Retirar acceso"} />}
          >
            {assignedTeams.length ? (
              <ul aria-label="Equipos asignados" className="flex flex-wrap gap-2">
                {assignedTeams.map(({ id, name }) => (
                  <li key={id} className="max-w-full rounded-full bg-primary-container px-2.5 py-1 text-xs font-semibold text-on-primary-container wrap-anywhere">{name}</li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-soft">Sin equipo asignado</p>}
          </PermissionCard>
        )}
      </div>
      {!admin && coach && (
        <form action={grantStaffAdministration} className="mt-4">
          <input type="hidden" name="id" value={person.id} />
          <button type="submit" className="md-button md-outlined">Dar acceso de administrador</button>
        </form>
      )}
    </section>
  );
}

function PermissionCard({ title, scope, icon, children, action }: {
  title: string;
  scope: string;
  icon: NavIcon;
  children: React.ReactNode;
  action: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="rounded-xl border border-outline-variant bg-surface p-3 sm:p-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-container text-pitch sm:size-11">
          <PortalIcon icon={icon} size={22} />
        </span>
        <div className="min-w-0 flex-[1_1_11rem]">
          <h4 className="font-display text-lg font-extrabold sm:text-xl">{title}</h4>
          <p className="text-sm text-ink-soft">{scope}</p>
          <div className="mt-2">{children}</div>
        </div>
        {action}
      </div>
    </section>
  );
}

function RemoveAccess({ person, role, label }: { person: Staff; role: StaffRole; label: string }) {
  return (
    <form action={removeStaffAccess} className="max-w-full">
      <input type="hidden" name="id" value={person.id} />
      <input type="hidden" name="role" value={role} />
      <button
        type="submit"
        data-plain
        aria-label={`${label} de ${person.user.email}`}
        className="min-h-11 max-w-full rounded-lg px-2.5 py-2 text-start text-sm font-semibold text-red-700 hover:bg-red-50"
      >
        {label}
      </button>
    </form>
  );
}

function personName(person: Staff) {
  return person.user.name?.trim() || person.user.email;
}

function roleLabel(person: Staff) {
  if (person.role !== "admin") return "Entrenador";
  return hasCoachAccess(person) ? "Administrador y entrenador" : "Administrador";
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}
