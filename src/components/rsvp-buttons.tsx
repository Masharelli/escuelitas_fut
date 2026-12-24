import { respondCallup } from "@/app/padres/callups-actions";

type Rsvp = "pending" | "yes" | "no";

const base =
  "min-h-11 rounded-xl border px-3 py-1.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pitch";
const idle = "border-outline-variant bg-surface text-ink-soft hover:border-pitch/50";
const activeYes = "border-pitch/50 bg-primary-container text-on-primary-container";
const activeNo = "border-outline bg-surface-container text-ink";
const statusText = { pending: "Por confirmar", yes: "Asistencia confirmada", no: "No asistirá" };

/**
 * Botones de confirmación de asistencia para el tutor (asistirá / no asistirá).
 * Resalta la opción elegida. Cada botón envía la acción del servidor.
 */
export function RsvpButtons({
  callupId,
  rsvp,
  studentName,
}: {
  callupId: string;
  rsvp: Rsvp;
  studentName?: string;
}) {
  return (
    <form action={respondCallup} aria-label={studentName ? `Asistencia de ${studentName}` : "Confirmar asistencia"} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="callupId" value={callupId} />
      <p role="status" className="mr-auto flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
        {studentName}
        <span className={`rounded-md px-2 py-0.5 text-xs ${rsvp === "pending" ? "bg-tertiary-container text-on-tertiary-container" : "bg-primary-container text-on-primary-container"}`}>
          {statusText[rsvp]}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          data-plain
          type="submit"
          name="rsvp"
          value="yes"
          aria-pressed={rsvp === "yes"}
          className={`${base} ${rsvp === "yes" ? activeYes : idle}`}
        >
          Asistirá
        </button>
        <button
          data-plain
          type="submit"
          name="rsvp"
          value="no"
          aria-pressed={rsvp === "no"}
          className={`${base} ${rsvp === "no" ? activeNo : idle}`}
        >
          No asistirá
        </button>
      </div>
    </form>
  );
}
