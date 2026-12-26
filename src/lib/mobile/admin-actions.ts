import { z } from "zod";
import * as alumnos from "@/app/admin/alumnos/operations";
import * as sesiones from "@/app/admin/asistencias/operations";
import * as equipos from "@/app/admin/equipos/operations";
import * as partidos from "@/app/admin/partidos/operations";
import * as torneos from "@/app/admin/torneos/operations";
import * as pagos from "@/app/admin/pagos/operations";
import * as gastos from "@/app/admin/gastos/operations";
import * as caja from "@/app/admin/finanzas/operations";
import * as usuarios from "@/app/admin/usuarios/operations";
import * as escuela from "@/app/admin/escuela/operations";
import * as leagueTeams from "@/app/admin/liga/equipos/operations";
import * as leagueSeasons from "@/app/admin/liga/temporadas/operations";
import { saveCallups } from "@/app/admin/callups-operations";
import type { AuthorizeAdministration } from "@/lib/administration-auth";
import { MobileApiError } from "@/lib/mobile/http";
import { markAllNotificationsRead } from "@/lib/notifications";
import { sportConfig, type Sport } from "@/lib/sports";

export type ControlType = "text" | "number" | "date" | "datetime" | "email" | "image" |
  "select" | "multi" | "check" | "hidden";
export type AdminField = { name: string; label: string; type?: ControlType; options?: string; required?: boolean };
type OperationResult = { ok?: boolean; error?: string; conflict?: boolean; preview?: pagos.OneOffChargePreview } | void;
type Handler = (auth: AuthorizeAdministration, data: FormData) => Promise<OperationResult>;
type WithFormState = (auth: AuthorizeAdministration, state: undefined, data: FormData) => Promise<OperationResult>;

const withForm = (fn: WithFormState): Handler => (auth, data) => fn(auth, undefined, data);
const input = (name: string, label: string, type: ControlType = "text", required = false): AdminField =>
  ({ name, label, ...(type !== "text" ? { type } : {}), ...(required ? { required } : {}) });
const option = (name: string, label: string, options: string, required = false): AdminField =>
  ({ ...input(name, label, "select", required), options });
const multi = (name: string, label: string, options: string): AdminField =>
  ({ ...input(name, label, "multi"), options });
const hidden = (name: string) => input(name, name, "hidden", true);
const number = (name: string, label: string) => input(name, label, "number");
const requiredText = (name: string, label: string) => input(name, label, "text", true);
const date = (name: string, label: string, required = false) => input(name, label, "date", required);
const schoolCategory = option("categoryId", "Categoría", "categories");
const team = option("teamId", "Equipo", "teams", true);
const recordId = hidden("id");
const oneOffChargeFields = [option("kind", "Tipo", "oneOffKinds", true), requiredText("name", "Concepto"),
  input("amount", "Importe por alumno (MXN)", "number", true), option("target", "Destinatarios", "chargeTargets", true),
  schoolCategory, option("teamId", "Equipo", "teams"), multi("studentIds", "Alumnos", "students"), input("studentId", "Alumno", "hidden")];

type Definition = {
  label: string;
  fields: AdminField[];
  handler: Handler;
  ownerOnly?: boolean;
  confirm?: string;
  roster?: "attendance" | "stats";
};
function action(label: string, fields: AdminField[], handler: Handler,
  config: Pick<Definition, "ownerOnly" | "confirm" | "roster"> = {}): Definition {
  return { label, fields, handler, ...config };
}
function remove(label: string, handler: Handler, fields = [recordId], ownerOnly = false) {
  return action(label, fields, handler, { ownerOnly, confirm: "Confirma la eliminación del registro." });
}

