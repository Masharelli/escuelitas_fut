import { TRIAL_DAYS } from "@/lib/plan";

export function InstitutionTrialTerms() {
  return (
    <div className="space-y-1 rounded-xl border border-outline-variant bg-surface-container p-3 text-sm text-ink-soft">
      <p className="font-semibold text-ink">{TRIAL_DAYS} días gratis con todas las funciones</p>
      <p>
        La prueba empieza al agregar la tarjeta de la institución en Stripe. Ahí verás el precio mensual antes de confirmar.
        Te avisaremos por correo antes del primer cobro automático y podrás cancelar antes de que termine la prueba.
      </p>
    </div>
  );
}
