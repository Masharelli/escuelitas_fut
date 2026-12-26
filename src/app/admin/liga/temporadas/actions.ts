"use server";

import { redirect } from "next/navigation";
import { requireInstitutionRole, type Role } from "@/lib/tenant";
import * as operations from "./operations";
import type { FormState } from "./operations";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { schools } from "@/db/schema";
import { recordActivity } from "@/lib/activity";
import { getStripe } from "@/lib/stripe";

export type { FormState } from "./operations";

async function authorizeLeague(roles: Role[]) {
  const access = await requireInstitutionRole(roles);
  if (access.membership.school.kind !== "league") redirect("/admin");
  return access;
}

export async function createSeason(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.createSeason(authorizeLeague, _prev, formData);
}

export async function deleteSeason(formData: FormData) {
  return operations.deleteSeason(authorizeLeague, formData);
}

export async function setSeasonStatus(formData: FormData) {
  return operations.setSeasonStatus(authorizeLeague, formData);
}

export async function registerTeam(formData: FormData) {
  return operations.registerTeam(authorizeLeague, formData);
}

export async function unregisterTeam(formData: FormData) {
  return operations.unregisterTeam(authorizeLeague, formData);
}

export async function generateSchedule(formData: FormData) {
  return operations.generateSchedule(authorizeLeague, formData);
}

export async function clearSchedule(formData: FormData) {
  return operations.clearSchedule(authorizeLeague, formData);
}

export async function setRegistrationFee(formData: FormData) {
  return operations.setRegistrationFee(authorizeLeague, formData);
}

export async function generateRegistration(formData: FormData) {
  return operations.generateRegistration(authorizeLeague, formData);
}

export async function markRegistrationPaid(formData: FormData) {
  return operations.markRegistrationPaid(authorizeLeague, formData);
}

export async function cancelRegistrationCharge(formData: FormData) {
  return operations.cancelRegistrationCharge(authorizeLeague, formData);
}

/**
 * Inicia (o reanuda) el onboarding de Stripe Connect de la liga y regresa a la
 * temporada. Igual que en la academia, la liga cobra a su propia cuenta.
 */
export async function connectLeagueStripe(formData: FormData) {
  const { membership, session } = await authorizeLeague(["owner"]);
  return recordActivity(membership, session.user.name, "Configurar pagos de liga", formData, async () => {
  const seasonId = String(formData.get("seasonId") ?? "");
  const school = await db.query.schools.findFirst({
    where: eq(schools.id, membership.schoolId),
  });
  if (!school) return;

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
  const base = `${origin}/admin/liga/temporadas/${seasonId}`;
  const link = await stripe.accountLinks.create({
    account: accountId,
    refresh_url: base,
    return_url: `${base}?connected=1`,
    type: "account_onboarding",
  });
  redirect(link.url);
  });
}

export async function saveMatchStats(formData: FormData) {
  return operations.saveMatchStats(authorizeLeague, formData);
}

export async function saveLeagueResult(formData: FormData) {
  return operations.saveLeagueResult(authorizeLeague, formData);
}
