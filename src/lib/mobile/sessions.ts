import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, isNull, lt } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import {
  mobileSessionFamilies,
  mobileSessionTokens,
  users,
} from "@/db/schema";
import { claimStudentsByEmail } from "@/lib/guardians";
import { MobileApiError } from "@/lib/mobile/http";

export const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PRUNE_GRACE_MS = 24 * 60 * 60 * 1000;

export const refreshBodySchema = z
  .object({
    refreshToken: z.string().min(1),
  })
  .strict();

export type IssuedMobileSession = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
};

export type MobileActor = {
  userId: string;
  displayName: string | null;
  email: string;
  sessionVersion: number;
  familyId: string;
};

function generateOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Crea una nueva familia de sesión móvil y su primer par de tokens opacos.
 * Revalida `sessionVersion` con bloqueo de fila para impedir condiciones de
 * carrera frente a un cambio/restablecimiento de contraseña simultáneo.
 */
export async function issueMobileSession(
  userId: string,
  expectedSessionVersion: number,
  now = new Date()
): Promise<IssuedMobileSession | null> {
  const accessToken = generateOpaqueToken();
  const refreshToken = generateOpaqueToken();
  const accessTokenHash = hashOpaqueToken(accessToken);
  const refreshTokenHash = hashOpaqueToken(refreshToken);
  const accessExpiresAt = new Date(now.getTime() + ACCESS_TOKEN_TTL_MS);
  const refreshExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);
  const familyId = randomUUID();

  const created = await db.transaction(async (tx) => {
    const [lockedUser] = await tx
      .select({
        id: users.id,
        email: users.email,
        sessionVersion: users.sessionVersion,
      })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");

    if (!lockedUser || lockedUser.sessionVersion !== expectedSessionVersion) {
      return null;
    }

    await tx.insert(mobileSessionFamilies).values({
      id: familyId,
      userId: lockedUser.id,
      sessionVersion: lockedUser.sessionVersion,
      createdAt: now,
      expiresAt: refreshExpiresAt,
    });

    await tx.insert(mobileSessionTokens).values({
      id: randomUUID(),
      familyId,
      userId: lockedUser.id,
      sessionVersion: lockedUser.sessionVersion,
      accessTokenHash,
      refreshTokenHash,
      accessExpiresAt,
      refreshExpiresAt,
      createdAt: now,
    });

    return lockedUser;
  });

  if (!created) return null;

  await claimStudentsByEmail(created.id, created.email);

  return {
    accessToken,
    refreshToken,
    accessExpiresAt: accessExpiresAt.toISOString(),
    refreshExpiresAt: refreshExpiresAt.toISOString(),
  };
}

/**
 * Consume un `refreshToken` y rota ambos tokens en una sola transacción.
 * Si detecta reutilización de una huella ya consumida, revoca la familia entera
 * y confirma (commit) la revocación antes de rechazar con 401.
 */
export async function rotateMobileSession(
  rawRefreshToken: string,
  now = new Date()
): Promise<IssuedMobileSession | null> {
  const incomingHash = hashOpaqueToken(rawRefreshToken);
  const nextAccessToken = generateOpaqueToken();
  const nextRefreshToken = generateOpaqueToken();
  const nextAccessHash = hashOpaqueToken(nextAccessToken);
  const nextRefreshHash = hashOpaqueToken(nextRefreshToken);

  const outcome = await db.transaction(async (tx) => {
    const [tokenRow] = await tx
      .select()
      .from(mobileSessionTokens)
      .where(eq(mobileSessionTokens.refreshTokenHash, incomingHash))
      .for("update");

    if (!tokenRow) {
      return { ok: false as const };
    }

    const [family] = await tx
      .select()
      .from(mobileSessionFamilies)
      .where(eq(mobileSessionFamilies.id, tokenRow.familyId))
      .for("update");

    if (!family || family.revokedAt !== null || family.expiresAt <= now) {
      return { ok: false as const };
    }

    // Reutilización de renovación consumida (RFC 9700 §4.14): revocar toda la familia.
    if (tokenRow.consumedAt !== null) {
      await tx
        .update(mobileSessionFamilies)
        .set({
          revokedAt: now,
          revokedReason: "refresh_reuse",
        })
        .where(eq(mobileSessionFamilies.id, family.id));
      return { ok: false as const };
    }

    if (tokenRow.refreshExpiresAt <= now) {
      return { ok: false as const };
    }

    const [user] = await tx
      .select({
        id: users.id,
        email: users.email,
        sessionVersion: users.sessionVersion,
      })
      .from(users)
      .where(eq(users.id, family.userId));

    if (
      !user ||
      user.sessionVersion !== family.sessionVersion ||
      user.sessionVersion !== tokenRow.sessionVersion
    ) {
      await tx
        .update(mobileSessionFamilies)
        .set({
          revokedAt: now,
          revokedReason: "session_version",
        })
        .where(eq(mobileSessionFamilies.id, family.id));
      return { ok: false as const };
    }

    await tx
      .update(mobileSessionTokens)
      .set({ consumedAt: now })
      .where(
        and(
          eq(mobileSessionTokens.id, tokenRow.id),
          isNull(mobileSessionTokens.consumedAt)
        )
      );

    const nextAccessExpiresAt = new Date(
      Math.min(now.getTime() + ACCESS_TOKEN_TTL_MS, family.expiresAt.getTime())
    );
    const nextRefreshExpiresAt = new Date(
      Math.min(now.getTime() + REFRESH_TOKEN_TTL_MS, family.expiresAt.getTime())
    );

    if (nextAccessExpiresAt <= now || nextRefreshExpiresAt <= now) {
      return { ok: false as const };
    }

    await tx.insert(mobileSessionTokens).values({
      id: randomUUID(),
      familyId: family.id,
      userId: user.id,
      sessionVersion: user.sessionVersion,
      accessTokenHash: nextAccessHash,
      refreshTokenHash: nextRefreshHash,
      accessExpiresAt: nextAccessExpiresAt,
      refreshExpiresAt: nextRefreshExpiresAt,
      createdAt: now,
    });

    await tx
      .delete(mobileSessionTokens)
      .where(
        lt(
          mobileSessionTokens.refreshExpiresAt,
          new Date(now.getTime() - PRUNE_GRACE_MS)
        )
      );

    return {
      ok: true as const,
      userId: user.id,
      email: user.email,
      accessExpiresAt: nextAccessExpiresAt,
      refreshExpiresAt: nextRefreshExpiresAt,
    };
  });

  if (!outcome.ok) return null;

  await claimStudentsByEmail(outcome.userId, outcome.email);

  return {
    accessToken: nextAccessToken,
    refreshToken: nextRefreshToken,
    accessExpiresAt: outcome.accessExpiresAt.toISOString(),
    refreshExpiresAt: outcome.refreshExpiresAt.toISOString(),
  };
}

