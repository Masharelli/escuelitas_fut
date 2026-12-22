import Link from "next/link";
import { asc, eq } from "drizzle-orm";

import { PageHeader } from "@/components/ui";
import { db } from "@/db";
import { teams } from "@/db/schema";
import { OWNER_ROLES, requireInstitutionRole } from "@/lib/tenant";
import { ActiveStaff } from "./active-staff";
import { StaffInviteDialog } from "./invite-form";
import { StaffInvitations } from "./staff-invitations";

const views = [
  { key: "accesos", label: "Accesos activos", href: "/admin/usuarios" },
  { key: "invitaciones", label: "Invitaciones", href: "/admin/usuarios?vista=invitaciones" },
] as const;

export default async function UsuariosPage({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string | string[]; q?: string | string[]; rol?: string | string[]; usuario?: string | string[] }>;
}) {
  const [{ membership }, params] = await Promise.all([
    requireInstitutionRole(OWNER_ROLES),
    searchParams,
  ]);
  const schoolId = membership.schoolId;
  const schoolTeams = await db.query.teams.findMany({
    where: eq(teams.schoolId, schoolId),
    columns: { id: true, name: true },
    orderBy: [asc(teams.name)],
  });
  const view = params.vista === "invitaciones" ? "invitaciones" : "accesos";

  return (
    <div className="mx-auto w-full max-w-[80rem]">
      <PageHeader
        title={<span className="sm:text-5xl">Usuarios y permisos</span>}
        subtitle="Administra el acceso del personal de tu escuela."
        action={<StaffInviteDialog teams={schoolTeams} />}
      />
      <nav aria-label="Vistas de usuarios" className="mb-5 flex flex-wrap gap-x-4 border-b border-outline-variant sm:mb-6 sm:gap-x-6">
        {views.map(({ key, label, href }) => (
          <Link
            key={key}
            href={href}
            scroll={false}
            prefetch={false}
            aria-current={view === key ? "page" : undefined}
            className="inline-flex min-h-11 items-center border-b-3 border-transparent px-2 py-2.5 text-sm font-semibold text-ink-soft transition-colors hover:text-pitch aria-[current=page]:border-pitch aria-[current=page]:text-pitch sm:px-3 sm:text-base"
          >
            {label}
          </Link>
        ))}
      </nav>
      {view === "invitaciones" ? (
        <StaffInvitations schoolId={schoolId} />
      ) : (
        <ActiveStaff
          schoolId={schoolId}
          query={typeof params.q === "string" ? params.q.trim() : ""}
          role={params.rol === "admin" || params.rol === "coach" ? params.rol : undefined}
          selectedId={typeof params.usuario === "string" ? params.usuario : undefined}
        />
      )}
    </div>
  );
}
