"use client";

import { useActionState, useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { createMatch, createMatchInAgenda, updateMatch, type FormState } from "./actions";
import { TextField, SelectField } from "@/components/form/fields";
import { PortalIcon } from "@/components/portal/portal-icon";
import { SubmitButton } from "@/components/submit-button";

type Option = { value: string; label: string };

function ErrorMsg({ state }: { state: FormState }) {
  if (!state?.error) return null;
  return (
    <p role="alert" className="text-sm text-red-700">
      {state.error}
    </p>
  );
}

const inputClass =
  "w-full rounded-xl border border-ink/15 bg-white px-3.5 py-2.5 text-ink shadow-sm outline-none transition focus:border-pitch focus:ring-2 focus:ring-pitch/20";

export function ScheduleMatchDialog({ teams, tournaments }: { teams: Option[]; tournaments: Option[] }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const onSaved = useCallback(() => {
    dialog.current?.close();
    router.replace("/admin/partidos", { scroll: false });
  }, [router]);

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
        className="inline-flex min-h-12 items-center gap-2.5 rounded-xl bg-pitch px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-pitch-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch sm:px-5 sm:text-base"
      >
        <PortalIcon icon="calendar" size={21} />
        Agendar partido
      </button>
      <dialog
        id={id}
        ref={dialog}
        aria-labelledby={`${id}-titulo`}
        onClose={() => setOpen(false)}
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl border border-outline-variant bg-surface p-5 text-ink shadow-xl backdrop:bg-ink/45 sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id={`${id}-titulo`} className="font-display text-xl font-extrabold">Agendar partido</h2>
          <button type="button" aria-label="Cerrar" className="md-icon-button" onClick={() => dialog.current?.close()}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {open ? <CreateMatchForm teams={teams} tournaments={tournaments} onSaved={onSaved} /> : null}
      </dialog>
    </>
  );
}

type MatchDetails = {
  id: string;
  opponentName: string;
  /** Valor para el campo datetime-local. */
  kickoff: string;
  isHome: boolean;
  location: string | null;
  mapUrl: string | null;
  requiredUniform: string | null;
};

function MatchFields({ match }: { match?: MatchDetails }) {
  return (
    <>
      <TextField label="Rival" name="opponentName" placeholder="Ej. Deportivo Tonalá" defaultValue={match?.opponentName} />
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-ink">Fecha y hora</span>
        <input type="datetime-local" name="kickoff" className={inputClass} defaultValue={match?.kickoff} required />
      </label>
      <SelectField
        label="Sede"
        name="isHome"
        options={[
          { value: "home", label: "Local (en casa)" },
          { value: "away", label: "Visitante" },
        ]}
        defaultValue={match?.isHome === false ? "away" : "home"}
        required
      />
      <TextField
        label="Cancha / lugar (opcional)"
        name="location"
        defaultValue={match?.location ?? undefined}
        placeholder="Ej. Unidad Deportiva Tonalá"
        required={false}
      />
      <TextField
        label="Enlace de ubicación (opcional)"
        name="mapUrl"
        defaultValue={match?.mapUrl ?? undefined}
        placeholder="Pega un enlace de Google Maps"
        required={false}
      />
      <TextField
        label="Uniforme requerido (opcional)"
        name="requiredUniform"
        defaultValue={match?.requiredUniform ?? undefined}
        placeholder="Ej. Jersey blanco, short azul"
        required={false}
      />
    </>
  );
}

export function EditMatchForm({ match }: { match: MatchDetails }) {
  const [state, action] = useActionState<FormState, FormData>(updateMatch, undefined);
  return (
    <details>
      <summary className="cursor-pointer text-sm font-semibold text-pitch">Editar fecha, lugar y datos</summary>
      <form key={JSON.stringify(match)} action={action} className="mt-4 space-y-3">
        <input type="hidden" name="matchId" value={match.id} />
        <MatchFields match={match} />
        <p className="text-xs text-ink-soft">
          Si cambias la fecha o el lugar de un partido próximo, avisaremos a las familias. Las respuestas a la convocatoria se conservan.
        </p>
        <SubmitButton>Guardar cambios</SubmitButton>
      </form>
      <div className="mt-3">
        <ErrorMsg state={state} />
        {state?.ok && <p role="status" className="text-sm font-medium text-pitch">Cambios guardados.</p>}
      </div>
    </details>
  );
}

export function CreateMatchForm({
  teams,
  tournaments,
  onSaved,
}: {
  teams: Option[];
  tournaments: Option[];
  onSaved?: () => void;
}) {
  const [state, action] = useActionState<FormState, FormData>(
    onSaved ? createMatchInAgenda : createMatch,
    undefined
  );
  useEffect(() => {
    if (state?.ok) onSaved?.();
  }, [state, onSaved]);

  return (
    <form action={action} className="space-y-3">
      <SelectField
        label="Equipo"
        name="teamId"
        options={teams}
        placeholder={teams.length ? "Elige el equipo" : "Crea un equipo primero"}
        required
      />
      <MatchFields />
      {tournaments.length > 0 && (
        <SelectField
          label="Torneo (opcional)"
          name="tournamentId"
          options={tournaments}
          placeholder="Amistoso / sin torneo"
        />
      )}
      <ErrorMsg state={state} />
      <SubmitButton>Agendar partido</SubmitButton>
    </form>
  );
}
