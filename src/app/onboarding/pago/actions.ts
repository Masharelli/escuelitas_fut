"use server";

import { prepareInstitutionCheckout, type InstitutionCheckout } from "@/lib/institution-billing";
import { OWNER_ROLES, requireRole } from "@/lib/tenant";

export async function initializeInstitutionCheckout(
  schoolId: string,
): Promise<InstitutionCheckout | { type: "error" }> {
  const { membership, session } = await requireRole(OWNER_ROLES);
  if (membership.schoolId !== schoolId || !session.user.email) return { type: "error" };

  try {
    return await prepareInstitutionCheckout(membership.schoolId, session.user.email);
  } catch (error) {
    console.error("[institution-checkout]", error instanceof Error ? error.message : error);
    return { type: "error" };
  }
}
