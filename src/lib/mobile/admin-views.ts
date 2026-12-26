import { and, asc, desc, eq, gte, ilike, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activityLog, attendance, charges, coachTeams, discounts as discountsTable, expenses, guardianInvitations, matchPlayerStats, matches, memberships,
  notifications, staffInvitations, studentDiscounts, students, tournamentStandings, trainingSessions,
} from "@/db/schema";
import { attendanceVersion } from "@/lib/attendance-version";
import {
  CHARGE_STATUS_LABELS, KIND_LABELS, effectiveMonth, formatDueDate, formatMoney,
  isManualPayment, isOverdue, pendingBalance, scholarshipLabel,
} from "@/lib/billing";
import { isBillingPeriod } from "@/lib/billing-rules";
import { getCallupsForMatch, getCallupsForSession, RSVP_LABELS } from "@/lib/callups";
import { formatKickoff, rankTournamentStandings } from "@/lib/competition";
import { formatStartsAtLocal } from "./family-agenda";
import { EXPENSE_CATEGORY_LABELS, EXPENSE_CATEGORY_OPTIONS, financeSummary, monthOf, profitByCategory } from "@/lib/finance";
import { getTeamGuardianUsers } from "@/lib/guardians";
import { hasInstitutionAccess, institutionAccess, institutionDate } from "@/lib/plan";
import type { Sport } from "@/lib/sports";
import { tenantDb } from "@/lib/tenant-db";
import { waLink } from "@/lib/whatsapp";
import { adminActions, publicAdminForm, type AdminAction } from "./admin-actions";
import type { requireMobileAdministration } from "./admin-scope";
import { MobileApiError } from "./http";

type Scope = Awaited<ReturnType<typeof requireMobileAdministration>>;
type Option = { value: string; label: string };
type Values = Record<string, string>;
export type AdminViewRow = {
  id: string; title: string; subtitle?: string; actions?: AdminAction[];
  destination?: string; values?: Values; selected?: Record<string, string[]>;
  amountCents?: number; currency?: string; link?: string; linkLabel?: string; external?: boolean; image?: string; detail?: string;
};
type Row = AdminViewRow;
export type AdminView = {
  title: string; subtitle?: string; rows: Row[]; actions?: AdminAction[]; options?: Record<string, Option[]>;
  fixed?: Values; nextOffset?: number; period?: string; search?: boolean; export?: boolean;
  roster?: "attendance" | "stats"; selected?: Record<string, string[]>;
};
type View = AdminView;
type Student = typeof students.$inferSelect;

const labels = {
  pending: "Pendiente de activación", trial: "Periodo de prueba", active: "Activa",
  inactive: "Inactiva", existing: "Organización existente",
};
const sections = [
  ["alumnos", "Alumnos", "Fichas, fotos y tutores"],
  ["equipos", "Equipos", "Categorías, planteles y entrenadores"],
  ["calendario", "Calendario", "Jornada deportiva"],
  ["sesiones", "Entrenamientos", "Sesiones y pase de lista"],
  ["partidos", "Partidos", "Convocatoria, marcador y captura en vivo"],
  ["torneos", "Torneos", "Partidos y posiciones"],
  ["pagos", "Pagos", "Cobros pendientes y pagos recibidos"],
  ["gastos", "Gastos", "Egresos de la academia"],
  ["cuotas", "Cuotas y planes", "Planes y calendario de cobro", true],
  ["becas", "Becas", "Descuentos y asignaciones", true],
  ["finanzas", "Finanzas", "Ingresos, egresos y reportes", true],
  ["usuarios", "Personal", "Invitaciones y permisos", true],
  ["escuela", "Escuela", "Perfil de la academia", true],
  ["historial", "Historial", "Actividad administrativa", true],
] as const;

const options = (entries: Record<string, string>): Option[] =>
  Object.entries(entries).map(([value, label]) => ({ value, label }));
const studentName = (student: Pick<Student, "firstName" | "lastName">) => `${student.firstName} ${student.lastName}`;
const namedOptions = (rows: { id: string; name: string }[]) => rows.map(({ id, name }) => ({ value: id, label: name }));
const values = (record: Record<string, string | number | boolean | null | undefined>): Values =>
  Object.fromEntries(Object.entries(record).flatMap(([key, value]) =>
    value == null || value === false ? [] : [[key, value === true ? "on" : String(value)]]));
const notFound = () => new MobileApiError(404, "NOT_FOUND", "Registro no disponible.");
const pageSize = 50;

