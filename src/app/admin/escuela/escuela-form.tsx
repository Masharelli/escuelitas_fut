"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";

import { SchoolCrest } from "@/components/brand/school-crest";
import { TextField } from "@/components/form/fields";
import { PortalIcon } from "@/components/portal/portal-icon";
import { SubmitButton } from "@/components/submit-button";
import { Card, PageHeader, SecondaryLink } from "@/components/ui";
import { updateSchool, type FormState } from "./actions";

type School = {
  name: string;
  logoUrl: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  primaryColor: string | null;
};

const primaryButton = "rounded-xl [--admin-button-fill:var(--color-pitch)] [--admin-button-hover:var(--color-pitch-deep)] [--admin-button-ink:white] has-[>button:focus-visible]:outline-2 has-[>button:focus-visible]:outline-offset-2 has-[>button:focus-visible]:outline-pitch";

export function EscuelaForm({ school }: { school: School }) {
  const [state, formAction] = useActionState<FormState, FormData>(updateSchool, undefined);
  const [color, setColor] = useState(() => colorInputValue(school.primaryColor));

  return (
    <form
      action={formAction}
      // React intenta restablecer el formulario aunque el servidor devuelva un error de validación.
      onReset={(event) => event.preventDefault()}
      className="@container mx-auto w-full max-w-[80rem]"
    >
      <PageHeader
        title={<span className="sm:text-5xl">Mi escuela</span>}
        subtitle="Edita el perfil y los datos de contacto."
        action={
          <div className="grid gap-2 @min-[46rem]:flex @min-[46rem]:flex-wrap @min-[46rem]:justify-end">
            <SecondaryLink href="/admin/escuela/historial">Historial de actividad</SecondaryLink>
            <div className={`hidden @min-[46rem]:block ${primaryButton}`}>
              <SubmitButton inline>Guardar cambios</SubmitButton>
            </div>
          </div>
        }
      />

      <div className="hidden @min-[46rem]:block">
        <SaveMessage state={state} />
      </div>

      <Card padded={false}>
        <div className="grid @min-[46rem]:grid-cols-[minmax(12rem,1fr)_minmax(0,3fr)]">
          <nav aria-label="Secciones del perfil" className="min-w-0 border-b border-outline-variant @min-[46rem]:border-e @min-[46rem]:border-b-0">
            <div className="p-2 @min-[46rem]:sticky @min-[46rem]:top-4 @min-[46rem]:p-3">
              <a
                href="#identidad"
                aria-current="location"
                className="flex min-h-12 items-center gap-2.5 rounded-xl bg-primary-container px-3 py-2 text-sm font-semibold text-on-primary-container @min-[46rem]:min-h-14 @min-[46rem]:text-base @min-[46rem]:shadow-[inset_3px_0_0_var(--color-pitch)]"
              >
                <PortalIcon icon="school" size={19} />
                Identidad
              </a>
            </div>
          </nav>
          <div className="@container min-w-0 divide-y divide-outline-variant px-4 sm:px-6">
            <section id="identidad" aria-labelledby="identidad-titulo" tabIndex={-1} className="scroll-mt-4 py-5 sm:py-6">
              <h2 id="identidad-titulo" className="mb-4 font-display text-xl font-extrabold sm:text-2xl">Identidad</h2>
              <CrestUpload key={school.logoUrl} name={school.name} logoUrl={school.logoUrl} />
              <div className="grid gap-4 @min-[32rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <TextField label="Nombre de la escuela" name="name" defaultValue={school.name} />
                <label className="block min-w-0">
                  <span id="color-equipo-titulo" className="mb-2 block text-sm font-semibold">Color del equipo</span>
                  <span className="flex min-h-13 cursor-pointer items-center gap-2.5 rounded-lg border border-outline bg-surface px-3 focus-within:border-pitch">
                    <input
                      type="color"
                      name="primaryColor"
                      aria-labelledby="color-equipo-titulo"
                      value={color}
                      onChange={(event) => setColor(event.target.value)}
                      className="size-7 shrink-0 cursor-pointer appearance-none rounded-md border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch [&::-moz-color-swatch]:rounded-md [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-md [&::-webkit-color-swatch]:border-0"
                    />
                    <span aria-hidden="true" className="font-medium tabular-nums">{color.toUpperCase()}</span>
                  </span>
                </label>
              </div>
            </section>

            <section id="contacto" aria-labelledby="contacto-titulo" tabIndex={-1} className="scroll-mt-4 py-5 sm:py-6">
              <h2 id="contacto-titulo" className="mb-4 font-display text-xl font-extrabold sm:text-2xl">Contacto y ubicación</h2>
              <div className="grid gap-4 @min-[32rem]:grid-cols-2">
                <TextField label="Teléfono" name="phone" type="tel" autoComplete="tel" placeholder="55 1234 5678" required={false} defaultValue={school.phone ?? undefined} />
                <TextField label="Correo de contacto" name="email" type="email" autoComplete="email" placeholder="contacto@escuela.com" required={false} defaultValue={school.email ?? undefined} />
                <TextField label="Dirección" name="address" placeholder="Calle, número, colonia" required={false} defaultValue={school.address ?? undefined} />
                <TextField label="Ciudad" name="city" required={false} defaultValue={school.city ?? undefined} />
              </div>
            </section>

            <section id="descripcion" aria-labelledby="descripcion-titulo" tabIndex={-1} className="scroll-mt-4 py-5 sm:py-6">
              <h2 id="descripcion-titulo" className="mb-4 font-display text-xl font-extrabold sm:text-2xl">
                <label htmlFor="escuela-descripcion">Descripción</label>
              </h2>
              <textarea
                id="escuela-descripcion"
                name="description"
                placeholder="Cuéntale a los papás sobre tu escuela…"
                defaultValue={school.description ?? undefined}
                rows={3}
                className="md-field resize-y"
              />
            </section>
          </div>
        </div>
      </Card>

      <div className="mt-4 @min-[46rem]:hidden">
        <SaveMessage state={state} />
        <div className={primaryButton}><SubmitButton>Guardar cambios</SubmitButton></div>
      </div>
    </form>
  );
}

