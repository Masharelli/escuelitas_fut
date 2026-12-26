"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { PortalIcon } from "@/components/portal/portal-icon";
import { AddButtonLabel } from "@/components/ui";
import { CreateOneOffChargeForm, GenerateChargesForm } from "./forms";

type Option = { value: string; label: string };

export function PaymentCreationControls({ categories, teams, students, period, showMonthLink }: {
  categories: Option[];
  teams: Option[];
  students: Option[];
  period: string;
  showMonthLink: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <PaymentDialog title="Nuevo cobro" description="Crea un cargo de inscripción, torneo o producto." primary>
        <CreateOneOffChargeForm categories={categories} teams={teams} students={students} />
      </PaymentDialog>
      <PaymentDialog title="Generar mensualidades" description="Aplica los planes activos al mes que elijas.">
        <GenerateChargesForm key={period} currentPeriod={period} showMonthLink={showMonthLink} />
      </PaymentDialog>
    </div>
  );
}

function PaymentDialog({ title, description, children, primary = false }: {
  title: string;
  description: string;
  children: ReactNode;
  primary?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  return (
    <>
      <button type="button" className={primary ? "md-button md-filled" : "md-button md-outlined"} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        {primary ? <AddButtonLabel>{title}</AddButtonLabel> : title}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border border-outline-variant bg-surface p-5 text-ink shadow-xl backdrop:bg-ink/45 sm:p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="font-display text-xl font-extrabold">{title}</h2>
            <p className="mt-1 text-sm text-ink-soft">{description}</p>
          </div>
          <button type="button" aria-label="Cerrar" className="md-icon-button" onClick={() => dialog.current?.close()}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {children}
      </dialog>
    </>
  );
}

export function PaymentMonthField({ period, label, filters }: { period: string; label: string; filters: string }) {
  const router = useRouter();
  const [value, setValue] = useState(period);

  return (
    <label className="flex min-w-0 items-center gap-1.5 px-2 sm:gap-2 sm:px-3">
      <PortalIcon icon="calendar" size={18} />
      <input
        type="month"
        lang="es-MX"
        min="1000-01"
        max="9999-12"
        aria-label={`Mes de cobro, ${label}`}
        value={value}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setValue(next);
          if (!next || !event.currentTarget.validity.valid || next === period) return;
          const query = new URLSearchParams(filters);
          query.set("mes", next);
          router.push(`/admin/pagos?${query}`);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.value || !event.currentTarget.validity.valid) setValue(period);
        }}
        className="h-12 min-w-0 flex-1 bg-transparent text-base font-semibold text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pitch sm:text-sm"
      />
    </label>
  );
}