const standardOptions = {
  feet: options({ derecho: "Derecho", izquierdo: "Izquierdo", ambidiestro: "Ambidiestro" }),
  studentStatus: options({ active: "Activo", inactive: "Inactivo" }),
  sessionKinds: options({ training: "Entrenamiento", event: "Evento" }),
  matchStatus: options({ scheduled: "Programado", postponed: "Pospuesto", canceled: "Cancelado" }),
  home: options({ home: "Local", away: "Visitante" }),
  tournamentFormats: options({ league: "Liga", cup: "Copa", friendly: "Amistoso" }),
  chargeKinds: options(KIND_LABELS),
  oneOffKinds: options({ enrollment: KIND_LABELS.enrollment, event: KIND_LABELS.event, product: KIND_LABELS.product }),
  chargeTargets: options({ students: "Seleccionar alumnos", team: "Un equipo completo", category: "Una categoría", school: "Todos los alumnos activos" }),
  discountKinds: options({ percent: "Porcentaje", fixed: "Importe fijo" }),
  staffRoles: options({ admin: "Administrador", coach: "Entrenador" }),
  expenseKinds: EXPENSE_CATEGORY_OPTIONS,
};

export function webLink(path: string) {
  try {
    const base = new URL(process.env.APP_URL ?? "");
    if (!["https:", "http:"].includes(base.protocol) || base.username || base.password) return undefined;
    return new URL(path, base).href;
  } catch {
    return undefined;
  }
}

function invitationLink(kind: "guardian" | "staff", token: string) {
  return webLink(`/${kind === "guardian" ? "invitacion" : "invitacion-coach"}/${encodeURIComponent(token)}`);
}

export function filters(params: URLSearchParams) {
  const id = params.get("id") ?? "";
  const q = (params.get("q") ?? "").trim();
  const rawPeriod = params.get("period") ?? "";
  const rawOffset = params.get("offset") ?? "0";
  if (q.length > 100 || id.length > 160 || !/^\d{1,7}$/.test(rawOffset) ||
    (rawPeriod && !isBillingPeriod(rawPeriod))) {
    throw new MobileApiError(422, "INVALID_FILTER", "Revisa los filtros.");
  }
  return { id, q, period: rawPeriod || monthOf(new Date()), offset: Number(rawOffset) };
}

export function chargeMatches(row: typeof charges.$inferSelect, params: URLSearchParams) {
  const { period, id, q } = filters(params);
  const status = params.get("status");
  const kind = params.get("kind");
  return (!params.has("period") || effectiveMonth(row) === period) &&
    (!status || (status === "vencido" ? isOverdue(row) : row.status === status)) &&
    (!kind || row.kind === kind) && (!id || row.studentId === id) &&
    (!q || row.description.toLocaleLowerCase("es-MX").includes(q.toLocaleLowerCase("es-MX")));
}

