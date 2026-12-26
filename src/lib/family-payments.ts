import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type Stripe from "stripe";

import { db } from "@/db";
import { autopay, charges, guardianships, schools, students } from "@/db/schema";
import { recordStripeChargePayment } from "@/lib/billing";
import { billingDate } from "@/lib/billing-rules";
import { requireMobileModule } from "@/lib/mobile/module-access";
import { generateMonthlyCharges } from "@/lib/recurring-billing";
import { getStripe } from "@/lib/stripe";

type School = typeof schools.$inferSelect;
type PaySchool = Pick<School, "kind" | "stripeAccountId" | "stripeChargesEnabled">;
type Student = typeof students.$inferSelect;
type Actor = { userId: string; email?: string | null; name?: string | null };
type Source = "web" | "mobile";

export class FamilyPaymentError extends Error {
  readonly code: "missing" | "unavailable" | "conflict";

  constructor(code: FamilyPaymentError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

function missing() {
  return new FamilyPaymentError("missing", "Este cargo o alumno no está disponible.");
}

function unavailable() {
  return new FamilyPaymentError("unavailable", "La escuela no tiene habilitados los pagos en línea.");
}

function blocked() {
  return new FamilyPaymentError("conflict", "Otro tutor administra el pago automático de este alumno.");
}

export function familyPaymentOrigin() {
  const url = URL.parse(process.env.APP_URL || process.env.AUTH_URL || "");
  if (!url || url.username || url.password) return null;
  if (url.protocol === "https:") return url.origin;
  if (process.env.NODE_ENV !== "production" && url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return url.origin;
  return null;
}

export function acceptsFamilyPayments(school: PaySchool | null | undefined): school is PaySchool & {
  stripeAccountId: string;
  stripeChargesEnabled: true;
} {
  return !!(process.env.STRIPE_SECRET_KEY && familyPaymentOrigin() &&
    school?.kind === "academy" && school.stripeAccountId && school.stripeChargesEnabled);
}

function returnUrls(source: Source, confirmation: string) {
  const origin = familyPaymentOrigin();
  if (!origin) throw unavailable();
  return source === "web"
    ? { success_url: `${origin}/padres/pagos?${confirmation}`, cancel_url: `${origin}/padres/pagos` }
    : { success_url: `${origin}/mobile/pagos/retorno`, cancel_url: `${origin}/mobile/pagos/retorno` };
}

function guardianCondition(userId: string, studentId: string) {
  return and(eq(guardianships.userId, userId), eq(guardianships.studentId, studentId));
}

async function familyCharge(userId: string, chargeId: string, schoolId?: string) {
  const [row] = await db.select({ charge: charges, school: schools }).from(charges)
    .innerJoin(students, and(eq(students.id, charges.studentId), eq(students.schoolId, charges.schoolId)))
    .innerJoin(guardianships, and(eq(guardianships.studentId, students.id), eq(guardianships.userId, userId)))
    .innerJoin(schools, eq(schools.id, charges.schoolId))
    .where(and(eq(charges.id, chargeId), eq(schools.kind, "academy"), schoolId ? eq(charges.schoolId, schoolId) : undefined));
  if (!row) throw missing();
  return row;
}

async function familyStudent(userId: string, studentId: string, schoolId?: string) {
  const [row] = await db.select({ student: students, school: schools }).from(students)
    .innerJoin(guardianships, and(eq(guardianships.studentId, students.id), eq(guardianships.userId, userId)))
    .innerJoin(schools, eq(schools.id, students.schoolId))
    .where(and(eq(students.id, studentId), eq(schools.kind, "academy"), schoolId ? eq(students.schoolId, schoolId) : undefined));
  if (!row) throw missing();
  return row;
}

function checkoutUrl(session: Stripe.Checkout.Session) {
  const url = URL.parse(session.url ?? "");
  if (!url || url.protocol !== "https:" || url.username || url.password) throw unavailable();
  return url.href;
}

/** Comparte el bloqueo y la sesión entre los dos portales y los tutores de un alumno. */
export async function openFamilyCheckout(userId: string, chargeId: string, source: Source, schoolId?: string) {
  const { charge, school } = await familyCharge(userId, chargeId, schoolId);
  if (source === "mobile") requireMobileModule("family-payments", school.id);
  if (!acceptsFamilyPayments(school)) throw unavailable();
  if (charge.status !== "pending") throw new FamilyPaymentError("conflict", "Este cargo ya no está pendiente.");
  if (charge.kind === "monthly") {
    const today = billingDate();
    await generateMonthlyCharges(charge.schoolId, today.slice(0, 7), today, charge.studentId, false);
  }

  const stripe = getStripe();
  const acct = { stripeAccount: school.stripeAccountId };
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(charges)
      .where(and(eq(charges.id, chargeId), eq(charges.schoolId, school.id), eq(charges.status, "pending")))
      .for("update");
    if (!current || current.stripePaymentIntentId || current.amountCents <= 0) {
      throw new FamilyPaymentError("conflict", "El cargo cambió o hay un pago en confirmación.");
    }
    if (!await tx.query.guardianships.findFirst({ where: guardianCondition(userId, current.studentId) })) throw missing();
    if (current.stripeCheckoutId) {
      const prior = await stripe.checkout.sessions.retrieve(current.stripeCheckoutId, undefined, acct);
      if (prior.status === "open") return checkoutUrl(prior);
      if (prior.status !== "expired") throw new FamilyPaymentError("conflict", "Stripe está confirmando este pago.");
    }

    // La URL se publica solo después de persistir la sesión. Los reintentos del
    // SDK comparten esta clave; nuevas solicitudes consultan la fila bloqueada.
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [{
        price_data: {
          currency: current.currency.toLowerCase(),
          product_data: { name: current.description },
          unit_amount: current.amountCents,
        },
        quantity: 1,
      }],
      metadata: { chargeId: current.id },
      payment_intent_data: { metadata: { chargeId: current.id } },
      ...returnUrls(source, "confirm={CHECKOUT_SESSION_ID}"),
    }, { ...acct, idempotencyKey: `family-charge-${randomUUID()}` });
    const url = checkoutUrl(session);
    await tx.update(charges).set({ stripeCheckoutId: session.id }).where(eq(charges.id, chargeId));
    return url;
  });
}

