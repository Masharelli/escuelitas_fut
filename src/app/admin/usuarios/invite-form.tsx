"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { SelectField, TextField } from "@/components/form/fields";
import { ActionDialog } from "@/components/portal/action-dialog";
import { SubmitButton } from "@/components/submit-button";
import { inviteStaff } from "./actions";

type Option = { id: string; name: string };
const roles = [
  { value: "admin", label: "Administrador" },
  { value: "coach", label: "Entrenador" },
];

export function StaffInviteDialog({ teams }: { teams: Option[] }) {
  return (
    <ActionDialog title="Invitar usuario" primary>
      <StaffInviteForm teams={teams} />
    </ActionDialog>
  );
}

function StaffInviteForm({ teams }: { teams: Option[] }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [role, setRole] = useState("admin");
  const [state, action] = useActionState(inviteStaff, undefined);

  useEffect(() => {
    if (state?.ok) {
      form.current?.closest("dialog")?.close();
      router.replace("/admin/usuarios?vista=invitaciones", { scroll: false });
    }
  }, [state, router]);

  return (
    <form ref={form} action={action} className="space-y-4">
      <label className="block">
        <span className="mb-2 block text-sm font-semibold">Rol</span>
        <select name="role" value={role} onChange={(event) => setRole(event.target.value)} className="md-field">
          {roles.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <p className="text-sm text-ink-soft">
        {role === "coach"
          ? "El entrenador gestiona asistencias, convocatorias y partidos de sus equipos asignados."
          : "El administrador registra pagos, gastos y alumnos. Los precios, becas y finanzas globales quedan reservados al dueño."}
      </p>
      <TextField label="Correo del usuario" name="email" type="email" />
      {role === "coach" && (
        <SelectField
          label="Equipo"
          name="teamId"
          options={teams.map(({ id, name }) => ({ value: id, label: name }))}
          placeholder={teams.length ? "Selecciona un equipo" : "Crea un equipo primero"}
          required
        />
      )}
      {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <SubmitButton>Crear invitación</SubmitButton>
    </form>
  );
}
