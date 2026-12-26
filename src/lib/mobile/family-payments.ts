import { z } from "zod";

import {
  disableFamilyAutopay, FamilyPaymentError, familyAutopayStatus,
  familyCheckoutStatus, openAutopaySetup, openFamilyCheckout,
} from "@/lib/family-payments";
import { MobileApiError, mobileJson, parseJsonBody, withMobileRoute } from "@/lib/mobile/http";
import { requireMobileActor, type MobileActor } from "@/lib/mobile/sessions";

const school = z.string().trim().min(1).refine((id) => id !== "all");
const schoolBody = z.object({ schoolId: school }).strict();
const consentBody = schoolBody.extend({ consent: z.literal(true) });
type Resource = { chargeId: string } | { studentId: string };

function paymentRoute<T extends Resource>(
  handler: (request: Request, params: T, actor: MobileActor) => Promise<unknown>,
) {
  return (request: Request, context: { params: Promise<T> }) => withMobileRoute(async () => {
    try {
      return mobileJson(await handler(request, await context.params, await requireMobileActor(request)));
    } catch (error) {
      if (error instanceof FamilyPaymentError) {
        const status = { missing: 404, unavailable: 503, conflict: 409 }[error.code];
        throw new MobileApiError(status, `PAYMENT_${error.code.toUpperCase()}`, error.message);
      }
      throw error;
    }
  });
}

async function paymentInput(request: Request, consent = false) {
  const parsed = (consent ? consentBody : schoolBody).safeParse(await parseJsonBody(request));
  if (!parsed.success) throw new MobileApiError(422, "INVALID_PAYMENT_INPUT", "Indica la escuela y confirma la operación.");
  return parsed.data.schoolId;
}

function querySchool(request: Request) {
  const query = new URL(request.url).searchParams;
  const parsed = school.safeParse(query.get("schoolId"));
  if (!parsed.success || [...query.keys()].length !== 1) {
    throw new MobileApiError(422, "INVALID_PAYMENT_SCOPE", "Selecciona una escuela para consultar el pago.");
  }
  return parsed.data;
}

export const createCheckout = paymentRoute<{ chargeId: string }>(async (request, { chargeId }, actor) => ({
  url: await openFamilyCheckout(actor.userId, chargeId, "mobile", await paymentInput(request)),
}));

export const checkoutStatus = paymentRoute<{ chargeId: string }>((request, { chargeId }, actor) =>
  familyCheckoutStatus(actor.userId, chargeId, querySchool(request)));

export const autopayStatus = paymentRoute<{ studentId: string }>((request, { studentId }, actor) =>
  familyAutopayStatus(actor.userId, studentId, querySchool(request)));

export const setupAutopay = paymentRoute<{ studentId: string }>(async (request, { studentId }, actor) => ({
  url: await openAutopaySetup({ ...actor, name: actor.displayName }, studentId, "mobile", await paymentInput(request, true)),
}));

export const turnOffAutopay = paymentRoute<{ studentId: string }>(async (request, { studentId }, actor) =>
  disableFamilyAutopay(actor.userId, studentId, await paymentInput(request)));
