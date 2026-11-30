"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { assignDiscount } from "../pagos/actions";
import { matchesStudent } from "./student-search";

export function ScholarshipDialog({ title, trigger, className = "md-outlined", children }: {
  title: string;
  trigger: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className={`md-button ${className}`}
        aria-haspopup="dialog"
        aria-controls={id}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        {trigger}
      </button>
      <dialog
        id={id}
        ref={dialog}
        aria-labelledby={`${id}-title`}
        onClose={() => setOpen(false)}
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl border border-outline-variant bg-surface p-5 text-ink shadow-xl backdrop:bg-ink/45 sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id={`${id}-title`} className="font-display text-xl font-bold">{title}</h2>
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

export function AssignmentForm({ discountId, students }: {
  discountId: string;
  students: { id: string; name: string }[];
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const availableIds = new Set(students.map(({ id }) => id));
  const selectedIds = selected.filter((id) => availableIds.has(id));
  const matches = students.filter(({ name }) => matchesStudent(name, query));

  return (
    <form action={async (data) => {
      await assignDiscount(data);
      setSelected([]);
      setSaved(true);
    }} className="space-y-3">
      <input type="hidden" name="discountId" value={discountId} />
      {selectedIds.map((id) => <input key={id} type="hidden" name="studentIds" value={id} />)}
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Buscar alumno</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder="Nombre o apellido"
          className="md-field"
        />
      </label>
      {matches.length ? (
        <ul className="max-h-60 divide-y divide-outline-variant overflow-y-auto rounded-xl border border-outline-variant">
          {matches.map(({ id, name }) => (
            <li key={id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-surface-container">
                <input
                  type="checkbox"
                  checked={selected.includes(id)}
                  className="size-4 shrink-0 accent-pitch"
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setSelected((current) => checked ? [...current, id] : current.filter((value) => value !== id));
                    setSaved(false);
                  }}
                />
                {name}
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-surface-container px-3 py-3 text-sm text-ink-soft">
          {students.length ? "No encontramos alumnos con ese nombre." : "No hay más alumnos disponibles para esta beca."}
        </p>
      )}
      {saved && <p role="status" className="text-sm font-medium text-pitch">Asignación guardada.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span aria-live="polite" className="text-sm text-ink-soft">
          {selectedIds.length} {selectedIds.length === 1 ? "alumno seleccionado" : "alumnos seleccionados"}
        </span>
        <AssignButton disabled={selectedIds.length === 0} />
      </div>
    </form>
  );
}

function AssignButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={disabled || pending} className="md-button md-tonal">
      {pending ? "Asignando…" : "Asignar beca"}
    </button>
  );
}
