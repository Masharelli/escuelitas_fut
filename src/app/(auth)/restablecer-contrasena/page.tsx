import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { AuthShell } from "@/components/auth-shell";
import { PrimaryLink } from "@/components/ui";
import { canResetPassword, PASSWORD_RESET_CONFIRMATION } from "@/lib/password-reset";
import { ResetPasswordForm } from "../password-reset-forms";

export const metadata: Metadata = {
  title: "Restablecer contraseña · Escuelitas Fut",
  robots: { index: false, follow: false },
};

export default async function ResetPasswordPage({ searchParams }: {
  searchParams: Promise<{ token?: string | string[]; confirmada?: string }>;
}) {
  const { token, confirmada } = await searchParams;
  if (confirmada === "1" && (await cookies()).get(PASSWORD_RESET_CONFIRMATION)?.value === "1") {
    return (
      <AuthShell
        title="Contraseña actualizada"
        subtitle="Ya puedes iniciar sesión con tu nueva contraseña."
      >
        <div className="flex flex-wrap items-center gap-4">
          <span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-chalk text-2xl font-bold text-pitch">
            ✓
          </span>
          <PrimaryLink href="/login">Iniciar sesión</PrimaryLink>
        </div>
      </AuthShell>
    );
  }
  const validToken = typeof token === "string" && await canResetPassword(token) ? token : null;

  return (
    <AuthShell
      title="Restablecer contraseña"
      backHref="/login"
      backLabel="Iniciar sesión"
      footer={validToken && (
        <Link href="/recuperar-contrasena" className="font-semibold text-pitch hover:underline">
          Solicitar otro enlace
        </Link>
      )}
    >
      {validToken ? <ResetPasswordForm token={validToken} /> : (
        <div className="space-y-4">
          <p className="text-sm text-ink-soft">Este enlace ya no es válido.</p>
          <PrimaryLink href="/recuperar-contrasena">Solicitar otro enlace</PrimaryLink>
        </div>
      )}
    </AuthShell>
  );
}
