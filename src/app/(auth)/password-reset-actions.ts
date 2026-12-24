"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { emailEnabled } from "@/lib/email";
import { newPasswordSchema } from "@/lib/password";
import {
  getPasswordResetOrigin,
  notifyPasswordReset,
  PASSWORD_RESET_CONFIRMATION,
  requestPasswordReset,
  resetPassword,
} from "@/lib/password-reset";

type RecoveryState = { error?: string; sent?: boolean } | undefined;

export async function requestReset(
  _prev: RecoveryState,
  formData: FormData,
): Promise<RecoveryState> {
  const email = z.string().trim().toLowerCase().pipe(z.email()).safeParse(formData.get("email"));
  if (!email.success) return { error: "Escribe un correo válido." };

  const origin = getPasswordResetOrigin();
  if (!origin || !emailEnabled()) {
    return { error: "La recuperación por correo no está disponible en este momento." };
  }

  after(() => requestPasswordReset(email.data, origin));
  return { sent: true };
}

export async function saveNewPassword(
  _prev: RecoveryState,
  formData: FormData,
): Promise<RecoveryState> {
  const token = formData.get("token");
  if (typeof token !== "string") return { error: "El enlace ya no es válido. Solicita uno nuevo." };

  const password = newPasswordSchema.safeParse(formData.get("password"));
  if (!password.success) return { error: password.error.issues[0].message };
  if (password.data !== formData.get("confirmPassword")) {
    return { error: "Las contraseñas deben coincidir." };
  }

  const email = await resetPassword(token, password.data);
  if (!email) return { error: "El enlace ya no es válido. Solicita uno nuevo." };

  (await cookies()).set(PASSWORD_RESET_CONFIRMATION, "1", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/restablecer-contrasena",
    maxAge: 5 * 60,
  });
  after(() => notifyPasswordReset(email));
  redirect("/restablecer-contrasena?confirmada=1");
}
