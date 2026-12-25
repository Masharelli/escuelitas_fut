"use client";

import { useActionState } from "react";

import { createSession, updateSession, type FormState } from "./actions";
import { TextField, SelectField } from "@/components/form/fields";
import { SubmitButton } from "@/components/submit-button";

type Option = { value: string; label: string };

const inputClass =
  "w-full rounded-xl border border-ink/15 bg-white px-3.5 py-2.5 text-ink shadow-sm outline-none transition focus:border-pitch focus:ring-2 focus:ring-pitch/20";

type SessionDetails = {
  id: string;
  kind: string;
  title: string;
  /** Valor para el campo datetime-local. */
  startsAt: string;
  location: string | null;
};

function SessionFields({ session }: { session?: SessionDetails }) {
  return (
    <>
      <SelectField
        label="Tipo"
        name="kind"
        options={[
          { value: "training", label: "Entrenamiento" },
          { value: "event", label: "Evento" },
        ]}
        defaultValue={session?.kind ?? "training"}
        required
      />
      <TextField
        label="Título (opcional)"
        name="title"
        defaultValue={session?.title}
        placeholder="Ej. Entrenamiento técnico"
        required={false}
      />
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-ink">
          Fecha y hora
        </span>
        <input
          type="datetime-local"
          name="startsAt"
          defaultValue={session?.startsAt}
          className={inputClass}
          required
        />
      </label>
      <TextField
        label="Lugar (opcional)"
        name="location"
        defaultValue={session?.location ?? undefined}
        placeholder="Ej. Cancha 2"
        required={false}
      />
    </>
  );
}

export function EditSessionForm({ session }: { session: SessionDetails }) {
  const [state, action] = useActionState<FormState, FormData>(updateSession, undefined);
  return (
    <details>
      <summary className="cursor-pointer text-sm font-semibold text-pitch">Editar fecha, lugar y datos</summary>
      <form key={JSON.stringify(session)} action={action} className="mt-4 space-y-3">
        <input type="hidden" name="sessionId" value={session.id} />
        <SessionFields session={session} />
        <p className="text-xs text-ink-soft">
          Si cambias la fecha o el lugar de una sesión próxima, avisaremos a las familias.
        </p>
        <SubmitButton>Guardar cambios</SubmitButton>
      </form>
      <div className="mt-3">
        {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        {state?.ok && <p role="status" className="text-sm font-medium text-pitch">Cambios guardados.</p>}
      </div>
    </details>
  );
}

export function CreateSessionForm({ teams }: { teams: Option[] }) {
  const [state, action] = useActionState<FormState, FormData>(
    createSession,
    undefined
  );

  return (
    <form action={action} className="space-y-3">
      <SelectField
        label="Equipo"
        name="teamId"
        options={teams}
        placeholder={teams.length ? "Elige el equipo" : "Crea un equipo primero"}
        required
      />
      <SessionFields />
      {state?.error && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
      <SubmitButton>Crear sesión</SubmitButton>
    </form>
  );
}
