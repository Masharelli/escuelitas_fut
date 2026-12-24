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
  searchParams: Promise<{ next?: string; e?: string; restablecida?: string }>;
}) {
  if ((await auth())?.user?.id) redirect("/");
  const { next, e, restablecida } = await searchParams;
  const school = e ? await getSchoolBySlug(e) : null;
  const target = safeNext(next) ?? (school ? "/padres" : undefined);

  // Preserva el contexto (a dónde ir + de qué escuela) al cambiar a registro.
  const qs = new URLSearchParams();
  if (target) qs.set("next", target);
  if (school) qs.set("e", school.slug);
  const registroHref = `/registro${qs.size ? `?${qs}` : ""}`;

  return (
    <TenantTheme primaryColor={school?.primaryColor}>
      <AuthShell
        title="Iniciar sesión"
        subtitle={
          school
            ? `Entra a ${school.name}.`
            : "Entra para administrar tu escuela o seguir a tus hijos."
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
        {restablecida === "1" && (
          <p role="status" className="mb-4 rounded-lg bg-chalk px-3 py-2 text-sm text-ink">
            Contraseña actualizada. Inicia sesión con tu nueva contraseña.
          </p>
        )}
        <LoginForm next={target} />
      </AuthShell>
    </TenantTheme>
  );
}