export async function getAdminView(scope: Scope, key: string, params: URLSearchParams) {
  const { schoolId, role, school } = scope.membership;
  const owner = role === "owner";
  const accessible = hasInstitutionAccess(school);
  const available = sections.filter(([, , , onlyOwner]) => accessible && (owner || !onlyOwner));
  const { id, q, period, offset } = filters(params);

  if (key === "inicio" || key === "mas") return complete({
    title: key === "mas" ? "Más" : owner ? "Dirección" : "Administración",
    subtitle: accessible ? school.name : labels[institutionAccess(school)],
    rows: [
      ...available.map(([id, title, subtitle]) => ({ id, title, subtitle, destination: id })),
      ...(owner || !accessible ? [{ id: "suscripcion", title: "Suscripción", subtitle: labels[institutionAccess(school)], destination: "suscripcion" }] : []),
      ...(accessible ? [{ id: "avisos", title: "Avisos", destination: "avisos" }] : []),
    ],
  }, owner);
  if (key === "suscripcion") return subscriptionView(school, owner);

  const ownerOnly = ["cuotas", "becas", "finanzas", "cuentas", "cuenta", "usuarios", "escuela", "historial"].includes(key);
  await scope.authorize(ownerOnly ? ["owner"] : ["owner", "admin"]);
  const tdb = tenantDb(schoolId);

  const common = async () => {
    const [categories, teams, tournaments, discounts] = await Promise.all([
      tdb.categories.findMany({ orderBy: (c) => asc(c.name) }),
      tdb.teams.findMany({ orderBy: (t) => asc(t.name) }),
      tdb.tournaments.findMany({ orderBy: (t) => asc(t.name) }),
      tdb.discounts.findMany({ where: eq(discountsTable.active, true), orderBy: (d) => asc(d.name) }),
    ]);
    return { categories: namedOptions(categories), teams: namedOptions(teams),
      tournaments: namedOptions(tournaments), discounts: namedOptions(discounts) };
  };

  const chargeRow = (charge: typeof charges.$inferSelect & { student: Student }): Row => {
    const pending = charge.status === "pending";
    const due = charge.dueDate ? ` (vence el ${formatDueDate(charge.dueDate)})` : "";
    const s = charge.student;
    const reminder = pending && waLink(s.guardianPhone,
      `Hola${s.guardianName ? ` ${s.guardianName}` : ""}. Te recordamos el pago de ${charge.description} de ${studentName(s)} por ${formatMoney(charge.amountCents, charge.currency)}${due}. — ${school.name}`);
    return { id: charge.id, title: charge.description,
      subtitle: `${studentName(s)} · ${isOverdue(charge) ? "Vencido" : CHARGE_STATUS_LABELS[charge.status]}${due}`,
      amountCents: charge.amountCents, currency: charge.currency, ...(reminder ? { link: reminder } : {}),
      values: { id: charge.id }, actions: [
        ...(pending ? ["markChargePaid", "cancelCharge"] as const : []),
        ...(isManualPayment(charge) ? ["undoManualPayment"] as const : []),
        ...(charge.status === "canceled" ? ["markChargePending"] as const : []),
      ] };
  };

  async function load(): Promise<View> {
    switch (key) {
      case "alumnos": {
        const records = await tdb.students.findMany({
          where: q ? ilike(sql`${students.firstName} || ' ' || ${students.lastName}`, `%${q}%`) : undefined,
          with: { team: { columns: { name: true } } },
          orderBy: [asc(students.lastName), asc(students.firstName), asc(students.id)],
          offset, limit: pageSize + 1,
        });
        return { title: "Alumnos", search: true, actions: ["createStudent"], options: await common(),
          nextOffset: nextOffset(records, offset), rows: records.slice(0, pageSize).map((s) => ({
            id: s.id, title: studentName(s), subtitle: [s.team?.name, standardOptions.studentStatus.find(o => o.value === s.status)?.label].filter(Boolean).join(" · "),
            destination: "alumno",
          })) };
      }
      case "alumno": {
        const s = await tdb.students.findFirst({ where: eq(students.id, id), with: { team: true, category: true } });
        if (!s) throw notFound();
        const [invites, assignments, bills] = await Promise.all([
          db.query.guardianInvitations.findMany({ where: and(eq(guardianInvitations.schoolId, schoolId), eq(guardianInvitations.studentId, id)),
            orderBy: [desc(guardianInvitations.createdAt)], limit: 30 }),
          tdb.studentDiscounts.findMany({ where: eq(studentDiscounts.studentId, id), with: { discount: true } }),
          tdb.charges.findMany({ where: eq(charges.studentId, id), orderBy: [desc(charges.createdAt)], limit: 15 }),
        ]);
        const { id: studentId, firstName, lastName, birthDate, enrolledOn, reenrolledOn, categoryId,
          teamId, sex, nationality, curp, address, city, school: studies, position, dominantFoot, jerseySize,
          bloodType, allergies, emergencyName, emergencyPhone, guardianName, guardianPhone, guardianEmail,
          notes, status, scholarshipPaymentDay } = s;
        return { title: studentName(s), subtitle: [s.team?.name, s.category?.name].filter(Boolean).join(" · "),
          actions: ["updateStudent", "setStudentStatus", "inviteGuardian", "setScholarshipPaymentDay", "deleteStudent"],
          fixed: values({ id, studentId, firstName, lastName, birthDate, enrolledOn, reenrolledOn, categoryId, teamId,
            sex, nationality, curp, address, city, school: studies, position, dominantFoot, jerseySize, bloodType, allergies,
            emergencyName, emergencyPhone, guardianName, guardianPhone, guardianEmail, notes, status, scholarshipPaymentDay }),
          options: await common(),
          rows: [
            { id: "ficha", title: "Ficha del alumno", image: s.photoUrl ?? undefined,
              detail: [birthDate && `Nacimiento · ${birthDate}`, guardianName && `Tutor · ${guardianName}`, guardianPhone, guardianEmail, notes].filter(Boolean).join("\n") },
            ...invites.map((invite): Row => ({
              id: invite.id, title: invite.email || "Invitación de tutor",
              subtitle: invite.status === "pending" ? "Pendiente" : invite.status === "accepted" ? "Aceptada" : "Revocada",
              ...(invite.status === "pending" && Date.now() - invite.createdAt.getTime() < 7 * 86400000 ? {
                link: invitationLink("guardian", invite.token), actions: ["revokeGuardianInvitation"],
                values: { studentId, invitationId: invite.id },
              } : {}),
            })),
            ...assignments.map((link): Row => ({ id: link.id, title: scholarshipLabel(link.discount),
              actions: ["unassignDiscount"], values: { id: link.id } })),
            ...bills.map((bill) => chargeRow({ ...bill, student: s })),
          ],
        };
      }
      case "equipos": {
        const [categories, teams, base] = await Promise.all([
          tdb.categories.findMany({ orderBy: (c) => asc(c.name) }),
          tdb.teams.findMany({ with: { category: true }, orderBy: (t) => asc(t.name) }), common(),
        ]);
        return { title: "Categorías y equipos", actions: ["createCategory", "createTeam"], options: base, rows: [
          ...teams.map((team): Row => ({ id: team.id, title: team.name, subtitle: team.category?.name,
            destination: "equipo" })),
          ...categories.map((category): Row => ({ id: category.id, title: category.name,
            subtitle: category.birthYear ? `Categoría · ${category.birthYear}` : "Categoría",
            values: { id: category.id }, actions: ["deleteCategory"] })),
        ] };
      }
      case "equipo": {
        const team = await tdb.teams.findById(id);
        if (!team) throw notFound();
        const [players, assignments, invitations] = await Promise.all([
          tdb.students.findMany({ where: eq(students.teamId, id), orderBy: [asc(students.lastName), asc(students.firstName)] }),
          db.query.coachTeams.findMany({ where: and(eq(coachTeams.schoolId, schoolId), eq(coachTeams.teamId, id)),
            with: { user: { columns: { name: true, email: true } } } }),
          owner ? db.query.staffInvitations.findMany({ where: and(eq(staffInvitations.schoolId, schoolId),
            eq(staffInvitations.teamId, id), eq(staffInvitations.status, "pending")) }) : [],
        ]);
        return { title: team.name, fixed: { id, teamId: id }, actions: ["inviteCoach", "deleteTeam"], rows: [
          ...assignments.map((link): Row => ({ id: link.id, title: link.user.name || link.user.email || "Entrenador",
            subtitle: "Entrenador", values: { id: link.id, teamId: id }, actions: ["unassignCoach"] })),
          ...invitations.map(staffInviteRow),
          ...players.map((s): Row => ({ id: s.id, title: studentName(s), destination: "alumno" })),
        ] };
      }
      case "calendario":
      case "sesiones":
      case "partidos": {
        const [games, sessions, base] = await Promise.all([
          key === "sesiones" ? [] : tdb.matches.findMany({
            where: key === "calendario" ? monthWhere(matches.kickoffAt, period) : undefined,
            with: { team: { columns: { name: true } } }, orderBy: [desc(matches.kickoffAt), asc(matches.id)], limit: key === "calendario" ? undefined : pageSize + 1, offset,
          }),
          key === "partidos" ? [] : tdb.sessions.findMany({
            where: key === "calendario" ? monthWhere(trainingSessions.startsAt, period) : undefined,
            with: { team: { columns: { name: true } } }, orderBy: [desc(trainingSessions.startsAt), asc(trainingSessions.id)], limit: key === "calendario" ? undefined : pageSize + 1, offset,
          }),
          common(),
        ]);
        const events = [
          ...games.map((game) => ({ date: game.kickoffAt, row: matchRow(game, game.team.name) })),
          ...sessions.map((event) => ({ date: event.startsAt, row: {
            id: event.id, title: event.title, subtitle: `${event.team.name} · ${formatKickoff(event.startsAt)}`, destination: "sesion",
          } })),
        ].sort((a, b) => b.date.getTime() - a.date.getTime());
        return { title: key === "calendario" ? "Calendario" : key === "sesiones" ? "Entrenamientos" : "Partidos",
          period: key === "calendario" ? period : undefined, options: base,
          actions: key === "calendario" ? ["createSession", "createMatch"] : key === "sesiones" ? ["createSession"] : ["createMatch"],
          nextOffset: key === "calendario" ? undefined : nextOffset(events, offset),
          rows: (key === "calendario" ? events : events.slice(0, pageSize)).map((event) => event.row),
        };
      }
      case "sesion":
      case "partido": {
        if (key === "sesion") {
          const event = await tdb.sessions.findFirst({ where: eq(trainingSessions.id, id), with: { team: true } });
          if (!event) throw notFound();
          const [players, marks, callups] = await Promise.all([
            roster(tdb, event.teamId),
            tdb.attendance.findMany({ where: eq(attendance.sessionId, id) }),
            getCallupsForSession(schoolId, id),
          ]);
          const byStudent = new Map(marks.map((mark) => [mark.studentId, mark]));
          return { title: event.title, subtitle: `${event.team.name} · ${formatKickoff(event.startsAt)}`,
            fixed: values({ sessionId: id, targetId: id, target: "session",
              kind: event.kind, title: event.title, startsAt: formatStartsAtLocal(event.startsAt).slice(0, 16), location: event.location,
              studentIds: players.map(p => p.id).join(","), version: attendanceVersion(id, players, marks) }),
            options: { roster: studentOptions(players) }, selected: { studentIds: callups.map(c => c.studentId) },
            actions: ["updateSession", ...players.length ? ["saveAttendance" as const] : [], "saveCallups", "deleteSession"],
            roster: "attendance",
            rows: players.map((p) => {
              const mark = byStudent.get(p.id);
              return { id: p.id, title: studentName(p), subtitle: callupStatus(callups, p.id),
                values: { [`status_${p.id}`]: mark?.status ?? "present", [`note_${p.id}`]: mark?.note ?? "" } };
            }) };
        }
        const game = await tdb.matches.findFirst({ where: eq(matches.id, id), with: { team: true } });
        if (!game) throw notFound();
        const [players, saved, callups, guardians] = await Promise.all([
          roster(tdb, game.teamId),
          tdb.matchPlayerStats.findMany({ where: eq(matchPlayerStats.matchId, id) }),
          getCallupsForMatch(schoolId, id),
          getTeamGuardianUsers(game.teamId),
        ]);
        const byStudent = new Map(saved.map((stat) => [stat.studentId, stat]));
        return { title: game.opponentName,
          subtitle: `${game.team.name} · ${formatKickoff(game.kickoffAt)}${game.ourScore != null ? ` · ${game.ourScore}–${game.opponentScore}` : ""}`,
          fixed: values({ matchId: id, targetId: id, target: "match", opponentName: game.opponentName,
            kickoff: formatStartsAtLocal(game.kickoffAt).slice(0, 16), isHome: game.isHome ? "home" : "away", location: game.location,
            mapUrl: game.mapUrl, requiredUniform: game.requiredUniform, status: game.status,
            scorekeeperUserId: game.scorekeeperUserId, ourScore: game.ourScore, opponentScore: game.opponentScore,
            studentIds: players.map(p => p.id).join(",") }),
          options: { roster: studentOptions(players), scorekeepers: namedOptions(guardians.map((g) => ({
            id: g.id, name: g.name || g.email || "Tutor",
          }))) }, selected: { studentIds: callups.map(c => c.studentId) },
          actions: ["updateMatch", "setMatchStatus", "saveCallups", "saveResult", "designateScorekeeper", "deleteMatch"], roster: "stats",
          rows: [
            { id, title: "Captura en vivo", destination: "live" },
            ...players.map((p) => {
              const stat = byStudent.get(p.id);
              return { id: p.id, title: studentName(p), subtitle: callupStatus(callups, p.id), values: values({
                [`goals_${p.id}`]: stat?.goals, [`assists_${p.id}`]: stat?.assists,
                [`yellow_${p.id}`]: stat?.yellowCards, [`red_${p.id}`]: stat?.redCards, [`min_${p.id}`]: stat?.minutesPlayed,
              }) };
            }),
          ] };
      }
      case "torneos": {
        const records = await tdb.tournaments.findMany({ orderBy: (t) => desc(t.createdAt) });
        return { title: "Torneos", actions: ["createTournament"], options: await common(), rows: records.map((t) => ({
          id: t.id, title: t.name, subtitle: [t.startsOn, t.endsOn].filter(Boolean).join(" · "), destination: "torneo",
        })) };
      }
      case "torneo": {
        const tournament = await tdb.tournaments.findById(id);
        if (!tournament) throw notFound();
        const [standings, games, base] = await Promise.all([
          tdb.tournamentStandings.findMany({ where: eq(tournamentStandings.tournamentId, id) }),
          tdb.matches.findMany({ where: eq(matches.tournamentId, id), with: { team: true }, orderBy: [desc(matches.kickoffAt)] }),
          common(),
        ]);
        return { title: tournament.name, fixed: { id, tournamentId: id }, options: base,
          actions: ["createMatch", "addStanding", "uploadResultsImage", ...tournament.resultsImageUrl ? ["removeResultsImage" as const] : [], "deleteTournament"],
          rows: [
            ...tournament.resultsImageUrl ? [{ id: "imagen", title: "Tabla oficial", image: tournament.resultsImageUrl }] : [],
            ...rankTournamentStandings(standings).map((r): Row => ({
              id: r.id, title: r.teamName, subtitle: `${r.pts} pts · ${r.won} G · ${r.drawn} E · ${r.lost} P`,
              values: values({ tournamentId: id, id: r.id, won: r.won, drawn: r.drawn, lost: r.lost, goalsFor: r.goalsFor, goalsAgainst: r.goalsAgainst }),
              actions: ["updateStanding", "deleteStanding"],
            })),
            ...games.map((game) => matchRow(game, game.team.name)),
          ] };
      }
      case "pagos": {
        const [records, categories, teams, pupils] = await Promise.all([
          tdb.charges.findMany({ with: { student: true }, orderBy: [desc(charges.createdAt), asc(charges.id)] }),
          tdb.categories.findMany({ columns: { id: true, name: true }, orderBy: (c) => asc(c.name) }),
          tdb.teams.findMany({ columns: { id: true, name: true }, orderBy: (t) => asc(t.name) }),
          tdb.students.findMany({ where: eq(students.status, "active"),
            columns: { id: true, firstName: true, lastName: true }, orderBy: [asc(students.lastName), asc(students.firstName)] }),
        ]);
        const filtered = records.filter((bill) => chargeMatches(bill, params));
        return { title: "Pagos", search: true, export: owner, period: params.has("period") ? period : undefined,
          actions: ["createOneOffCharge", "generateCharges"], fixed: values({ period }),
          options: { categories: namedOptions(categories), teams: namedOptions(teams), students: studentOptions(pupils) },
          nextOffset: nextOffset(filtered.slice(offset), offset),
          rows: filtered.slice(offset, offset + pageSize).map(chargeRow) };
      }
      case "gastos": {
        const records = owner ? await tdb.expenses.findMany({ where: sql`left(${expenses.spentOn}::text, 7) = ${period}`,
          orderBy: [desc(expenses.spentOn), asc(expenses.id)], limit: pageSize + 1, offset,
          columns: { id: true, description: true, category: true, amountCents: true, spentOn: true } }) : [];
        return { title: "Gastos", period, options: await common(), actions: ["createExpense"], nextOffset: nextOffset(records, offset),
          rows: owner ? records.slice(0, pageSize).map((r) => ({
            id: r.id, title: r.description, subtitle: `${EXPENSE_CATEGORY_LABELS[r.category]} · ${r.spentOn}`, amountCents: r.amountCents,
            values: { id: r.id }, actions: ["deleteExpense"],
          })) : [] };
      }
      case "cuotas": {
        const [plans, base] = await Promise.all([tdb.plans.findMany({ orderBy: (p) => asc(p.name) }), common()]);
        return { title: "Cuotas y planes", period, actions: ["createPlan", "setPaymentSchedule", "generateCharges"],
          fixed: values({ generationDay: school.paymentGenerationDay, dueDay: school.paymentDueDay, period }),
          options: base,
          rows: [
            { id: "stripe", title: "Cobros en línea",
              subtitle: school.stripeChargesEnabled ? "Stripe conectado" : "Configuración pendiente",
              link: webLink("/admin/cuotas?vista=cobros"), external: true },
            ...plans.map((p): Row => ({
            id: p.id, title: p.name,
            subtitle: [KIND_LABELS[p.kind], p.active ? "Activo" : "Inactivo", p.annualRenewalStartsOn && `Renovación anual desde ${p.annualRenewalStartsOn}`].filter(Boolean).join(" · "),
            amountCents: p.amountCents, currency: p.currency, detail: p.description ?? undefined,
            values: values({ id: p.id, name: p.name, kind: p.kind, amount: p.amountCents / 100, categoryId: p.categoryId,
              description: p.description, annualRenewal: !!p.annualRenewalStartsOn }),
            actions: ["createPlan", "deletePlan"],
          }))] };
      }
      case "becas": {
        const [discounts, links, pupils] = await Promise.all([
          tdb.discounts.findMany({ orderBy: (d) => asc(d.name) }),
          tdb.studentDiscounts.findMany({ with: { student: true, discount: true }, orderBy: [asc(studentDiscounts.createdAt)] }),
          tdb.students.findMany({ where: eq(students.status, "active"), orderBy: [asc(students.lastName), asc(students.firstName)] }),
        ]);
        return { title: "Becas", actions: ["createDiscount"], options: { students: studentOptions(pupils) }, rows: [
          ...discounts.map((d): Row => ({ id: d.id, title: scholarshipLabel(d), subtitle: d.active ? "Activa" : "Archivada",
            values: values({ id: d.id, discountId: d.id, name: d.name, kind: d.kind, value: d.kind === "fixed" ? d.value / 100 : d.value }),
            actions: ["createDiscount", ...d.active ? ["assignDiscount" as const] : [], "deleteDiscount"] })),
          ...links.map((l): Row => ({ id: l.id, title: studentName(l.student), subtitle: scholarshipLabel(l.discount),
            values: values({ id: l.id, studentId: l.studentId, scholarshipPaymentDay: l.student.scholarshipPaymentDay }),
            actions: ["setScholarshipPaymentDay", "unassignDiscount"] })),
        ] };
      }
      case "cuentas": {
        const records = await tdb.students.findMany({
          where: q ? ilike(sql`${students.firstName} || ' ' || ${students.lastName}`, `%${q}%`) : undefined,
          columns: { id: true, firstName: true, lastName: true },
          orderBy: [asc(students.lastName), asc(students.firstName), asc(students.id)],
          offset, limit: pageSize + 1,
        });
        return { title: "Estados de cuenta", search: true, nextOffset: nextOffset(records, offset),
          rows: records.slice(0, pageSize).map((s) => ({ id: s.id, title: studentName(s), destination: "cuenta" })) };
      }
      case "cuenta": {
        const s = await tdb.students.findById(id);
        if (!s) throw notFound();
        const records = await tdb.charges.findMany({
          where: eq(charges.studentId, id), orderBy: [desc(charges.createdAt), asc(charges.id)],
        });
        return { title: studentName(s), subtitle: "Estado de cuenta", export: true,
          nextOffset: nextOffset(records.slice(offset), offset), rows: [
            ...offset === 0 ? [
              { id: "pendiente", title: "Saldo pendiente", amountCents: pendingBalance(records) },
              { id: "pagado", title: "Pagado histórico",
                amountCents: records.reduce((sum, row) => sum + (row.status === "paid" ? row.amountCents : 0), 0) },
            ] : [],
            ...records.slice(offset, offset + pageSize).map((bill) => chargeRow({ ...bill, student: s })),
          ] };
      }
      case "finanzas": {
        const [bills, outlays, categories] = await Promise.all([
          tdb.charges.findMany({ with: { student: { columns: { categoryId: true } } }, where: eq(charges.status, "paid") }),
          tdb.expenses.findMany({ where: sql`left(${expenses.spentOn}::text, 7) = ${period}` }),
          tdb.categories.findMany({ orderBy: (c) => asc(c.name) }),
        ]);
        const amounts = financeSummary(bills, outlays, period);
        const byCategory = profitByCategory(bills, outlays, categories, period);
        return { title: "Finanzas", subtitle: `Margen ${amounts.marginPct}% · Cobertura ${amounts.coveragePct}%`, period, export: true, rows: [
          { id: "ingresos", title: "Ingresos cobrados", amountCents: amounts.incomeCents },
          { id: "egresos", title: "Egresos", amountCents: amounts.expensesCents, destination: "gastos" },
          { id: "utilidad", title: "Utilidad", amountCents: amounts.profitCents },
          { id: "cuentas", title: "Estados de cuenta", destination: "cuentas" },
          { id: "movimientos", title: "Cargos y movimientos", destination: "pagos" },
          ...byCategory.map((c) => ({ id: c.categoryId ?? "sin-categoria", title: c.name,
            subtitle: `Ingresos ${formatMoney(c.incomeCents)} · Egresos ${formatMoney(c.expensesCents)}`, amountCents: c.profitCents })),
        ] };
      }
      case "usuarios": {
        const [staff, invitations, base] = await Promise.all([
          db.query.memberships.findMany({ where: and(eq(memberships.schoolId, schoolId),
            sql`${memberships.role} in ('owner', 'admin', 'coach')`),
            with: { user: { columns: { name: true, email: true } } }, orderBy: [asc(memberships.createdAt)] }),
          db.query.staffInvitations.findMany({ where: and(eq(staffInvitations.schoolId, schoolId), eq(staffInvitations.status, "pending")),
            orderBy: [desc(staffInvitations.createdAt)], limit: 100 }), common(),
        ]);
        return { title: "Personal", options: base, actions: ["inviteStaff"], rows: [
          ...staff.map((m): Row => ({ id: m.id, title: m.user.name || m.user.email || "Personal",
            subtitle: m.role === "owner" ? "Dirección" : m.role === "coach" ? "Entrenador" :
              m.alsoCoach ? "Administración y entrenamiento" : "Administración",
            values: values({ id: m.id }), actions: m.role === "owner" ? [] :
              m.role === "coach" ? ["grantStaffAdministration", "removeStaffAccess"] : ["removeStaffAccess"] })),
          ...invitations.map(staffInviteRow),
        ] };
      }
      case "escuela": {
        const { name, description, phone, email, address, city, primaryColor } = school;
        return { title: "Perfil de la escuela", subtitle: name, actions: ["updateSchool"],
          fixed: values({ name, description, phone, email, address, city, primaryColor }),
          rows: [{ id: schoolId, title: name, image: school.logoUrl ?? undefined,
            detail: [description, phone, email, address, city].filter(Boolean).join("\n") }] };
      }
      case "historial": {
        const records = await db.query.activityLog.findMany({ where: eq(activityLog.schoolId, schoolId),
          orderBy: [desc(activityLog.createdAt), asc(activityLog.id)], offset, limit: pageSize + 1 });
        return { title: "Historial", nextOffset: nextOffset(records, offset), rows: records.slice(0, pageSize).map((r) => ({
          id: r.id, title: r.action, subtitle: `${r.actorName || r.actorRole} · ${formatKickoff(r.createdAt)}`,
          detail: ({ completed: "Completada", failed: "Fallida", rejected: "Rechazada", started: "En curso" })[r.status] ?? r.status,
        })) };
      }
      case "avisos": {
        const records = await db.query.notifications.findMany({ where: and(eq(notifications.schoolId, schoolId),
          eq(notifications.userId, scope.userId)), orderBy: [desc(notifications.createdAt), asc(notifications.id)], limit: pageSize + 1, offset });
        return { title: "Avisos", actions: records.some((row) => !row.readAt) ? ["markAdminNoticesRead"] : [], nextOffset: nextOffset(records, offset), rows: records.slice(0, pageSize).map((r) => ({
          id: r.id, title: r.title, subtitle: `${r.readAt ? "" : "Sin leer · "}${formatKickoff(r.createdAt)}`, detail: r.body,
        })) };
      }
      default: throw notFound();
    }
  }
  return complete(await load(), owner);
}

