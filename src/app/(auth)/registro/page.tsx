import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AuthShell } from "@/components/auth-shell";
import { InstitutionTrialTerms } from "@/components/institution-trial-terms";
import { TenantTheme } from "@/components/brand/tenant-theme";
import { safeNext } from "@/lib/safe-next";
import { getSchoolBySlug } from "@/lib/tenant-public";
import { RegistroForm } from "./registro-form";

export default async function RegistroPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; e?: string }>;
}) {
  if ((await auth())?.user?.id) redirect("/");
  const { next, e } = await searchParams;
  const school = e ? await getSchoolBySlug(e) : null;
  const requestedPath = safeNext(next ?? null);
  const target = requestedPath === "/" ? (school ? `/acceso-familias?e=${encodeURIComponent(school.slug)}` : undefined) : requestedPath;
  const destination = target ?? "/onboarding";
  const institutional = !school && destination === "/onboarding";

  // Preserva el contexto (a dónde ir + de qué escuela) al cambiar a login.
  const qs = new URLSearchParams();
  if (target) qs.set("next", target);
  if (school) qs.set("e", school.slug);
  const loginHref = `/login${qs.size ? `?${qs}` : ""}`;

  return (
    <TenantTheme primaryColor={school?.primaryColor}>
      <AuthShell
        title="Crear cuenta"
        subtitle={
          school
            ? `Regístrate para seguir a tus hijos en ${school.name}.`
            : institutional ? "Crea la cuenta para administrar tu escuela de fútbol." : "Crea tu cuenta para continuar con tu acceso."
        }
        backHref={school ? `/e/${school.slug}` : "/"}
        backLabel={school ? school.name : "Inicio"}
        brand={school ? { name: school.name, logoUrl: school.logoUrl } : undefined}
        footer={
          <>
            ¿Ya tienes cuenta?{" "}
            <Link
              href={loginHref}
              className="font-semibold text-pitch hover:text-pitch-deep"
            >
              Inicia sesión
            </Link>
          </>
        }
      >
        <div className="space-y-4">
          {institutional ? <InstitutionTrialTerms /> : null}
          <RegistroForm next={destination} />
        </div>
      </AuthShell>
    </TenantTheme>
  );
}
