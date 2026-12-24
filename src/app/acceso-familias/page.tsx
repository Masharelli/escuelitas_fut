import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth-shell";
import { LogoutButton } from "@/components/logout-button";
import { PortalIcon } from "@/components/portal/portal-icon";
import { getFamilyAccount } from "@/lib/guardians";
import { getSchoolBySlug } from "@/lib/tenant-public";
import { FamilySchoolEntry } from "./school-entry";

export default async function FamilyAccessPage({ searchParams }: {
  searchParams: Promise<{ revisar?: string; e?: string }>;
}) {
  const { session, schools } = await getFamilyAccount();
  const { revisar, e } = await searchParams;
  const school = typeof e === "string" && e ? await getSchoolBySlug(e) : null;
  if (school && schools.some((candidate) => candidate.id === school.id)) {
    return (
      <AuthShell title={school.name} subtitle="Abriendo tu portal familiar." topLeft={<LogoutButton />}>
        <FamilySchoolEntry schoolId={school.id} />
      </AuthShell>
    );
  }
  if (!school && schools.length) redirect("/padres");
  const reviewHref = `/acceso-familias?revisar=1${school ? `&e=${encodeURIComponent(school.slug)}` : ""}`;

  return (
    <AuthShell
      title="Vincula tu cuenta familiar"
      subtitle={`Abre la invitación de ${school?.name ?? "tu escuela"} para ver a tus hijos y seguir sus actividades.`}
      topLeft={<LogoutButton />}
      footer={schools.length
        ? <Link href="/padres" className="font-semibold text-pitch hover:underline">Volver a mi portal familiar</Link>
        : <Link href="/onboarding" className="font-semibold text-pitch hover:underline">Administrar o crear una escuela</Link>}
    >
      <div className="space-y-4">
        <div className="flex gap-3 rounded-2xl border border-outline-variant bg-surface-container p-4">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-container text-pitch">
            <PortalIcon icon="kids" size={20} />
          </span>
          <div className="min-w-0 space-y-1">
            <h2 className="font-display text-lg font-extrabold">Busca tu invitación</h2>
            <p className="text-sm text-ink-soft">
              Ábrela desde WhatsApp o correo. Si aún no la tienes, pide a la escuela un enlace por cada hijo.
            </p>
            {session.user.email && (
              <p className="mt-2 text-xs text-ink-soft">Correo de tu cuenta <strong className="block break-words text-ink">{session.user.email}</strong></p>
            )}
          </div>
        </div>
        {revisar === "1" && (
          <p role="status" className="rounded-xl bg-tertiary-container/50 px-3 py-2 text-sm text-on-tertiary-container">
            Tu cuenta aún no está vinculada a {school?.name ?? "una escuela"}.
          </p>
        )}
        <a href={reviewHref} className="md-button md-filled w-full">Revisar mi acceso</a>
      </div>
    </AuthShell>
  );
}