const studentFields = [
  requiredText("firstName", "Nombre"), requiredText("lastName", "Apellidos"),
  date("birthDate", "Nacimiento"), date("enrolledOn", "Inscripción"),
  date("reenrolledOn", "Última reinscripción"), schoolCategory, option("teamId", "Equipo", "teams"),
  input("sex", "Sexo"), input("nationality", "Nacionalidad"), input("curp", "CURP"),
  input("address", "Domicilio"), input("city", "Ciudad"), input("school", "Escuela de estudios"),
  input("position", "Posición"), option("dominantFoot", "Pie dominante", "feet"), input("jerseySize", "Talla"),
  input("bloodType", "Tipo de sangre"), input("allergies", "Alergias"),
  input("emergencyName", "Contacto de emergencia"), input("emergencyPhone", "Teléfono de emergencia"),
  input("guardianName", "Nombre del tutor"), input("guardianPhone", "Teléfono del tutor"),
  input("guardianEmail", "Correo del tutor", "email"), input("notes", "Notas internas"),
  input("photo", "Fotografía", "image"),
];
const matchFields = [
  requiredText("opponentName", "Rival"), input("kickoff", "Inicio", "datetime", true),
  option("isHome", "Sede", "home"), input("location", "Cancha"),
  input("mapUrl", "Enlace del mapa"), input("requiredUniform", "Uniforme requerido"),
];
const sessionFields = [
  option("kind", "Tipo de sesión", "sessionKinds", true), input("title", "Título"),
  input("startsAt", "Inicio", "datetime", true), input("location", "Cancha"),
];
const matchId = hidden("matchId");
const sessionId = hidden("sessionId");
const tournamentId = hidden("tournamentId");
const standingStats = [
  number("won", "Ganados"), number("drawn", "Empatados"),
  number("lost", "Perdidos"), number("goalsFor", "Goles anotados"), number("goalsAgainst", "Goles recibidos"),
];
const ownerOnly = { ownerOnly: true };

const seasonId = hidden("seasonId");
const leagueTeamId = option("teamId", "Equipo", "leagueTeams", true);
const leagueSeasonStatus = option("status", "Estado", "leagueSeasonStatus", true);
const leagueActions = {
  createLeagueTeam: action("Registrar equipo", [requiredText("name", "Nombre"), input("color", "Color"),
    input("managerName", "Responsable"), input("managerPhone", "Teléfono"), input("managerEmail", "Correo", "email")],
  withForm(leagueTeams.createLeagueTeam)),
  deleteLeagueTeam: remove("Eliminar equipo", leagueTeams.deleteLeagueTeam, [recordId], true),
  addRosterPlayer: action("Registrar jugador", [hidden("teamId"), requiredText("name", "Nombre"),
    input("number", "Dorsal"), input("position", "Posición")], withForm(leagueTeams.addRosterPlayer)),
  removeRosterPlayer: remove("Retirar jugador", leagueTeams.removeRosterPlayer, [recordId, hidden("teamId")]),
  createSeason: action("Crear temporada", [requiredText("name", "Nombre"), leagueSeasonStatus,
    date("startsOn", "Inicio"), date("endsOn", "Fin")], withForm(leagueSeasons.createSeason)),
  deleteSeason: action("Eliminar temporada", [recordId], leagueSeasons.deleteSeason, {
    ownerOnly: true, confirm: "Se eliminarán el calendario, los resultados y los cargos de inscripción.",
  }),
  setSeasonStatus: action("Cambiar estado", [recordId, leagueSeasonStatus], leagueSeasons.setSeasonStatus),
  registerTeam: action("Inscribir equipo", [seasonId, leagueTeamId], leagueSeasons.registerTeam),
  unregisterTeam: remove("Retirar equipo", leagueSeasons.unregisterTeam, [recordId, seasonId]),
  generateSchedule: action("Generar calendario", [seasonId], leagueSeasons.generateSchedule),
  clearSchedule: action("Borrar calendario", [seasonId], leagueSeasons.clearSchedule, {
    confirm: "Se eliminarán todos los partidos, resultados y estadísticas de la temporada.",
  }),
  saveLeagueResult: action("Guardar marcador", [matchId, seasonId,
    input("homeScore", "Marcador local", "number", true), input("awayScore", "Marcador visitante", "number", true)],
  leagueSeasons.saveLeagueResult),
  saveLeaguePlayerStats: action("Editar estadísticas", [matchId, recordId], leagueSeasons.saveLeaguePlayerStats),
  setRegistrationFee: action("Definir cuota de inscripción", [seasonId, number("fee", "Cuota por equipo")],
    leagueSeasons.setRegistrationFee, ownerOnly),
  generateRegistration: action("Generar cargos de inscripción", [seasonId], leagueSeasons.generateRegistration, ownerOnly),
  markRegistrationPaid: action("Registrar pago manual", [recordId, seasonId], leagueSeasons.markRegistrationPaid, {
    confirm: "Confirma que la liga recibió el pago de este equipo.",
  }),
  cancelRegistrationCharge: action("Cancelar inscripción por cobrar", [recordId, seasonId], leagueSeasons.cancelRegistrationCharge, {
    ownerOnly: true, confirm: "Confirma la cancelación del cargo de inscripción.",
  }),
} satisfies Record<string, Definition>;

