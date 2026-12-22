"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { AddButtonLabel } from "@/components/ui";

export function ActionDialog({ title, primary = false, children }: {
  title: string;
  primary?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        data-plain
        aria-haspopup="dialog"
        aria-controls={id}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
        className={`inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch ${primary ? "w-full border-pitch bg-pitch text-white hover:bg-pitch-deep sm:w-auto sm:px-5 sm:text-base" : "border-outline-variant bg-surface text-pitch hover:border-pitch hover:bg-surface-container"}`}
      >
        <AddButtonLabel>{title}</AddButtonLabel>
      </button>
      <dialog
        id={id}
        ref={dialog}
        aria-labelledby={`${id}-titulo`}
        onClose={() => setOpen(false)}
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-outline-variant bg-surface p-4 text-ink shadow-xl backdrop:bg-ink/45 sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id={`${id}-titulo`} className="font-display text-xl font-extrabold">{title}</h2>
          <button type="button" aria-label="Cerrar" className="md-icon-button" onClick={() => dialog.current?.close()}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {open && children}
      </dialog>
    </>
  );
}
