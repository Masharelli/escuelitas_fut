import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { activityLog, memberships, schools, users, verificationTokens } from "@/db/schema";
import { verifyPasswordCredentials } from "@/lib/credentials";
import { consumeRateLimit } from "@/lib/mobile/rate-limit";

const confirmationPolicy = {
  scope: "account-change:user",
  maxAttempts: 8,
  windowMs: 10 * 60_000,
  blockMs: 5 * 60_000,
};
const verificationLifetime = 5 * 60_000;
type ProviderLogin = { provider?: string; authenticatedAt?: number };

export function isRecentGoogleLogin(login?: ProviderLogin) {
  if (login?.provider !== "google" || typeof login.authenticatedAt !== "number") return false;
  const age = Date.now() - login.authenticatedAt;
  return age >= 0 && age <= verificationLifetime;
}

export const accountPassword = z.string().min(1).max(72);
export const accountDeletionConfirmation = "account_deleted";

export class AccountChangeError extends Error {
  readonly code: "VERIFY_ACCOUNT" | "OWNERSHIP_REQUIRED" | "TRANSFER_UNAVAILABLE";

  constructor(code: AccountChangeError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

function needsVerification() {
  return new AccountChangeError("VERIFY_ACCOUNT", "Confirma tu identidad para continuar.");
}

export async function verifyAccountChange(userId: string, password: string | undefined, providerLogin?: ProviderLogin) {
  await consumeRateLimit(confirmationPolicy, userId);
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { id: true, email: true, passwordHash: true, sessionVersion: true },
  });
  if (!user) throw needsVerification();

  if (user.passwordHash) {
    const verified = password && await verifyPasswordCredentials(user.email, password);
    if (!verified || verified.id !== userId || verified.sessionVersion !== user.sessionVersion) {
      throw new AccountChangeError("VERIFY_ACCOUNT", "La contraseña no coincide.");
    }
  } else if (!isRecentGoogleLogin(providerLogin)) throw needsVerification();

  return { id: user.id, email: user.email, sessionVersion: user.sessionVersion };
}

type VerifiedAccount = Awaited<ReturnType<typeof verifyAccountChange>>;
type AccountTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function confirmCurrentAccount(tx: AccountTransaction, verified: VerifiedAccount) {
  const [user] = await tx.select({ id: users.id }).from(users)
    .where(and(eq(users.id, verified.id), eq(users.sessionVersion, verified.sessionVersion)))
    .for("update");
  if (!user) throw needsVerification();
}

export async function deleteVerifiedAccount(verified: VerifiedAccount) {
  return db.transaction(async (tx) => {
    await confirmCurrentAccount(tx, verified);
    const ownership = await tx.query.memberships.findMany({
      where: and(eq(memberships.userId, verified.id), eq(memberships.role, "owner")),
      columns: { schoolId: true },
    });
    const schoolIds = ownership.map(({ schoolId }) => schoolId);
    if (schoolIds.length) {
      // Serializa bajas y traspasos de una misma escuela. Si quedan dos dueños,
      // la siguiente baja comprueba de nuevo quién sigue en la organización.
      await tx.select({ id: schools.id }).from(schools)
        .where(inArray(schools.id, schoolIds)).orderBy(asc(schools.id)).for("update");
      const otherOwners = await tx.query.memberships.findMany({
        where: and(inArray(memberships.schoolId, schoolIds), eq(memberships.role, "owner"),
          ne(memberships.userId, verified.id)),
        columns: { schoolId: true },
      });
      const transferable = new Set(otherOwners.map(({ schoolId }) => schoolId));
      if (schoolIds.some((schoolId) => !transferable.has(schoolId))) {
        throw new AccountChangeError("OWNERSHIP_REQUIRED", "Transfiere la dirección de tus escuelas o ligas desde la web antes de eliminar tu cuenta.");
      }
    }

    await tx.update(activityLog).set({ actorName: null }).where(eq(activityLog.actorId, verified.id));
    await tx.delete(verificationTokens).where(eq(verificationTokens.identifier, verified.email));
    // Las relaciones de cuenta y sesiones se eliminan por FK. Las fichas
    // escolares, cargos y operaciones institucionales conservan su historial.
    await tx.delete(users).where(eq(users.id, verified.id));
  });
}

export async function ownedOrganizations(userId: string) {
  const ownership = await db.query.memberships.findMany({
    where: and(eq(memberships.userId, userId), eq(memberships.role, "owner")),
    columns: { schoolId: true },
    with: { school: { columns: { id: true, name: true } } },
  });
  if (!ownership.length) return [];

  const staff = await db.query.memberships.findMany({
    where: and(inArray(memberships.schoolId, ownership.map((entry) => entry.schoolId)),
      inArray(memberships.role, ["owner", "admin"]), ne(memberships.userId, userId)),
    columns: { id: true, schoolId: true, role: true },
    with: { user: { columns: { name: true, email: true } } },
  });
  return ownership.flatMap(({ school }) => {
    const colleagues = staff.filter((entry) => entry.schoolId === school.id);
    if (colleagues.some((entry) => entry.role === "owner")) return [];
    return [{ ...school, candidates: colleagues.map(({ id, user }) => ({ id, label: user.name || user.email })) }];
  });
}

export async function transferVerifiedOwnership(verified: VerifiedAccount, schoolId: string, targetId: string) {
  return db.transaction(async (tx) => {
    await confirmCurrentAccount(tx, verified);
    await tx.select({ id: schools.id }).from(schools).where(eq(schools.id, schoolId)).for("update");
    const current = await tx.query.memberships.findFirst({
      where: and(eq(memberships.schoolId, schoolId), eq(memberships.userId, verified.id), eq(memberships.role, "owner")),
    });
    if (!current) throw new AccountChangeError("TRANSFER_UNAVAILABLE", "Ya no tienes la dirección de esta organización.");

    const [promoted] = await tx.update(memberships).set({ role: "owner" })
      .where(and(eq(memberships.id, targetId), eq(memberships.schoolId, schoolId), eq(memberships.role, "admin")))
      .returning({ userId: memberships.userId });
    if (!promoted) throw new AccountChangeError("TRANSFER_UNAVAILABLE", "Elige a una persona con acceso de administración vigente.");

    await tx.update(memberships).set({ role: "admin" }).where(eq(memberships.id, current.id));
    await tx.insert(activityLog).values({
      schoolId, actorId: verified.id, actorRole: "owner", action: "Transferir dirección",
      details: { recipientId: [promoted.userId] }, status: "completed",
    });
  });
}
