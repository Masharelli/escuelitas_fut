"use server";

import { requireInstitutionRole } from "@/lib/tenant";
import * as operations from "./operations";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { schools } from "@/db/schema";
import { recordActivity } from "@/lib/activity";
import { getStripe } from "@/lib/stripe";
import type { FormState } from "./operations";
export type { FormState } from "./operations";

export async function connectStripe() {
  const { membership, session } = await requireInstitutionRole(["owner"]);
  return recordActivity(membership, session.user.name, "Configurar pagos en línea", new FormData(), async () => {
  const school = await db.query.schools.findFirst({
    where: eq(schools.id, membership.schoolId),
  });
  if (!school) redirect("/admin/cuotas");

  const stripe = getStripe();
  let accountId = school.stripeAccountId;
  if (!accountId) {
    const account = await stripe.accounts.create({
      type: "express",
      country: "MX",
      email: school.email ?? undefined,
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      business_profile: { name: school.name },
    });
    accountId = account.id;
    await db
      .update(schools)
      .set({ stripeAccountId: accountId })
      .where(eq(schools.id, school.id));
  }

  const h = await headers();
  const origin = h.get("origin") ?? `http://${h.get("host")}`;
  const link = await stripe.accountLinks.create({
    account: accountId,
    refresh_url: `${origin}/admin/cuotas?vista=cobros#configuracion`,
    return_url: `${origin}/admin/cuotas?connected=1#configuracion`,
    type: "account_onboarding",
  });

  redirect(link.url);
  });
}

export async function createPlan(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.createPlan(requireInstitutionRole, _prev, formData);
}

export async function setPaymentSchedule(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.setPaymentSchedule(requireInstitutionRole, _prev, formData);
}

export async function deletePlan(formData: FormData) {
  return operations.deletePlan(requireInstitutionRole, formData);
}

export async function generateCharges(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.generateCharges(requireInstitutionRole, _prev, formData);
}

export async function createOneOffCharge(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.createOneOffCharge(requireInstitutionRole, _prev, formData);
}

export async function previewOneOffCharge(formData: FormData) {
  return operations.previewOneOffCharge(requireInstitutionRole, formData);
}

export async function createDiscount(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.createDiscount(requireInstitutionRole, _prev, formData);
}

export async function deleteDiscount(formData: FormData) {
  return operations.deleteDiscount(requireInstitutionRole, formData);
}

export async function assignDiscount(formData: FormData) {
  return operations.assignDiscount(requireInstitutionRole, formData);
}

export async function unassignDiscount(formData: FormData) {
  return operations.unassignDiscount(requireInstitutionRole, formData);
}

export async function markChargePaid(formData: FormData) {
  return operations.markChargePaid(requireInstitutionRole, formData);
}

export async function cancelCharge(formData: FormData) {
  return operations.cancelCharge(requireInstitutionRole, formData);
}