export async function expireFamilyChargeReference(chargeId: string, checkoutId: string, accountId: string) {
  const school = await db.query.schools.findFirst({
    where: and(eq(schools.stripeAccountId, accountId), eq(schools.kind, "academy")),
    columns: { id: true },
  });
  if (!school) return;
  await db.update(charges).set({ stripeCheckoutId: null }).where(and(
    eq(charges.id, chargeId), eq(charges.schoolId, school.id), eq(charges.stripeCheckoutId, checkoutId),
    eq(charges.status, "pending"), isNull(charges.stripePaymentIntentId),
  ));
}

export async function familyCheckoutStatus(userId: string, chargeId: string, schoolId: string) {
  const { charge, school } = await familyCharge(userId, chargeId, schoolId);
  let awaitingConfirmation = charge.status === "pending" && !!charge.stripePaymentIntentId;
  if (charge.status === "pending" && charge.stripeCheckoutId && school.stripeAccountId && process.env.STRIPE_SECRET_KEY) {
    const session = await getStripe().checkout.sessions.retrieve(
      charge.stripeCheckoutId, undefined, { stripeAccount: school.stripeAccountId },
    );
    if (session.status === "expired") {
      await expireFamilyChargeReference(charge.id, session.id, school.stripeAccountId);
    } else if (session.status === "complete") {
      if (session.payment_status === "paid" && session.amount_total !== null && session.currency &&
          typeof session.payment_intent === "string" && session.metadata?.chargeId === charge.id) {
        await recordStripeChargePayment({
          chargeId, stripeAccountId: school.stripeAccountId, amount: session.amount_total,
          currency: session.currency, checkoutId: session.id, paymentIntentId: session.payment_intent,
        });
      }
      awaitingConfirmation = true;
    }
  }
  const { charge: current } = await familyCharge(userId, chargeId, schoolId);
  return { id: current.id, status: current.status, awaitingConfirmation: current.status === "pending" && awaitingConfirmation };
}

