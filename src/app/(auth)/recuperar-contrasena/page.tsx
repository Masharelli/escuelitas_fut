import type { Metadata } from "next";

import { AuthShell } from "@/components/auth-shell";
import { RequestResetForm } from "../password-reset-forms";

export const metadata: Metadata = { title: "Recuperar contraseña · Escuelitas Fut" };

export default function RequestResetPage() {
  return (
    <AuthShell
      title="Recuperar contraseña"
      subtitle="Escribe el correo de tu cuenta para recibir un enlace y elegir una contraseña nueva."
      backHref="/login"
      backLabel="Iniciar sesión"
    >
      <RequestResetForm />
    </AuthShell>
  );
}