function CrestUpload({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const [fileName, setFileName] = useState("");
  const { pending } = useFormStatus();

  return (
    <div className="mb-5 flex flex-wrap items-center gap-4 sm:gap-5">
      <SchoolCrest name={name} logoUrl={logoUrl} size={96} />
      <div className="min-w-0 flex-[1_1_9rem]">
        <label className="relative inline-flex min-h-11 max-w-full items-center rounded-xl border border-outline-variant bg-surface px-3 py-2 text-sm font-semibold text-pitch focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-pitch hover:border-pitch hover:bg-surface-container has-disabled:opacity-60">
          Cambiar escudo
          <input
            type="file"
            name="logo"
            accept="image/png,image/jpeg,image/webp"
            aria-describedby="escudo-formatos"
            disabled={pending}
            onChange={(event) => setFileName(event.currentTarget.files?.[0]?.name ?? "")}
            className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          />
        </label>
        <p id="escudo-formatos" className="mt-2 text-xs text-ink-soft">PNG, JPG o WEBP, hasta 4 MB.</p>
        {fileName && <p className="mt-1 text-sm text-ink-soft wrap-anywhere">{fileName}</p>}
      </div>
    </div>
  );
}

function SaveMessage({ state }: { state: FormState }) {
  if (state?.error) {
    return <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</p>;
  }
  if (state?.ok) {
    return <p role="status" className="mb-3 rounded-xl border border-outline-variant bg-primary-container/60 px-4 py-3 text-sm font-medium text-on-primary-container">Cambios guardados.</p>;
  }
  return null;
}

function colorInputValue(color: string | null) {
  if (color && /^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
  if (color && /^#[0-9a-f]{3}$/i.test(color)) {
    return "#" + [...color.slice(1).toLowerCase()].map((digit) => digit.repeat(2)).join("");
  }
  return "#0e6e37";
}
