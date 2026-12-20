import { redirect } from "next/navigation";

import { Card, PageHeader, PrimaryLink, SecondaryLink } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { canStartInstitutionCheckout, institutionAccess, institutionDate } from "@/lib/plan";
import { OWNER_ROLES, requireRole } from "@/lib/tenant";
import { manageInstitutionSubscription } from "./actions";
import { CheckoutConfirmation } from "./checkout-confirmation";

export default async function InstitutionSubscriptionPage({ searchParams }: {
  searchParams: Promise<{ confirmando?: string; error?: string }>;
}) {
  const [{ membership }, { confirmando, error }] = await Promise.all([requireRole(OWNER_ROLES), searchParams]);
  const { school } = membership;
  const access = institutionAccess(school);
  const waiting = confirmando === "1" && Boolean(school.institutionCheckoutId) && access !== "trial" && access !== "active";
  if (access === "pending" && !waiting) redirect("/onboarding/pago");
  const canSubscribe = !waiting && access === "inactive" && canStartInstitutionCheckout(school.institutionSubscriptionStatus);
  const panelAvailable = access === "trial" || access === "active" || access === "existing";

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader title="Suscripción institucional" subtitle={school.name} action={panelAvailable ? <SecondaryLink href="/admin">Ir al panel</SecondaryLink> : undefined} />
      <Card>
        <h2 className="font-display text-xl font-bold">Todas las funciones en una suscripción mensual</h2>
        {access === "existing" ? <p className="mt-2 text-sm">La institución tiene acceso a todas las funciones.</p> : null}
        {access === "active" ? <p className="mt-2 text-sm">Tu suscripción está activa.</p> : null}
        {access === "trial" && school.trialExpiresAt ? (
          <p className="mt-2 text-sm">Tu prueba termina el <time dateTime={school.trialExpiresAt.toISOString()}>{institutionDate(school.trialExpiresAt)}</time> (hora de Ciudad de México).</p>
        ) : null}
        {access === "inactive" ? <p className="mt-2 text-sm">Activa la suscripción para recuperar los módulos administrativos incluidos.</p> : null}
        {waiting ? <CheckoutConfirmation /> : null}
        {error === "1" ? <p className="mt-3 text-sm text-red-700" role="alert">No pudimos abrir Stripe. Intenta de nuevo.</p> : null}
        {canSubscribe ? (
          <div className="mt-4"><PrimaryLink href="/onboarding/pago">Activar suscripción</PrimaryLink></div>
        ) : null}
        {school.institutionCustomerId && school.institutionSubscriptionId ? (
          <form action={manageInstitutionSubscription.bind(null, school.id)} className="mt-4">
            <SubmitButton>Administrar suscripción y tarjeta</SubmitButton>
          </form>
        ) : null}
      </Card>
    </div>
  );
}
