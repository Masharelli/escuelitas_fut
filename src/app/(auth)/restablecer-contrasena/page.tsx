import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/auth-shell";
import { PrimaryLink } from "@/components/ui";
import { canResetPassword } from "@/lib/password-reset";
import { ResetPasswordForm } from "../password-reset-forms";

export const metadata: Metadata = {
  title: "Restablecer contraseña · Escuelitas Fut",
  robots: { index: false, follow: false },
};

export default async function ResetPasswordPage({ searchParams }: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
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
