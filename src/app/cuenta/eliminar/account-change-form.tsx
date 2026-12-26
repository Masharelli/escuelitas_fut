"use client";

import { useActionState } from "react";
import { confirmAccountChange } from "./actions";

type Props = {
  requiresPassword: boolean;
  transfer?: { schoolId: string; candidates: { id: string; label: string }[] };
};

export function AccountChangeForm({ requiresPassword, transfer }: Props) {
  const [state, action, pending] = useActionState(confirmAccountChange, {});
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="operation" value={transfer ? "transfer" : "delete"} />
      {transfer && (
        <label className="grid gap-2 text-sm font-semibold">
          Administrador que recibirá la dirección
          <input type="hidden" name="schoolId" value={transfer.schoolId} />
          <select name="recipient" defaultValue="" required className="rounded-xl border border-outline-variant bg-surface p-3">
            <option value="" disabled>Selecciona una cuenta</option>
            {transfer.candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.label}</option>)}
          </select>
        </label>
      )}
      {requiresPassword && (
        <label className="grid gap-2 text-sm font-semibold">
          Tu contraseña
          <input className="rounded-xl border border-outline-variant bg-surface p-3" type="password"
            name="password" autoComplete="current-password" maxLength={72} required />
        </label>
      )}
      <label className="flex items-start gap-3 text-sm">
        <input className="mt-0.5 h-4 w-4 shrink-0 accent-pitch" type="checkbox" name="confirm" required />
        {transfer
          ? "Confirmo que esta persona pasará a dirigir la organización y que mi acceso cambiará a administración."
          : "Confirmo que quiero eliminar mi cuenta y cerrar todas mis sesiones."}
      </label>
      {state.error && <p role="alert" className="text-sm font-semibold text-red-800">{state.error}</p>}
      {state.message && <p role="status" className="text-sm font-semibold text-pitch">{state.message}</p>}
      <button type="submit" disabled={pending}
        className={`min-h-11 justify-self-start rounded-xl px-4 py-2 text-sm font-bold text-white disabled:opacity-60 ${transfer ? "bg-pitch" : "bg-red-800"}`}>
        {pending ? "Procesando…" : transfer ? "Transferir dirección" : "Eliminar mi cuenta"}
      </button>
    </form>
  );
}
