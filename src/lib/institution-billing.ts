import type Stripe from "stripe";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { schools } from "@/db/schema";
import { emailEnabled, renderEmail, sendEmail } from "@/lib/email";
import { canStartInstitutionCheckout, institutionAccess, institutionDate, TRIAL_DAYS } from "@/lib/plan";
import { getStripe } from "@/lib/stripe";

const billingPath = "/admin/suscripcion";
const billingType = "institution";

export type InstitutionCheckout =
  | { type: "embedded"; clientSecret: string }
  | { type: "redirect"; url: string };

export function institutionBillingConfig() {
  const priceId = process.env.STRIPE_INSTITUTION_PRICE_ID;
  const portalConfiguration = process.env.STRIPE_INSTITUTION_PORTAL_CONFIGURATION_ID;
  const origin = process.env.APP_URL ?? process.env.AUTH_URL;
  if (!priceId || !portalConfiguration || !origin || !process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_INSTITUTION_WEBHOOK_SECRET) {
    return null;
  }
  return { priceId, portalConfiguration, returnUrl: new URL(billingPath, origin).toString() };
}

export function institutionCheckoutPublishableKey() {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  return key?.startsWith("pk_") && institutionBillingConfig() && emailEnabled() ? key : null;
}

export async function prepareInstitutionCheckout(schoolId: string, email: string): Promise<InstitutionCheckout> {
  const config = institutionBillingConfig();
  if (!config || !institutionCheckoutPublishableKey()) throw new Error("Institution billing is not configured");
  const stripe = getStripe();
  const [price, portal] = await Promise.all([
    stripe.prices.retrieve(config.priceId),
    stripe.billingPortal.configurations.retrieve(config.portalConfiguration),
  ]);
  if (!price.active || !price.unit_amount || price.recurring?.interval !== "month" || price.recurring.interval_count !== 1 ||
      !portal.active || !portal.features.subscription_cancel.enabled) {
    throw new Error("Institution billing requires an active monthly price and a portal with cancellation enabled");
  }

  return db.transaction(async (tx) => {
    const [school] = await tx.select().from(schools).where(eq(schools.id, schoolId)).for("update");
    if (!school || !canStartInstitutionCheckout(school.institutionSubscriptionStatus)) {
      return { type: "redirect", url: config.returnUrl };
    }
    const access = institutionAccess(school);
    if (access === "existing" || access === "trial") {
      return { type: "redirect", url: config.returnUrl };
    }
    if (school.institutionCheckoutId) {
      const previous = await stripe.checkout.sessions.retrieve(school.institutionCheckoutId);
      if (previous.status === "open") {
        if (previous.url) return { type: "redirect", url: previous.url };
        if (previous.client_secret) return { type: "embedded", clientSecret: previous.client_secret };
        throw new Error("Stripe did not return a way to resume Checkout");
      }
      if (previous.status === "complete") return { type: "redirect", url: `${config.returnUrl}?confirmando=1` };
    }

    const metadata = { billingType, schoolId };
    const customerId = school.institutionCustomerId ?? (await stripe.customers.create(
      { email, metadata },
      { idempotencyKey: `institution-customer-${schoolId}` },
    )).id;
    const trial = school.trialExpiresAt === null && school.institutionSubscriptionId === null;
    const checkout = await stripe.checkout.sessions.create({
      mode: "subscription",
      ui_mode: "embedded_page",
      customer: customerId,
      line_items: [{ price: config.priceId, quantity: 1 }],
      payment_method_types: ["card"],
      payment_method_collection: "always",
      metadata,
      subscription_data: {
        metadata,
        ...(trial ? {
          trial_period_days: TRIAL_DAYS,
          trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
        } : {}),
      },
      redirect_on_completion: "always",
      return_url: `${config.returnUrl}?confirmando=1`,
      ...(trial ? {
        custom_text: { submit: { message: `La suscripción mensual se cobrará automáticamente al terminar los ${TRIAL_DAYS} días de prueba. Puedes cancelar antes del primer cobro.` } },
      } : {}),
    }, { idempotencyKey: `institution-embedded-checkout-${schoolId}-${school.institutionCheckoutId ?? school.institutionSubscriptionId ?? "new"}` });
    if (!checkout.client_secret) throw new Error("Stripe did not return a Checkout client secret");

    await tx.update(schools).set({ institutionCustomerId: customerId, institutionCheckoutId: checkout.id })
      .where(eq(schools.id, schoolId));
    return { type: "embedded", clientSecret: checkout.client_secret };
  });
}

export async function syncInstitutionSubscription(subscriptionId: string, schoolId: string, checkoutId?: string) {
  return db.transaction(async (tx) => {
    const [school] = await tx.select().from(schools).where(eq(schools.id, schoolId)).for("update");
    if (!school || (checkoutId ? school.institutionCheckoutId !== checkoutId : school.institutionSubscriptionId !== subscriptionId)) return null;

    const subscription = await getStripe().subscriptions.retrieve(subscriptionId, { expand: ["latest_invoice"] });
    const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
    if (subscription.metadata.billingType !== billingType || subscription.metadata.schoolId !== schoolId ||
        customerId !== school.institutionCustomerId) return null;

    const invoice = subscription.latest_invoice;
    const paid = invoice && typeof invoice !== "string" && invoice.status === "paid" && invoice.amount_paid > 0;
    const alreadyActive = school.institutionSubscriptionId === subscriptionId && school.institutionSubscriptionStatus === "active";
    const status = subscription.status === "active" && !paid && !alreadyActive
      ? "payment_pending"
      : subscription.status;
    await tx.update(schools).set({
      institutionSubscriptionId: subscriptionId,
      institutionSubscriptionStatus: status,
      trialExpiresAt: subscription.trial_end ? new Date(subscription.trial_end * 1000) : school.trialExpiresAt,
      ...(checkoutId ? { institutionCheckoutId: null } : {}),
    }).where(eq(schools.id, schoolId));
    return { subscription, customerId };
  });
}

export async function remindInstitutionTrialEnding(subscription: Stripe.Subscription, customerId: string) {
  if (subscription.status !== "trialing" || !subscription.trial_end || subscription.cancel_at_period_end ||
      (subscription.cancel_at && subscription.cancel_at <= subscription.trial_end) || subscription.trial_end * 1000 <= Date.now()) return;

  const customer = await getStripe().customers.retrieve(customerId);
  if (customer.deleted || !customer.email) throw new Error("Institution trial has no billing email");
  const subject = "Tu prueba de Escuelitas Fut está por terminar";
  const end = institutionDate(new Date(subscription.trial_end * 1000));
  const body = `Tu prueba termina el ${end} (hora de Ciudad de México). Ese día comenzará tu suscripción mensual. Puedes ver el importe y cancelar antes del primer cobro desde la página de suscripción.`;
  const sent = await sendEmail({
    to: customer.email,
    subject,
    text: body,
    html: renderEmail(subject, body, billingPath),
    idempotencyKey: `institution-trial-ending-${subscription.id}`,
  });
  if (!sent) throw new Error("Institution trial reminder could not be delivered");
}