export const adminActions = {
  ...leagueActions,
  markAdminNoticesRead: action("Marcar avisos como leídos", [], async (authorize) => {
    const { membership, session } = await authorize(["owner", "admin"]);
    await markAllNotificationsRead(session.user.id, [membership.schoolId]);
  }),
  createStudent: action("Registrar alumno", [...studentFields, option("discountId", "Beca inicial", "discounts"),
    number("scholarshipPaymentDay", "Día de pago con beca")], withForm(alumnos.createStudent)),
  updateStudent: action("Editar ficha", [recordId, ...studentFields], withForm(alumnos.updateStudent)),
  inviteGuardian: action("Crear invitación de tutor", [hidden("studentId")], alumnos.inviteGuardian),
  revokeGuardianInvitation: action("Revocar invitación", [hidden("studentId"), hidden("invitationId")],
    alumnos.revokeGuardianInvitation, { confirm: "Este enlace dejará de funcionar." }),
  setStudentStatus: action("Cambiar estado", [recordId, option("status", "Estado", "studentStatus", true)],
    alumnos.setStudentStatus, ownerOnly),
  deleteStudent: remove("Eliminar alumno", alumnos.deleteStudent, [recordId], true),
  createCategory: action("Agregar categoría", [requiredText("name", "Nombre"), number("birthYear", "Año de nacimiento")], withForm(equipos.createCategory)),
  deleteCategory: remove("Eliminar categoría", equipos.deleteCategory),
  createTeam: action("Agregar equipo", [requiredText("name", "Nombre"), schoolCategory, input("color", "Color del equipo")], withForm(equipos.createTeam)),
  deleteTeam: remove("Eliminar equipo", equipos.deleteTeam),
  inviteCoach: action("Asignar o invitar entrenador", [hidden("teamId"), input("email", "Correo", "email", true)], withForm(equipos.inviteCoach), ownerOnly),
  unassignCoach: action("Quitar entrenador del equipo", [recordId, hidden("teamId")], equipos.unassignCoach,
    { ownerOnly: true, confirm: "El entrenador perderá acceso a este equipo." }),
  createSession: action("Programar sesión", [team, ...sessionFields], withForm(sesiones.createSession)),
  updateSession: action("Editar sesión", [sessionId, ...sessionFields], withForm(sesiones.updateSession)),
  deleteSession: remove("Eliminar sesión", sesiones.deleteSession, [sessionId]),
  saveAttendance: action("Guardar pase de lista", [sessionId, hidden("version"), hidden("studentIds")],
    withForm(sesiones.saveAttendance), { roster: "attendance" }),
  createMatch: action("Programar partido", [team, ...matchFields, option("tournamentId", "Torneo", "tournaments")], withForm(partidos.createMatchInAgenda)),
  updateMatch: action("Editar partido", [matchId, ...matchFields], withForm(partidos.updateMatch)),
  setMatchStatus: action("Cambiar estado del partido", [matchId, option("status", "Estado", "matchStatus", true)], partidos.setMatchStatus),
  deleteMatch: remove("Eliminar partido", partidos.deleteMatch, [matchId]),
  saveResult: action("Guardar resultado y estadísticas", [matchId, hidden("studentIds"),
    number("ourScore", "Goles del equipo"), number("opponentScore", "Goles del rival")], withForm(partidos.saveResult), { roster: "stats" }),
  designateScorekeeper: action("Designar estadístico", [matchId, option("scorekeeperUserId", "Tutor", "scorekeepers")], partidos.designateScorekeeper),
  saveCallups: action("Guardar convocatoria", [hidden("target"), hidden("targetId"), multi("studentIds", "Jugadores convocados", "roster")],
    withForm(saveCallups)),
  createTournament: action("Crear torneo", [requiredText("name", "Nombre"), option("format", "Formato", "tournamentFormats", true),
    schoolCategory, date("startsOn", "Inicio"), date("endsOn", "Fin")], withForm(torneos.createTournament)),
  deleteTournament: remove("Eliminar torneo", torneos.deleteTournament),
  uploadResultsImage: action("Subir tabla oficial", [tournamentId, input("image", "Imagen", "image", true)], withForm(torneos.uploadResultsImage)),
  removeResultsImage: remove("Quitar tabla oficial", torneos.removeResultsImage, [tournamentId]),
  addStanding: action("Añadir rival a tabla", [tournamentId, requiredText("teamName", "Equipo"), input("isOurs", "Es nuestro equipo", "check"), ...standingStats],
    withForm(torneos.addStanding)),
  updateStanding: action("Editar posición", [tournamentId, recordId, ...standingStats], torneos.updateStanding),
  deleteStanding: remove("Quitar fila de la tabla", torneos.deleteStanding, [tournamentId, recordId]),
  markChargePaid: action("Registrar pago manual", [recordId], caja.markChargePaid, { confirm: "Confirma que la escuela recibió el pago." }),
  undoManualPayment: action("Deshacer pago manual", [recordId], caja.undoManualPayment,
    { confirm: "El cargo regresará a pendiente si el pago fue manual." }),
  cancelCharge: action("Cancelar cargo", [recordId], caja.cancelCharge, { ownerOnly: true, confirm: "Confirma la cancelación del cargo." }),
  markChargePending: action("Reabrir cargo", [recordId], caja.markChargePending, { ownerOnly: true, confirm: "El cargo volverá a aparecer como pendiente." }),
  createExpense: action("Registrar egreso", [option("category", "Concepto", "expenseKinds", true),
    requiredText("description", "Descripción"), number("amount", "Importe"), date("spentOn", "Fecha", true), schoolCategory, input("notes", "Notas")],
    withForm(gastos.createExpense)),
  deleteExpense: remove("Eliminar egreso", gastos.deleteExpense, [recordId], true),
  createPlan: action("Guardar plan", [input("id", "ID", "hidden"), requiredText("name", "Nombre"),
    option("kind", "Tipo", "chargeKinds", true), number("amount", "Importe"), schoolCategory,
    input("description", "Descripción"), input("annualRenewal", "Renovación anual", "check")], withForm(pagos.createPlan), ownerOnly),
  deletePlan: remove("Eliminar plan", pagos.deletePlan, [recordId], true),
  setPaymentSchedule: action("Guardar calendario", [number("generationDay", "Día de generación"),
    number("dueDay", "Día de vencimiento")], withForm(pagos.setPaymentSchedule), ownerOnly),
  generateCharges: action("Generar mensualidades", [requiredText("period", "Periodo (AAAA-MM)")], withForm(pagos.generateCharges)),
  previewOneOffCharge: action("Vista previa del cobro", oneOffChargeFields, pagos.previewOneOffCharge),
  createOneOffCharge: action("Nuevo cobro", [...oneOffChargeFields, input("previewVersion", "Vista previa", "hidden")],
    withForm(pagos.createOneOffCharge)),
  createDiscount: action("Guardar beca", [input("id", "ID", "hidden"), requiredText("name", "Nombre"),
    option("kind", "Tipo", "discountKinds", true), number("value", "Valor")], withForm(pagos.createDiscount), ownerOnly),
  deleteDiscount: remove("Eliminar beca", pagos.deleteDiscount, [recordId], true),
  assignDiscount: action("Asignar beca", [hidden("discountId"), multi("studentIds", "Alumnos", "students")], pagos.assignDiscount, ownerOnly),
  unassignDiscount: action("Retirar beca", [recordId], pagos.unassignDiscount, { ownerOnly: true, confirm: "El alumno perderá este descuento." }),
  setScholarshipPaymentDay: action("Cambiar vencimiento de beca", [hidden("studentId"), number("scholarshipPaymentDay", "Día de pago")],
    alumnos.setScholarshipPaymentDay, ownerOnly),
  inviteStaff: action("Invitar personal", [input("email", "Correo", "email", true),
    option("role", "Puesto", "staffRoles", true), option("teamId", "Equipo (para entrenadores)", "teams")], withForm(usuarios.inviteStaff), ownerOnly),
  revokeUserInvitation: action("Revocar invitación", [recordId], usuarios.revokeUserInvitation,
    { ownerOnly: true, confirm: "Este enlace dejará de funcionar." }),
  grantStaffAdministration: action("Otorgar administración", [recordId], usuarios.grantStaffAdministration,
    { ownerOnly: true, confirm: "Esta persona podrá operar el portal administrativo." }),
  removeStaffAccess: action("Retirar acceso", [recordId, option("role", "Acceso que quieres retirar", "staffRoles")],
    usuarios.removeStaffAccess, { ownerOnly: true, confirm: "Confirma el retiro del acceso seleccionado." }),
  updateSchool: action("Guardar perfil de escuela", [requiredText("name", "Nombre"), input("description", "Descripción"),
    input("phone", "Teléfono"), input("email", "Correo", "email"), input("address", "Domicilio"),
    input("city", "Ciudad"), input("primaryColor", "Color principal"), input("logo", "Escudo", "image")],
    withForm(escuela.updateSchool), ownerOnly),
} satisfies Record<string, Definition>;

