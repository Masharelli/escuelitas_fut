import type Stripe from "stripe";

import { remindInstitutionTrialEnding, syncInstitutionSubscription } from "@/lib/institution-billing";
import { getStripe } from "@/lib/stripe";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const secret = process.env.STRIPE_INSTITUTION_WEBHOOK_SECRET;
  if (!secret) return new Response("Webhook no configurado", { status: 503 });
  if (!signature) return new Response("Falta la firma", { status: 400 });

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return new Response("Firma inválida", { status: 400 });
  }
  if (event.account) return new Response(null, { status: 204 });

  switch (event.type) {
    case "checkout.session.completed": {
      const checkout = event.data.object;
      const schoolId = checkout.metadata?.schoolId;
      if (checkout.mode === "subscription" && checkout.status === "complete" &&
          checkout.metadata?.billingType === "institution" && schoolId && typeof checkout.subscription === "string") {
        await syncInstitutionSubscription(checkout.subscription, schoolId, checkout.id);
      }
      break;
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
    case "customer.subscription.trial_will_end": {
      const subscription = event.data.object;
      const schoolId = subscription.metadata.schoolId;
      if (subscription.metadata.billingType === "institution" && schoolId) {
        const current = await syncInstitutionSubscription(subscription.id, schoolId);
        if (current && event.type === "customer.subscription.trial_will_end") {
          await remindInstitutionTrialEnding(current.subscription, current.customerId);
        }
      }
      break;
    }
    case "invoice.paid":
    case "invoice.payment_failed": {
      const details = event.data.object.parent?.subscription_details;
      const schoolId = details?.metadata?.schoolId;
      if (details?.metadata?.billingType === "institution" && schoolId) {
        const subscriptionId = typeof details.subscription === "string" ? details.subscription : details.subscription.id;
        await syncInstitutionSubscription(subscriptionId, schoolId);
      }
      break;
    }
  }
  return new Response(null, { status: 204 });
}
