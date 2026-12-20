"use server";

import { redirect } from "next/navigation";

import { institutionBillingConfig } from "@/lib/institution-billing";
import { getStripe } from "@/lib/stripe";
import { OWNER_ROLES, requireRole } from "@/lib/tenant";

export async function manageInstitutionSubscription(schoolId: string) {
  const { membership } = await requireRole(OWNER_ROLES);
  if (membership.schoolId !== schoolId) redirect("/admin/suscripcion?error=1");
  const config = institutionBillingConfig();
  const customer = membership.school.institutionCustomerId;
  if (!customer || !config) redirect("/admin/suscripcion");

  let url: string;
  try {
    const portal = await getStripe().billingPortal.sessions.create({
      customer,
      configuration: config.portalConfiguration,
      return_url: config.returnUrl,
    });
    url = portal.url;
  } catch (error) {
    console.error("[institution-portal]", error instanceof Error ? error.message : error);
    redirect("/admin/suscripcion?error=1");
  }
  redirect(url);
}