/**
 * Revoca la familia de sesión asociada al `refreshToken` presentado.
 * Admite tokens ya vencidos o consumidos y responde de forma idempotente.
 */
export async function revokeMobileSessionByRefresh(
  rawRefreshToken: string,
  now = new Date()
): Promise<void> {
  const incomingHash = hashOpaqueToken(rawRefreshToken);

  await db.transaction(async (tx) => {
    const tokenRow = await tx.query.mobileSessionTokens.findFirst({
      columns: { familyId: true },
      where: eq(mobileSessionTokens.refreshTokenHash, incomingHash),
    });
    if (!tokenRow) return;

    const family = await tx.query.mobileSessionFamilies.findFirst({
      columns: { id: true, revokedAt: true },
      where: eq(mobileSessionFamilies.id, tokenRow.familyId),
    });
    if (!family || family.revokedAt !== null) return;

    await tx
      .update(mobileSessionFamilies)
      .set({
        revokedAt: now,
        revokedReason: "logout",
      })
      .where(eq(mobileSessionFamilies.id, family.id));
  });
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = header.match(/^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/i);
  if (!match?.[1]) return null;
  return match[1];
}

export async function requireMobileActor(
  request: Request,
  now = new Date()
): Promise<MobileActor> {
  const rawToken = extractBearerToken(request);
  if (!rawToken) {
    throw new MobileApiError(
      401,
      "UNAUTHORIZED",
      "Credenciales de acceso no válidas."
    );
  }

  const accessHash = hashOpaqueToken(rawToken);

  const rows = await db
    .select({
      tokenConsumedAt: mobileSessionTokens.consumedAt,
      tokenAccessExpiresAt: mobileSessionTokens.accessExpiresAt,
      tokenVersion: mobileSessionTokens.sessionVersion,
      familyId: mobileSessionFamilies.id,
      familyExpiresAt: mobileSessionFamilies.expiresAt,
      familyRevokedAt: mobileSessionFamilies.revokedAt,
      familyVersion: mobileSessionFamilies.sessionVersion,
      userId: users.id,
      userName: users.name,
      userEmail: users.email,
      userVersion: users.sessionVersion,
    })
    .from(mobileSessionTokens)
    .innerJoin(
      mobileSessionFamilies,
      eq(mobileSessionFamilies.id, mobileSessionTokens.familyId)
    )
    .innerJoin(users, eq(users.id, mobileSessionTokens.userId))
    .where(eq(mobileSessionTokens.accessTokenHash, accessHash))
    .limit(1);

  const row = rows[0];
  if (
    !row ||
    row.tokenConsumedAt !== null ||
    row.tokenAccessExpiresAt <= now ||
    row.familyRevokedAt !== null ||
    row.familyExpiresAt <= now ||
    row.userVersion !== row.familyVersion ||
    row.userVersion !== row.tokenVersion
  ) {
    throw new MobileApiError(
      401,
      "UNAUTHORIZED",
      "Sesión no válida o vencida."
    );
  }

  return {
    userId: row.userId,
    displayName: row.userName ?? null,
    email: row.userEmail,
    sessionVersion: row.userVersion,
    familyId: row.familyId,
  };
}
