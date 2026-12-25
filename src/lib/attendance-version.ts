import { createHash } from "node:crypto";

/** Los IDs de las filas cambian cada vez que se reemplaza la lista. */
export function attendanceVersion(
  sessionId: string,
  roster: readonly { id: string }[],
  rows: readonly { id: string }[]
) {
  return createHash("sha256").update(JSON.stringify([
    sessionId,
    roster.map((p) => p.id).sort(),
    rows.map((row) => row.id).sort(),
  ])).digest("base64url");
}

export class AttendanceConflict extends Error {
  constructor() {
    super("La lista o el plantel cambió. Recarga el pase de lista antes de editar.");
  }
}
