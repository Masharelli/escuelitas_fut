import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { users } from "@/db/schema";
import { newPasswordSchema } from "@/lib/password";

// Auth.js añade campos internos (csrfToken, callbackUrl, redirect) al invocar authorize(raw).
export const credentialsInputSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

// La API móvil aplica OpenAPI `additionalProperties: false`.
export const strictCredentialsInputSchema = credentialsInputSchema.strict();

export const registerInputSchema = z.object({
  name: z.string().trim().min(2, "Escribe tu nombre").max(120, "El nombre es demasiado largo"),
  email: z.string().trim().toLowerCase().pipe(z.email("Correo inválido")),
  password: newPasswordSchema,
});

// Hash señuelo de costo 10, distinto en cada arranque, para equilibrar tiempos
// cuando el correo no existe o no tiene contraseña.
const decoyHash = bcrypt.hash(randomUUID(), 10);

export type VerifiedPasswordUser = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  emailVerified: Date | null;
  sessionVersion: number;
};

/**
 * Verifica correo y contraseña leyendo hash y `sessionVersion` juntos, y vuelve
 * a comprobar `sessionVersion` tras `bcrypt.compare` para que un restablecimiento
 * simultáneo nunca emita una sesión válida con la contraseña anterior.
 */
export async function verifyPasswordCredentials(
  rawEmail: string,
  password: string
): Promise<VerifiedPasswordUser | null> {
  const email = rawEmail.trim().toLowerCase();
  if (!email || !password || bcrypt.truncates(password)) {
    await bcrypt.compare("invalid", await decoyHash);
    return null;
  }

  const user = await db.query.users.findFirst({
    columns: {
      id: true,
      name: true,
      email: true,
      image: true,
      emailVerified: true,
      passwordHash: true,
      sessionVersion: true,
    },
    where: eq(users.email, email),
  });

  if (!user?.passwordHash) {
    await bcrypt.compare(password, await decoyHash);
    return null;
  }

  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches) return null;

  const current = await db.query.users.findFirst({
    columns: { sessionVersion: true },
    where: eq(users.id, user.id),
  });
  if (!current || current.sessionVersion !== user.sessionVersion) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    emailVerified: user.emailVerified,
    sessionVersion: user.sessionVersion,
  };
}

/** Crea la cuenta con contraseña, o devuelve null si el correo ya está en uso. */
export async function createPasswordUser(input: z.output<typeof registerInputSchema>) {
  const passwordHash = await bcrypt.hash(input.password, 10);
  const [user] = await db.insert(users)
    .values({ name: input.name, email: input.email, passwordHash })
    .onConflictDoNothing()
    .returning({ id: users.id, sessionVersion: users.sessionVersion });
  return user ?? null;
}