export type AdminAction = keyof typeof adminActions;
export const adminActionNames: readonly AdminAction[] = Object.keys(adminActions) as AdminAction[];

function fieldsFor(key: AdminAction, fields: AdminField[], sport?: Sport) {
  if (key !== "saveLeaguePlayerStats" || !sport) return fields;
  return [...fields, ...sportConfig(sport).playerStats.map(({ key, label }) => number(key, label))];
}

export function publicAdminForm(key: AdminAction, sport?: Sport) {
  const { label, fields, confirm } = adminActions[key] as Definition;
  return { label, fields: fieldsFor(key, fields, sport), ...(confirm ? { confirm } : {}) };
}

const actionInput = z.object({
  values: z.record(z.string().max(160), z.union([z.string().max(4000), z.array(z.string().max(200)).max(300)])),
  image: z.object({
    name: z.string().max(200), mime: z.enum(["image/jpeg", "image/png", "image/webp"]),
    base64: z.base64().max(5592408),
  }).strict().optional(),
}).strict();

function invalid(message = "Revisa los datos de la operación.") {
  return new MobileApiError(422, "INVALID_ADMIN_ACTION", message);
}

export async function runAdminAction(key: string, authorize: AuthorizeAdministration, request: Request, sport?: Sport) {
  if (!Object.hasOwn(adminActions, key) || Object.hasOwn(leagueActions, key) !== Boolean(sport)) {
    throw new MobileApiError(404, "NOT_FOUND", "Operación no disponible.");
  }
  const spec: Definition = adminActions[key as AdminAction];
  // La regla de la operación compartida vuelve a verificar el permiso antes de escribir.
  await authorize(spec.ownerOnly ? ["owner"] : ["owner", "admin"]);
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) throw invalid();
  const payload = await readAdminBody(request);
  const parsed = actionInput.safeParse(payload);
  if (!parsed.success) throw invalid();

  const form = new FormData();
  const fields = fieldsFor(key as AdminAction, spec.fields, sport);
  const allowed = new Map(fields.map((field) => [field.name, field]));
  const { values, image } = parsed.data;
  for (const field of fields) {
    if (field.required && field.type !== "image" && (typeof values[field.name] !== "string" || !values[field.name])) {
      throw invalid(`Completa ${field.label}.`);
    }
  }
  const players = typeof values.studentIds === "string" ? values.studentIds.split(",").filter(Boolean) : [];
  if (spec.roster && (players.length > 300 || new Set(players).size !== players.length)) throw invalid();
  for (const [name, value] of Object.entries(values)) {
    const field = allowed.get(name);
    if (!field) {
      const dynamic = /^(status|note|goals|assists|yellow|red|min)_(.+)$/.exec(name);
      const prefix = dynamic?.[1];
      if (
        !spec.roster || !dynamic || !players.includes(dynamic[2]) || typeof value !== "string" ||
        (spec.roster === "attendance" ? !["status", "note"].includes(prefix!) : ["status", "note"].includes(prefix!))
      ) throw invalid();
      if (prefix === "status" && !["present", "absent", "late", "excused"].includes(value)) throw invalid("Estado de asistencia inválido.");
      if (prefix !== "status" && prefix !== "note" && !/^\d{0,4}$/.test(value)) throw invalid("Estadística inválida.");
      form.set(name, value);
      continue;
    }
    if (field.type === "multi") {
      if (!Array.isArray(value) || new Set(value).size !== value.length) throw invalid();
      for (const item of value) form.append(name, item);
      continue;
    }
    if (typeof value !== "string" || field.type === "image") throw invalid();
    if ((name === "status" && key === "setStudentStatus" && !["active", "inactive"].includes(value)) ||
        (name === "status" && key === "setMatchStatus" && !["scheduled", "postponed", "canceled"].includes(value)) ||
        (name === "status" && key === "setSeasonStatus" && !["upcoming", "active", "finished"].includes(value))) {
      throw invalid("Estado inválido.");
    }
    if (key === "saveLeagueResult" && ["homeScore", "awayScore"].includes(name) && !/^\d{1,4}$/.test(value)) {
      throw invalid("Escribe un marcador entero entre 0 y 9999.");
    }
    if (value && field.type === "date" && !z.iso.date().safeParse(value).success) throw invalid("Fecha inválida.");
    if (value && field.type === "datetime" && (
      !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) ||
      !z.iso.date().safeParse(value.slice(0, 10)).success
    )) throw invalid("Fecha y hora inválidas.");
    if (value && ((field.type === "number" && !/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) ||
        (field.type === "check" && value !== "on"))) throw invalid();
    form.set(name, value);
  }
  if (key === "createStudent" || key === "updateStudent") {
    if (!form.has("guardianEmail")) form.set("guardianEmail", "");
  }
  const imageField = fields.find((field) => field.type === "image");
  if (imageField?.required && !image) throw invalid("Selecciona una imagen.");
  if (image) {
    if (!imageField) throw invalid();
    const bytes = Buffer.from(image.base64, "base64");
    if (!bytes.length || bytes.length > 4 * 1024 * 1024) throw invalid("La imagen debe pesar hasta 4 MB.");
    form.set(imageField.name, new File([new Uint8Array(bytes)], image.name, { type: image.mime }));
  }
  const result = await spec.handler(authorize, form);
  if (result?.error) {
    if (result.conflict) throw new MobileApiError(409, "ATTENDANCE_CONFLICT", result.error);
    throw invalid(result.error);
  }
  return { ok: true, ...(result?.preview ? { preview: result.preview } : {}) };
}

async function readAdminBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw invalid();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > 6 * 1024 * 1024) {
      await reader.cancel();
      throw invalid("El contenido excede el tamaño permitido.");
    }
    chunks.push(part.value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw invalid();
  }
}
