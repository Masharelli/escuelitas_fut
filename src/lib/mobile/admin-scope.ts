import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships } from "@/db/schema";
import type { AuthorizeAdministration } from "@/lib/administration-auth";
import { hasInstitutionAccess } from "@/lib/plan";
import { MobileApiError } from "./http";
import { requireMobileModule } from "./module-access";
import { requireMobileActor } from "./sessions";

const forbidden = () => new MobileApiError(403, "FORBIDDEN", "Tu cuenta no tiene permiso para esta operación.");

export async function requireMobileAdministration(request: Request, schoolId: string, kind: "academy" | "league" = "academy") {
  const actor = await requireMobileActor(request);
  const load = async () => {
    const membership = await db.query.memberships.findFirst({
      where: and(eq(memberships.schoolId, schoolId), eq(memberships.userId, actor.userId)),
      with: { school: true },
    });
    if (!membership || membership.school.kind !== kind ||
      !["owner", "admin"].includes(membership.role)) throw forbidden();
    requireMobileModule(kind === "league" ? "league" : "admin", schoolId);
    return membership;
  };
  const authorize: AuthorizeAdministration = async (roles) => {
    const membership = await load();
    if (!roles.includes(membership.role) || !hasInstitutionAccess(membership.school)) throw forbidden();
    return { membership, session: { user: { id: actor.userId, name: actor.displayName } } };
  };
  return { membership: await load(), authorize, userId: actor.userId };
}
