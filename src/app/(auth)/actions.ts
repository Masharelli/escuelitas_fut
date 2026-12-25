"use server";

import { AuthError } from "next-auth";

import { signIn } from "@/auth";
import { createPasswordUser, registerInputSchema } from "@/lib/credentials";
import { safeNext } from "@/lib/safe-next";

export type ActionState = { error?: string } | undefined;

export async function registerUser(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const parsed = registerInputSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  if (!(await createPasswordUser(parsed.data))) {
    return { error: "Ya existe una cuenta con este correo" };
  }

  // Inicia sesión automáticamente tras registrarse. Por defecto la página de
  // inicio decide a dónde llevarlo; si viene de una invitación, vuelve a ella.
  await signIn("credentials", {
    email: parsed.data.email,
    password: parsed.data.password,
    redirectTo: safeNext(formData.get("next")),
  });
}

export async function authenticate(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  try {
    await signIn("credentials", {
      email: String(formData.get("email") ?? "").toLowerCase(),
      password: formData.get("password"),
      redirectTo: safeNext(formData.get("next")),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "Correo o contraseña incorrectos" };
    }
    throw error;
  }
}
