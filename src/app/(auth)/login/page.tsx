import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { AuthShell } from "@/components/auth-shell";
import { TenantTheme } from "@/components/brand/tenant-theme";
import { getSchoolBySlug } from "@/lib/tenant-public";
import { LoginForm } from "./login-form";

/** Sólo conserva rutas internas para el redirect tras iniciar sesión. */
function safeNext(value?: string): string | undefined {
  return value && value.startsWith("/") && !value.startsWith("//")
    ? value
    : undefined;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; e?: string }>;
}) {
  const { next, e } = await searchParams;
  const school = typeof e === "string" && e ? await getSchoolBySlug(e) : null;
  const target = (typeof next === "string" ? safeNext(next) : undefined)
    ?? (school ? `/acceso-familias?e=${encodeURIComponent(school.slug)}` : undefined);
  const targetPath = target?.split(/[?#]/, 1)[0];
  const familyLogin = targetPath === "/padres" || targetPath?.startsWith("/padres/") || targetPath === "/acceso-familias";
  if ((await auth())?.user?.id) redirect(familyLogin && target ? target : "/");

  // Preserva el contexto (a dónde ir + de qué escuela) al cambiar a registro.
  const qs = new URLSearchParams();
  if (target) qs.set("next", target);
  if (school) qs.set("e", school.slug);
  const registroHref = `/registro${qs.size ? `?${qs}` : ""}`;

  return (
    <TenantTheme primaryColor={school?.primaryColor}>
      <AuthShell
        title={familyLogin ? "Portal de padres" : "Iniciar sesión"}
        subtitle={
          school
            ? `Entra a ${school.name}.`
            : familyLogin ? "Usa la cuenta con la que aceptaste la invitación de tu escuela." : "Entra para administrar tu escuela o seguir a tus hijos."
        }
        backHref={school ? `/e/${school.slug}` : "/"}
        backLabel={school ? school.name : "Inicio"}
        brand={school ? { name: school.name, logoUrl: school.logoUrl } : undefined}
        footer={
          <>
            ¿No tienes cuenta?{" "}
            <Link
              href={registroHref}
              className="font-semibold text-pitch hover:text-pitch-deep"
            >
              Crea una
            </Link>
          </>
        }
      >
        <LoginForm next={target} />
        {!school && !target && (
          <Link href="/login?next=%2Fpadres" className="mt-4 block text-center text-sm font-semibold text-pitch hover:underline">
            Entrar al portal de padres
          </Link>
        )}
      </AuthShell>
    </TenantTheme>
  );
}
