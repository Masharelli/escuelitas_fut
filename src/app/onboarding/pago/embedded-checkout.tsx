"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { initializeInstitutionCheckout } from "./actions";

type StripeCheckout = {
  mount: (element: HTMLElement) => void;
  destroy: () => void;
};

type StripeFactory = (publishableKey: string) => {
  createEmbeddedCheckoutPage: (options: { fetchClientSecret: () => Promise<string> }) => Promise<StripeCheckout>;
};

export function EmbeddedCheckout({ schoolId, publishableKey }: { schoolId: string; publishableKey: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const element = container.current;
    if (!scriptReady || !element) return;

    let disposed = false;
    let redirecting = false;
    let checkout: StripeCheckout | undefined;

    async function mount(target: HTMLElement) {
      try {
        const stripe = (window as Window & { Stripe?: StripeFactory }).Stripe?.(publishableKey);
        if (!stripe) throw new Error("Stripe.js unavailable");

        checkout = await stripe.createEmbeddedCheckoutPage({
          fetchClientSecret: async () => {
            const result = await initializeInstitutionCheckout(schoolId);
            if (result.type === "embedded") return result.clientSecret;
            if (result.type === "redirect" && !disposed) {
              redirecting = true;
              window.location.assign(result.url);
            }
            throw new Error("Checkout session unavailable");
          },
        });

        if (disposed) {
          checkout.destroy();
          return;
        }
        checkout.mount(target);
        setStatus("ready");
      } catch {
        if (!disposed && !redirecting) setStatus("error");
      }
    }

    void mount(element);
    return () => {
      disposed = true;
      checkout?.destroy();
    };
  }, [publishableKey, schoolId, scriptReady]);

  return (
    <>
      <Script
        src="https://js.stripe.com/dahlia/stripe.js"
        onReady={() => setScriptReady(true)}
        onError={() => setStatus("error")}
      />
      {status === "loading" ? <p className="text-sm text-ink-soft" role="status">Cargando el formulario de Stripe…</p> : null}
      {status === "error" ? (
        <div className="space-y-3">
          <p className="text-sm text-red-700" role="alert">El formulario de Stripe no pudo cargar.</p>
          <button type="button" className="md-button md-outlined" onClick={() => window.location.reload()}>
            Volver a intentar
          </button>
        </div>
      ) : null}
      <div ref={container} />
    </>
  );
}
