"use client";

import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";

import {
  createPlan,
  createOneOffCharge,
  previewOneOffCharge,
  createDiscount,
  generateCharges,
  setPaymentSchedule,
  type FormState,
} from "./actions";
import { TextField, SelectField, TextareaField } from "@/components/form/fields";
import { SubmitButton } from "@/components/submit-button";
import type { OneOffChargePreview } from "./operations";

function ErrorMsg({ state }: { state: FormState }) {
  if (!state?.error) return null;
  return (
    <p role="alert" className="text-sm text-red-700">
      {state.error}
    </p>
  );
}

type Option = { value: string; label: string };

const KIND_OPTIONS: Option[] = [
  { value: "monthly", label: "Cuota mensual" },
  { value: "enrollment", label: "Inscripción" },
  { value: "event", label: "Evento / torneo" },
  { value: "product", label: "Producto" },
];

export function CreatePlanForm({ categories, plan }: { categories: Option[]; plan?: { id: string; name: string; kind: string; amountCents: number; categoryId: string | null; description: string | null; annualRenewalStartsOn: string | null } }) {
  const [state, action] = useActionState<FormState, FormData>(
    createPlan,
    undefined
  );
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && !plan) ref.current?.reset();
  }, [state, plan]);

  return (
    <form ref={ref} action={action} className="space-y-3">
      {plan && <input type="hidden" name="id" value={plan.id} />}
      <TextField defaultValue={plan?.name} label="Nombre del plan" name="name" placeholder="Ej. Mensualidad Sub-10" />
      <SelectField label="Tipo de cobro" name="kind" defaultValue={plan?.kind} options={KIND_OPTIONS} required />
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" name="annualRenewal" defaultChecked={!!plan?.annualRenewalStartsOn} className="mt-1 accent-pitch" />
        <span>Renovar cada año (planes de inscripción)</span>
      </label>
      <TextField
        label="Monto (MXN)"
        name="amount"
        defaultValue={plan ? String(plan.amountCents / 100) : undefined}
        type="number"
        step="0.01"
        placeholder="500.00"
      />
      <SelectField
        label="Categoría (opcional)"
        name="categoryId"
        defaultValue={plan?.categoryId ?? ""}
        options={categories}
        placeholder={categories.length ? "Aplica a toda la escuela" : "Crea una categoría primero"}
        hint="Si eliges una categoría, la cuota aplica solo a esos alumnos."
      />
      <TextareaField
        label="Descripción (opcional)"
        name="description"
        defaultValue={plan?.description ?? ""}
        rows={2}
        placeholder="Detalles del plan…"
      />
      <ErrorMsg state={state} />
      {state?.ok && plan && <p role="status" className="text-sm text-pitch">Precio actualizado para los próximos cargos.</p>}
      <SubmitButton>{plan ? "Guardar cambios" : "Agregar plan"}</SubmitButton>
    </form>
  );
}

/** Alta de beca/promoción: descuento porcentual (beca 100% = gratis) o fijo. */
export function CreateDiscountForm({ discount }: { discount?: { id: string; name: string; kind: string; value: number } }) {
  const [state, action] = useActionState<FormState, FormData>(
    createDiscount,
    undefined
  );
  const ref = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState(discount?.kind ?? "percent");
  useEffect(() => {
    if (state?.ok && !discount) ref.current?.reset();
  }, [state, discount]);

  return (
    <form ref={ref} action={action} className="space-y-3">
      {discount && <input type="hidden" name="id" value={discount.id} />}
      <TextField
        defaultValue={discount?.name}
        label="Nombre"
        name="name"
        placeholder="Ej. Beca deportiva / Promo hermanos"
      />
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-ink">Tipo</span>
        <select
          name="kind"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          className="w-full rounded-xl border border-ink/15 bg-white px-3.5 py-2.5 text-ink shadow-sm outline-none transition focus:border-pitch focus:ring-2 focus:ring-pitch/20"
        >
          <option value="percent">Porcentaje de descuento</option>
          <option value="fixed">Monto fijo de descuento</option>
        </select>
      </label>
      <TextField
        label={kind === "percent" ? "Descuento (%)" : "Descuento (MXN)"}
        name="value"
        defaultValue={discount ? String(discount.kind === "fixed" ? discount.value / 100 : discount.value) : undefined}
        type="number"
        step={kind === "fixed" ? "0.01" : "1"}
        placeholder={kind === "percent" ? "50 (100 = beca completa)" : "200.00"}
      />
      {state?.ok && <p role="status" className="text-sm text-pitch">{discount ? "Beca/promoción actualizada ✓" : "Beca/promoción creada ✓"}</p>}
      <ErrorMsg state={state} />
      <SubmitButton>{discount ? "Guardar cambios" : "Crear beca/promoción"}</SubmitButton>
    </form>
  );
}

