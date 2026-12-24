import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, isNotNull, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { passwordResets, users } from "@/db/schema";
import { renderEmail, sendEmail } from "@/lib/email";

export const PASSWORD_RESET_CONFIRMATION = "password_reset_confirmed";

const lifetimeMinutes = 15;
const resendDelay = 2 * 60_000;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function getPasswordResetOrigin() {
  const url = URL.parse(process.env.APP_URL || process.env.AUTH_URL || process.env.NEXTAUTH_URL || "");
  if (!url || url.username || url.password) return null;
  if (url.protocol === "https:") return url.origin;
  if (
    process.env.NODE_ENV === "development" &&
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  ) return url.origin;
  return null;
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function validToken(token: string) {
  return and(
    eq(passwordResets.tokenHash, hashToken(token)),
    gt(passwordResets.expiresAt, sql`clock_timestamp()`),
  );
}

export async function requestPasswordReset(email: string, origin: string) {
  const user = await db.query.users.findFirst({
    columns: { id: true, email: true },
    where: and(eq(users.email, email), isNotNull(users.passwordHash)),
  });
  if (!user) return;

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const requestedAt = new Date();
  const reset = {
    tokenHash,
    requestedAt,
    expiresAt: new Date(requestedAt.getTime() + lifetimeMinutes * 60_000),
  };
  const [issued] = await db.insert(passwordResets)
    .values({ userId: user.id, ...reset })
    .onConflictDoUpdate({
      target: passwordResets.userId,
      set: reset,
      setWhere: lte(passwordResets.requestedAt, new Date(requestedAt.getTime() - resendDelay)),
    })
    .returning({ userId: passwordResets.userId });
  if (!issued) return;

  const link = new URL("/restablecer-contrasena", origin);
  link.searchParams.set("token", token);
  const subject = "Restablece tu contraseña de Escuelitas Fut";
  const body = `Este enlace vence en ${lifetimeMinutes} minutos y se puede usar una sola vez. Si no solicitaste el cambio, ignora este correo.`;
  const sent = await sendEmail({
    to: user.email,
    subject,
    text: `${body}\n\n${link.href}`,
    html: renderEmail(subject, body, link.href, "Restablecer contraseña"),
    signal: AbortSignal.timeout(10_000),
  });
  if (!sent) {
    await db.update(passwordResets)
      .set({ expiresAt: requestedAt })
      .where(eq(passwordResets.tokenHash, tokenHash));
  }
}

export async function canResetPassword(token: string) {
  if (!tokenPattern.test(token)) return false;
  return Boolean(await db.query.passwordResets.findFirst({
    columns: { userId: true },
    where: validToken(token),
  }));
}

export async function resetPassword(token: string, password: string) {
  if (!await canResetPassword(token)) return null;
  const passwordHash = await bcrypt.hash(password, 10);

  return db.transaction(async (tx) => {
    const [consumed] = await tx.delete(passwordResets)
      .where(validToken(token))
      .returning({ userId: passwordResets.userId });
    if (!consumed) return null;

    const [user] = await tx.update(users)
      .set({ passwordHash, sessionVersion: sql`${users.sessionVersion} + 1` })
      .where(eq(users.id, consumed.userId))
      .returning({ email: users.email });
    return user?.email ?? null;
  });
}

export async function notifyPasswordReset(email: string) {
  const subject = "Tu contraseña de Escuelitas Fut cambió";
  const body = "Tu contraseña se actualizó y cerramos las sesiones anteriores. Si no hiciste este cambio, solicita otro enlace desde el inicio de sesión.";
  await sendEmail({
    to: email,
    subject,
    text: body,
    html: renderEmail(subject, body),
    signal: AbortSignal.timeout(10_000),
  });
}
