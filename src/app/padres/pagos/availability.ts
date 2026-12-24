type SchoolPaymentSettings = {
  stripeAccountId: string | null;
  stripeChargesEnabled: boolean;
};

export function acceptsFamilyPayments(
  school: SchoolPaymentSettings | null | undefined,
): school is { stripeAccountId: string; stripeChargesEnabled: true } {
  return Boolean(process.env.STRIPE_SECRET_KEY && school?.stripeAccountId && school.stripeChargesEnabled);
}