export function subscriptionView(school: Scope["membership"]["school"], owner: boolean) {
  return complete({
    title: "Suscripción", subtitle: school.name,
    rows: [{ id: "estado", title: labels[institutionAccess(school)],
      ...(school.trialExpiresAt ? { subtitle: `Fin de prueba · ${institutionDate(school.trialExpiresAt)}` } : {}) }],
  }, owner);
}

export function complete(view: View, owner: boolean, sport?: Sport) {
  const forms: Record<string, ReturnType<typeof publicAdminForm>> = {};
  const filter = (actions: AdminAction[] = []) => actions.filter((action) => {
    const spec = adminActions[action];
    if ("ownerOnly" in spec && spec.ownerOnly && !owner) return false;
    forms[action] = publicAdminForm(action, sport);
    return true;
  });
  return {
    ...view, rows: view.rows.map((row) => ({ ...row, actions: filter(row.actions) })),
    actions: filter(view.actions), forms, options: { ...standardOptions, ...view.options },
  };
}

function staffInviteRow(invite: typeof staffInvitations.$inferSelect): Row {
  const available = Date.now() - invite.createdAt.getTime() < 7 * 86400000;
  return { id: invite.id, title: invite.email || "Invitación de personal",
    subtitle: `${invite.role === "admin" ? "Administración" : "Entrenamiento"} · ${available ? "Pendiente" : "Vencida"}`,
    ...(available && { link: invitationLink("staff", invite.token) }),
    values: { id: invite.id }, actions: ["revokeUserInvitation"] };
}