export function BillingScheduleForm({ generationDay, dueDay }: { generationDay: number; dueDay: number | null }) {
  const [state, action] = useActionState<FormState, FormData>(setPaymentSchedule, undefined);
  const [generation, setGeneration] = useState(String(generationDay));
  const [due, setDue] = useState(dueDay === null ? "" : String(dueDay));

  return (
    <form action={action} className="mt-3 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="min-w-0 text-sm font-medium">
          <span className="mb-1 block">Día de generación</span>
          <input
            type="number"
            name="generationDay"
            min={1}
            max={28}
            required
            value={generation}
            onChange={(event) => setGeneration(event.currentTarget.value)}
            className="md-field"
          />
        </label>
        <label className="min-w-0 text-sm font-medium">
          <span className="mb-1 block">Día de vencimiento</span>
          <input
            type="number"
            name="dueDay"
            min={Number(generation) || 1}
            max={28}
            value={due}
            onChange={(event) => setDue(event.currentTarget.value)}
            className="md-field"
          />
        </label>
      </div>
      <p className="text-sm text-ink-soft">Al generarse la cuota, se avisa a la familia. Si autorizó el autopago, se intenta al vencimiento de su cuota. Si la cuota no tiene vencimiento, se intenta desde el día de generación.</p>
      <p className="text-xs text-ink-soft">Días del 1 al 28. Deja el vencimiento vacío si tus cuotas no tienen fecha límite.</p>
      <ErrorMsg state={state} />
      {state?.ok && <p role="status" className="text-sm text-pitch">Calendario guardado.</p>}
      <SubmitButton inline>Guardar calendario</SubmitButton>
    </form>
  );
}

