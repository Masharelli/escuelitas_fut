export const TRIAL_DAYS = 7;

type Institution = {
  trialExpiresAt: Date | null;
  institutionSubscriptionStatus: string | null;
};

export function institutionAccess(school: Institution, now = new Date()) {
  const { institutionSubscriptionStatus: status, trialExpiresAt } = school;
  if (status === "not_started") return "pending";
  if (status === "active") return "active";
  if (status === "trialing" || (!status && trialExpiresAt)) {
    return trialExpiresAt && trialExpiresAt > now ? "trial" : "inactive";
  }
  return status ? "inactive" : "existing";
}

export function hasInstitutionAccess(school: Institution) {
  const access = institutionAccess(school);
  return access !== "inactive" && access !== "pending";
}

export function canStartInstitutionCheckout(status: string | null) {
  return status === null || status === "not_started" || status === "canceled" || status === "incomplete_expired";
}

export function institutionDate(date: Date) {
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Mexico_City",
    dateStyle: "long",
    timeStyle: "short",
  }).format(date);
}
