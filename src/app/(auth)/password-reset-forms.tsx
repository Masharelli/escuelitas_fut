"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/submit-button";
import { TextField } from "@/components/text-field";
import { requestReset, saveNewPassword } from "./password-reset-actions";

function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      {message}
    </p>
  );
}

export function RequestResetForm() {
  const [state, action] = useActionState(requestReset, undefined);
  if (state?.sent) {
    return (
      <p role="status" className="rounded-lg bg-chalk px-3 py-2 text-sm text-ink">
        Si hay una cuenta con ese correo que usa contraseña, recibirás un enlace.
        Revisa también tu carpeta de correo no deseado.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <TextField label="Correo" name="email" type="email" autoComplete="email" />
      <FormError message={state?.error} />
      <SubmitButton>Enviar enlace</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState(saveNewPassword, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <TextField
        label="Nueva contraseña"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="Usa al menos 8 caracteres."
      />
      <TextField label="Confirma tu contraseña" name="confirmPassword" type="password" autoComplete="new-password" />
      <FormError message={state?.error} />
      <SubmitButton>Guardar contraseña</SubmitButton>
    </form>
  );
}