function studentAutopay(student: Pick<Student, "id" | "schoolId">) {
  return and(eq(autopay.studentId, student.id), eq(autopay.schoolId, student.schoolId));
}

export function summarizeAutopay(
  userId: string, student: Pick<Student, "id" | "schoolId">, school: PaySchool,
  row?: Pick<typeof autopay.$inferSelect, "userId" | "status">,
) {
  return {
    studentId: student.id, schoolId: student.schoolId, status: row?.status ?? "off",
    canManage: !row || row.status === "off" || row.userId === userId,
    onlinePayments: acceptsFamilyPayments(school),
  };
}

export async function openAutopaySetup(actor: Actor, studentId: string, source: Source, schoolId?: string) {
  const { student, school } = await familyStudent(actor.userId, studentId, schoolId);
  if (source === "mobile") requireMobileModule("family-payments", school.id);
  if (!acceptsFamilyPayments(school)) throw unavailable();
  const stripe = getStripe();
  const acct = { stripeAccount: school.stripeAccountId };
  const urls = returnUrls(source, `autopay={CHECKOUT_SESSION_ID}&s=${encodeURIComponent(student.id)}`);
  return db.transaction(async (tx) => {
    // También serializa la primera escritura, cuando todavía no existe fila de autopago.
    const [locked] = await tx.select({ id: students.id }).from(students)
      .where(and(eq(students.id, student.id), eq(students.schoolId, school.id))).for("update");
    if (!locked || !await tx.query.guardianships.findFirst({ where: guardianCondition(actor.userId, student.id) })) {
      throw missing();
    }
    const [row] = await tx.select().from(autopay).where(studentAutopay(student)).for("update");
    if (row && row.status !== "off" && row.userId !== actor.userId) throw blocked();
    if (row?.status === "active") {
      throw new FamilyPaymentError("conflict", "Desactiva primero el pago automático para cambiar de tarjeta.");
    }
    if (row?.status === "pending" && row.stripeSetupCheckoutId && row.stripeAccountId === school.stripeAccountId) {
      const prior = await stripe.checkout.sessions.retrieve(row.stripeSetupCheckoutId, undefined, acct);
      if (prior.status === "open") return checkoutUrl(prior);
      if (prior.status !== "expired") {
        throw new FamilyPaymentError("conflict", "Stripe está confirmando la tarjeta.");
      }
    }

    // Una tarjeta desactivada nunca pasa de un tutor a otro.
    const existingCustomer = row?.userId === actor.userId &&
      (row.stripeAccountId === null || row.stripeAccountId === school.stripeAccountId)
      ? row.stripeCustomerId : null;
    const metadata = { studentId: student.id, userId: actor.userId, schoolId: school.id };
    const customer = existingCustomer ?? (await stripe.customers.create({
      email: actor.email ?? undefined, name: actor.name ?? undefined, metadata,
    }, acct)).id;
    const session = await stripe.checkout.sessions.create({
      mode: "setup", currency: "mxn", customer, metadata, setup_intent_data: { metadata },
      payment_method_types: ["card"], ...urls,
    }, acct);
    const url = checkoutUrl(session);

    const values = {
      studentId: student.id, schoolId: school.id, userId: actor.userId,
      stripeCustomerId: customer, stripeAccountId: school.stripeAccountId,
      stripeSetupCheckoutId: session.id, stripePaymentMethodId: null, status: "pending" as const,
    };
    if (row) await tx.update(autopay).set(values).where(eq(autopay.id, row.id));
    else await tx.insert(autopay).values(values);
    return url;
  });
}

export async function disableFamilyAutopay(userId: string, studentId: string, schoolId?: string) {
  const { student, school } = await familyStudent(userId, studentId, schoolId);
  await db.transaction(async (tx) => {
    await tx.select({ id: students.id }).from(students)
      .where(and(eq(students.id, student.id), eq(students.schoolId, school.id))).for("update");
    if (!await tx.query.guardianships.findFirst({ where: guardianCondition(userId, student.id) })) throw missing();
    const [row] = await tx.select().from(autopay).where(studentAutopay(student)).for("update");
    if (!row || row.status === "off") return;
    if (row.userId !== userId) throw blocked();
    await tx.update(autopay).set({
      status: "off", stripePaymentMethodId: null, stripeSetupCheckoutId: null,
    }).where(eq(autopay.id, row.id));
  });
  return summarizeAutopay(userId, student, school);
}