function studentOptions(players: Pick<Student, "firstName" | "lastName" | "id">[]) {
  return players.map(s => ({ value: s.id, label: studentName(s) }));
}

function roster(tdb: ReturnType<typeof tenantDb>, teamId: string) {
  return tdb.students.findMany({ where: and(eq(students.teamId, teamId), eq(students.status, "active")),
    columns: { id: true, firstName: true, lastName: true }, orderBy: [asc(students.lastName), asc(students.firstName)] });
}
function callupStatus(callups: { studentId: string; rsvp: keyof typeof RSVP_LABELS }[], studentId: string) {
  const callup = callups.find(c => c.studentId === studentId);
  return callup ? RSVP_LABELS[callup.rsvp] : undefined;
}
function matchRow(game: typeof matches.$inferSelect, teamName: string): Row {
  const when = formatKickoff(game.kickoffAt);
  const result = game.ourScore == null ? "" : ` · ${game.ourScore}–${game.opponentScore}`;
  return { id: game.id, title: game.opponentName, subtitle: `${teamName} · ${when}${result}`, destination: "partido" };
}
function nextOffset(rows: unknown[], offset: number) {
  return rows.length > pageSize ? offset + pageSize : undefined;
}
function monthWhere(column: typeof matches.kickoffAt | typeof trainingSessions.startsAt, period: string) {
  const start = new Date(`${period}-01T00:00:00`);
  const end = new Date(start);
  end.setMonth(start.getMonth() + 1);
  return and(gte(column, start), lt(column, end));
}