export function GenerateChargesForm({ currentPeriod, showMonthLink = true }: { currentPeriod: string; showMonthLink?: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(
    generateCharges,
    undefined
  );

  return (
    <form action={action} className="space-y-3">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-ink">Mes a generar</span>
        <input
          type="month"
          name="period"
          defaultValue={currentPeriod}
          className="w-full rounded-xl border border-ink/15 bg-white px-3.5 py-2.5 text-ink shadow-sm outline-none transition focus:border-pitch focus:ring-2 focus:ring-pitch/20"
        />
      </label>
      {state?.ok && state.period && (
        <p role="status" className="text-sm text-pitch">
          Mensualidades generadas.
          {showMonthLink && <> <Link href={`/admin/pagos?mes=${state.period}`} className="font-semibold underline underline-offset-4">Ver cargos del mes</Link></>}
        </p>
      )}
      <ErrorMsg state={state} />
      <SubmitButton>Generar mensualidades</SubmitButton>
    </form>
  );
}

export function CreateOneOffChargeForm({ categories, teams, students }: { categories: Option[]; teams: Option[]; students: Option[] }) {
  const [target, setTarget] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [review, setReview] = useState<{ preview: OneOffChargePreview; values: FormData } | null>(null);
  const [state, setState] = useState<FormState>();
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const values = review?.values ?? new FormData(form);
    setState(undefined);
    startTransition(async () => {
      try {
        if (!review) {
          const result = await previewOneOffCharge(values);
          if (result.preview) setReview({ preview: result.preview, values });
          else setState({ error: result.error });
          return;
        }
        values.set("previewVersion", review.preview.version);
        const result = await createOneOffCharge(undefined, values);
        setReview(null);
        setState(result);
        if (result?.ok) {
          form.reset();
          setTarget("");
          setSelected([]);
        }
      } catch {
        setState({ error: review ? "No pudimos confirmar el cobro. Revisa Pagos antes de volver a intentarlo." : "No pudimos preparar la vista previa. Inténtalo de nuevo." });
        setReview(null);
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <fieldset hidden={review !== null} disabled={pending || review !== null} className="min-w-0 space-y-3">
        <SelectField label="Tipo" name="kind" options={KIND_OPTIONS.filter(({ value }) => value !== "monthly")} required />
        <TextField label="Concepto" name="name" placeholder="Ej. Uniforme de torneo" />
        <TextField label="Importe por alumno (MXN)" name="amount" type="number" step="0.01" placeholder="350.00" />
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-ink">¿A quién se le cobra?</span>
          <select name="target" value={target} onChange={(event) => setTarget(event.target.value)} className="md-field" required>
            <option value="" disabled>Elige los destinatarios</option>
            <option value="students">Seleccionar alumnos</option>
            <option value="team">Un equipo completo</option>
            <option value="category">Una categoría</option>
            <option value="school">Todos los alumnos activos</option>
          </select>
        </label>
        {target === "category" && <SelectField label="Categoría" name="categoryId" options={categories} placeholder="Elige una categoría" required />}
        {target === "team" && <SelectField label="Equipo" name="teamId" options={teams} placeholder="Elige un equipo" required />}
        {target === "students" && <ChargeStudentSelection students={students} selected={selected} onChange={setSelected} />}
      </fieldset>
      {review && <ChargePreview preview={review.preview} />}
      <ErrorMsg state={state} />
      {state?.ok && <p role="status" className="text-sm text-pitch">Cobro creado en el mes actual.</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {review && <button type="button" className="md-button md-outlined" disabled={pending} onClick={() => setReview(null)}>Editar</button>}
        <button type="submit" className="md-button md-filled" disabled={pending}>
          {pending ? (review ? "Confirmando…" : "Preparando vista previa…") : review ? "Confirmar cobro" : "Revisar cobro"}
        </button>
      </div>
    </form>
  );
}

const currencyMXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

function ChargePreview({ preview }: { preview: OneOffChargePreview }) {
  return (
    <section aria-labelledby="charge-preview-heading" className="space-y-3 rounded-2xl border border-primary-container bg-surface-container p-4">
      <div>
        <h3 id="charge-preview-heading" className="font-display text-lg font-extrabold">Vista previa del cobro</h3>
        <p className="font-semibold">{preview.concept}</p>
        <p className="text-sm text-ink-soft">{preview.audience}</p>
      </div>
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between gap-2"><dt>Alumnos</dt><dd>{preview.recipientCount}</dd></div>
        <div className="flex justify-between gap-2"><dt>Importe por alumno</dt><dd>{currencyMXN.format(preview.amountCents / 100)}</dd></div>
        <div className="flex justify-between gap-2 border-t border-outline-variant pt-2 font-bold"><dt>Total a cobrar</dt><dd>{currencyMXN.format(preview.totalCents / 100)}</dd></div>
      </dl>
      {preview.studentNames.length > 0 && (
        <ul aria-label="Alumnos que recibirán el cobro" className="max-h-28 list-inside list-disc overflow-y-auto text-sm text-ink-soft">
          {preview.studentNames.map((name, index) => <li key={index}>{name}</li>)}
        </ul>
      )}
    </section>
  );
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function ChargeStudentSelection({ students, selected, onChange }: {
  students: Option[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const term = normalize(query.trim());
  const matches = students.filter(({ label }) => normalize(label).includes(term));

  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-semibold">Alumnos</legend>
      <label className="block text-sm">
        Buscar alumno
        <input type="search" className="md-field mt-1" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Escribe un nombre" />
      </label>
      <p role="status" className="text-sm text-ink-soft">{selected.length} {selected.length === 1 ? "alumno seleccionado" : "alumnos seleccionados"}</p>
      <div className="max-h-48 overflow-y-auto rounded-xl border border-outline-variant bg-surface">
        {matches.length === 0 && <p className="px-3 py-2 text-sm text-ink-soft">{students.length ? "Sin coincidencias" : "No hay alumnos activos"}</p>}
        {matches.map(({ value, label }) => <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 hover:bg-surface-container">
          <input type="checkbox" className="size-4 accent-pitch" checked={selected.includes(value)} onChange={(event) =>
            onChange(event.target.checked ? [...selected, value] : selected.filter((id) => id !== value))}
          />
          <span>{label}</span>
        </label>)}
      </div>
      {selected.map((id) => <input key={id} type="hidden" name="studentIds" value={id} />)}
    </fieldset>
  );
}
