"use client";

import { useRouter } from "next/navigation";
import { startTransition, useOptimistic } from "react";

import { PortalIcon } from "@/components/portal/portal-icon";
import { isBillingPeriod } from "@/lib/billing-rules";

const monthLabel = new Intl.DateTimeFormat("es-MX", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function OverviewMonthPicker({ month }: { month: string }) {
  const router = useRouter();
  const [selected, setSelected] = useOptimistic(month);
  const label = monthLabel.format(new Date(`${selected || month}-01T00:00:00Z`));

  return (
    <div className="group relative flex min-h-12 w-full min-w-0 items-center rounded-xl border border-outline-variant bg-surface @min-[38rem]:w-48">
      <span aria-hidden="true" className="pointer-events-none flex w-full items-center justify-between gap-2 px-3.5 text-sm font-semibold group-focus-within:opacity-0">
        <span className="first-letter:uppercase">{label}</span>
        <span className="text-pitch"><PortalIcon icon="calendar" size={18} /></span>
      </span>
      <input
        aria-label="Filtrar por mes"
        type="month"
        lang="es-MX"
        min="1000-01"
        max="9999-12"
        value={selected}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (value && !isBillingPeriod(value)) return;
          startTransition(() => {
            setSelected(value);
            router.replace(value ? `/admin?mes=${value}` : "/admin", { scroll: false });
          });
        }}
        className="absolute inset-0 h-full w-full cursor-pointer rounded-xl bg-surface px-3.5 text-base text-ink opacity-0 focus:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch sm:text-sm"
      />
    </div>
  );
}