/** Solo una Checkout Session registrada, en su cuenta y para su tutor, puede activar el autopago. */
export async function recordFamilyAutopaySetup(
  accountId: string, session: Stripe.Checkout.Session, expected?: { userId: string; studentId: string },
) {
  if (session.mode !== "setup" || session.status !== "complete" || typeof session.setup_intent !== "string") return false;
  const row = await db.query.autopay.findFirst({
    where: and(eq(autopay.stripeSetupCheckoutId, session.id), eq(autopay.stripeAccountId, accountId)),
  });
  if (!row || row.status === "off" || session.customer !== row.stripeCustomerId ||
      session.metadata?.studentId !== row.studentId || session.metadata?.userId !== row.userId ||
      session.metadata?.schoolId !== row.schoolId ||
      (expected && (expected.userId !== row.userId || expected.studentId !== row.studentId))) return false;
  const [school, link] = await Promise.all([
    db.query.schools.findFirst({ where: and(eq(schools.id, row.schoolId), eq(schools.stripeAccountId, accountId)) }),
    db.query.guardianships.findFirst({ where: guardianCondition(row.userId, row.studentId) }),
  ]);
  if (!school || !link) return false;
  if (row.status === "active") return true;

  const setup = await getStripe().setupIntents.retrieve(session.setup_intent, undefined, { stripeAccount: accountId });
  if (setup.status !== "succeeded" || setup.customer !== row.stripeCustomerId ||
      typeof setup.payment_method !== "string" || setup.metadata?.studentId !== row.studentId ||
      setup.metadata?.userId !== row.userId || setup.metadata?.schoolId !== row.schoolId) return false;

  const current = and(eq(autopay.id, row.id), eq(autopay.stripeSetupCheckoutId, session.id),
    eq(autopay.stripeAccountId, accountId), eq(autopay.userId, row.userId));
  const [changed] = await db.update(autopay).set({
    stripePaymentMethodId: setup.payment_method, status: "active",
  }).where(and(current, eq(autopay.status, "pending"))).returning({ id: autopay.id });
  if (changed) return true;
  return !!await db.query.autopay.findFirst({ where: and(current, eq(autopay.status, "active")), columns: { id: true } });
}

export async function confirmAutopaySetup(userId: string, studentId: string, sessionId: string) {
  const row = await db.query.autopay.findFirst({
    where: and(eq(autopay.userId, userId), eq(autopay.studentId, studentId), eq(autopay.stripeSetupCheckoutId, sessionId)),
  });
  if (!row?.stripeAccountId || row.status === "off") return false;
  const session = await getStripe().checkout.sessions.retrieve(
    sessionId, undefined, { stripeAccount: row.stripeAccountId },
  );
  return recordFamilyAutopaySetup(row.stripeAccountId, session, { userId, studentId });
}

export async function familyAutopayStatus(userId: string, studentId: string, schoolId: string) {
  const { student, school } = await familyStudent(userId, studentId, schoolId);
  let row = await db.query.autopay.findFirst({ where: studentAutopay(student) });
  if (row?.userId === userId && row.status === "pending" && row.stripeSetupCheckoutId &&
      row.stripeAccountId === school.stripeAccountId && process.env.STRIPE_SECRET_KEY) {
    const checkout = row.stripeSetupCheckoutId;
    const session = await getStripe().checkout.sessions.retrieve(checkout, undefined, { stripeAccount: row.stripeAccountId! });
    if (session.status === "complete") await recordFamilyAutopaySetup(row.stripeAccountId!, session, { userId, studentId });
    else if (session.status === "expired") {
      await db.update(autopay).set({ status: "off", stripeSetupCheckoutId: null }).where(and(
        eq(autopay.id, row.id), eq(autopay.status, "pending"), eq(autopay.stripeSetupCheckoutId, checkout),
      ));
    }
    row = await db.query.autopay.findFirst({ where: studentAutopay(student) });
  }
  return summarizeAutopay(userId, student, school, row);
}
