import { redirect } from "next/navigation";

import { PitchBackdrop } from "@/components/brand/pitch-backdrop";
import { Wordmark } from "@/components/brand/wordmark";
import { InstitutionTrialTerms } from "@/components/institution-trial-terms";
import { LogoutButton } from "@/components/logout-button";
import { Card } from "@/components/ui";
import { institutionCheckoutPublishableKey } from "@/lib/institution-billing";
import { canStartInstitutionCheckout, institutionAccess } from "@/lib/plan";
import { OWNER_ROLES, requireRole } from "@/lib/tenant";
import { EmbeddedCheckout } from "./embedded-checkout";

export default async function InstitutionPaymentPage() {
  const { membership, session } = await requireRole(OWNER_ROLES);
  const { school } = membership;
  const access = institutionAccess(school);
  if ((access !== "pending" && access !== "inactive") || !canStartInstitutionCheckout(school.institutionSubscriptionStatus)) {
    redirect("/admin/suscripcion");
  }

  const trial = !school.trialExpiresAt && !school.institutionSubscriptionId;
  const publishableKey = institutionCheckoutPublishableKey();

  return (
    <main className="relative isolate flex min-h-dvh w-full min-w-0 flex-col overflow-hidden bg-chalk text-ink">
      <PitchBackdrop />
      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-8">
        <Wordmark href={null} />
        <LogoutButton compact />
      </header>
      <div className="relative mx-auto grid w-full max-w-6xl gap-6 px-4 pb-10 sm:px-8 sm:pt-5 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[19rem_minmax(0,1fr)]">
        <section aria-labelledby="institution-payment-heading" className="space-y-4 pt-2">
          <div>
            <p className="break-words text-sm font-semibold text-ink-soft">{school.name}</p>
            <h1 id="institution-payment-heading" className="mt-1 text-balance font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              {trial ? "Agrega la tarjeta de tu escuela" : "Activa tu suscripción"}
            </h1>
          </div>
          {trial ? <InstitutionTrialTerms /> : <p className="text-sm text-ink-soft">Verás el precio mensual en Stripe antes de confirmar la suscripción.</p>}
        </section>
        <section aria-label="Pasarela de pago de Stripe" className="min-w-0">
          <Card className="overflow-hidden">
            {publishableKey && session.user.email ? (
              <EmbeddedCheckout key={school.id} schoolId={school.id} publishableKey={publishableKey} />
            ) : (
              <div className="space-y-2 py-2">
                <h2 className="font-display text-xl font-bold">El formulario de pago aún no está disponible</h2>
                <p className="text-sm text-ink-soft">
                  Tu escuela quedó registrada. Podrás agregar su tarjeta aquí cuando se habilite el pago.
                </p>
              </div>
            )}
          </Card>
        </section>
      </div>
    </main>
  );
}
