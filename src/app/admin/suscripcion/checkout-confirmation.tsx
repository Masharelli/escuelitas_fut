"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function CheckoutConfirmation() {
  const router = useRouter();

  useEffect(() => {
    const checks = [1500, 4000, 8000, 15000].map((delay) => setTimeout(() => router.refresh(), delay));
    return () => checks.forEach(clearTimeout);
  }, [router]);

  return (
    <div className="mt-3 space-y-2">
      <p className="text-sm" role="status">Estamos confirmando la tarjeta con Stripe. El panel se habilitará cuando llegue la confirmación.</p>
      <button type="button" onClick={() => router.refresh()} className="text-sm font-medium underline">
        Volver a comprobar
      </button>
    </div>
  );
}
