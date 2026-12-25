import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { mobileRateLimits } from "@/db/schema";
import { MobileApiError } from "@/lib/mobile/http";

export type RateLimitPolicy = {
  scope: string;
  maxAttempts: number;
  windowMs: number;
  blockMs: number;
};

export const LOGIN_IP_POLICY: RateLimitPolicy = {
  scope: "login:ip",
  maxAttempts: 20,
  windowMs: 10 * 60_000,
  blockMs: 5 * 60_000,
};

export const LOGIN_ACCOUNT_POLICY: RateLimitPolicy = {
  scope: "login:account",
  maxAttempts: 8,
  windowMs: 10 * 60_000,
  blockMs: 5 * 60_000,
};

export const REFRESH_IP_POLICY: RateLimitPolicy = {
  scope: "refresh:ip",
  maxAttempts: 40,
  windowMs: 5 * 60_000,
  blockMs: 2 * 60_000,
};

export const LOGOUT_IP_POLICY: RateLimitPolicy = {
  scope: "logout:ip",
  maxAttempts: 40,
  windowMs: 5 * 60_000,
  blockMs: 2 * 60_000,
};

export const REGISTER_IP_POLICY: RateLimitPolicy = {
  scope: "register:ip",
  maxAttempts: 30,
  windowMs: 10 * 60_000,
  blockMs: 5 * 60_000,
};

export const PASSWORD_FORGOT_IP_POLICY: RateLimitPolicy = {
  scope: "password-forgot:ip",
  maxAttempts: 10,
  windowMs: 10 * 60_000,
  blockMs: 5 * 60_000,
};

export const INVITATION_IP_POLICY: RateLimitPolicy = {
  scope: "invitation:ip",
  maxAttempts: 40,
  windowMs: 10 * 60_000,
  blockMs: 5 * 60_000,
};

function rateLimitKey(scope: string, subject: string): string {
  const digest = createHash("sha256")
    .update(`${scope}:${subject.trim().toLowerCase()}`)
    .digest("hex");
  return `${scope}:${digest}`;
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

export async function consumeRateLimit(
  policy: RateLimitPolicy,
  subject: string,
  now = new Date()
): Promise<void> {
  const key = rateLimitKey(policy.scope, subject);

  const result = await db.transaction(async (tx) => {
    // Crear la fila y bloquearla: sin esto, intentos en paralelo leen el mismo
    // contador y superan el límite.
    await tx
      .insert(mobileRateLimits)
      .values({ key, attempts: 0, windowStartsAt: now })
      .onConflictDoNothing();
    const [existing] = await tx
      .select()
      .from(mobileRateLimits)
      .where(eq(mobileRateLimits.key, key))
      .for("update");

    if (existing?.blockedUntil && existing.blockedUntil > now) {
      const retryAfter = Math.max(
        1,
        Math.ceil((existing.blockedUntil.getTime() - now.getTime()) / 1000)
      );
      return { blocked: true as const, retryAfter };
    }

    const expiredWindow =
      !existing ||
      now.getTime() - existing.windowStartsAt.getTime() >= policy.windowMs ||
      Boolean(existing.blockedUntil && existing.blockedUntil <= now);

    const nextAttempts = expiredWindow ? 1 : existing.attempts + 1;
    const windowStartsAt = expiredWindow ? now : existing.windowStartsAt;
    const blockedUntil =
      nextAttempts > policy.maxAttempts
        ? new Date(now.getTime() + policy.blockMs)
        : null;

    await tx
      .insert(mobileRateLimits)
      .values({
        key,
        attempts: nextAttempts,
        windowStartsAt,
        blockedUntil,
      })
      .onConflictDoUpdate({
        target: mobileRateLimits.key,
        set: {
          attempts: nextAttempts,
          windowStartsAt,
          blockedUntil,
        },
      });

    if (blockedUntil) {
      const retryAfter = Math.max(
        1,
        Math.ceil((blockedUntil.getTime() - now.getTime()) / 1000)
      );
      return { blocked: true as const, retryAfter };
    }

    return { blocked: false as const, retryAfter: 0 };
  });

  if (result.blocked) {
    throw new MobileApiError(
      429,
      "RATE_LIMITED",
      "Demasiados intentos. Espera un momento antes de volver a intentarlo.",
      { "Retry-After": String(result.retryAfter) }
    );
  }
}

export async function clearRateLimit(
  policy: RateLimitPolicy,
  subject: string
): Promise<void> {
  const key = rateLimitKey(policy.scope, subject);
  await db.delete(mobileRateLimits).where(eq(mobileRateLimits.key, key));
}
