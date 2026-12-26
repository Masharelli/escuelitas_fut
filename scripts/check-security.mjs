import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { config } from "dotenv";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq } from "drizzle-orm";
import ts from "typescript";

// Ejecuta las funciones reales con Postgres local, dentro de un rollback.
config({ path: [".env.local", ".env"], quiet: true });
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(process.env.DATABASE_URL).hostname)) {
  throw new Error("Esta comprobación solo permite una base de datos local");
}
const root = resolve("src");
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.endsWith("/src/proxy.ts") && specifier === "next-auth") return { url: "security:proxy-auth", shortCircuit: true };
    if (context.parentURL?.endsWith("/src/proxy.ts") && specifier === "./auth.config") return { url: "security:proxy-config", shortCircuit: true };
    if (specifier === "@/db") return { url: "security:db", shortCircuit: true };
    if (specifier === "stripe" && context.parentURL?.endsWith("/src/lib/stripe.ts")) return { url: "security:stripe", shortCircuit: true };
    if (specifier === "@/lib/institution-billing" && context.parentURL?.endsWith("/src/app/onboarding/pago/actions.ts")) return { url: "security:institution-billing", shortCircuit: true };
    if (specifier === "@/auth") return { url: "security:auth", shortCircuit: true };
    if (specifier === "next/headers") return { url: "security:headers", shortCircuit: true };
    if (specifier === "next/cache") return { url: "security:cache", shortCircuit: true };
    if (specifier.startsWith("@/") || (specifier.startsWith(".") && context.parentURL?.startsWith(pathToFileURL(root).href))) {
      const path = specifier.startsWith("@/") ? resolve(root, specifier.slice(2)) : fileURLToPath(new URL(specifier, context.parentURL));
      const file = [`${path}.ts`, `${path}/index.ts`].find(existsSync);
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    if (specifier.startsWith("next/") && !specifier.endsWith(".js")) return nextResolve(`${specifier}.js`, context);
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "security:proxy-auth") return { format: "module", source: "export default () => ({ auth: (...args) => globalThis.securityProxyAuth(...args) });", shortCircuit: true };
    if (url === "security:proxy-config") return { format: "module", source: "export const authConfig = {};", shortCircuit: true };
    if (url === "security:db") return { format: "module", source: "export const db = globalThis.securityDb;", shortCircuit: true };
    if (url === "security:stripe") return {
      format: "module",
      source: "export default class Stripe { checkout = { sessions: { retrieve: (...args) => globalThis.securityCheckout.retrieve(...args), create: (...args) => globalThis.securityCheckout.create(...args) } }; paymentIntents = { create: (...args) => globalThis.securityStripePayment(...args) }; }",
      shortCircuit: true,
    };
    if (url === "security:institution-billing") return {
      format: "module",
      source: "export const prepareInstitutionCheckout = (...args) => globalThis.securityInstitutionCheckout(...args);",
      shortCircuit: true,
    };
    if (url === "security:auth") return { format: "module", source: "export const auth = async () => globalThis.securitySession;", shortCircuit: true };
    if (url === "security:headers") return { format: "module", source: "export const cookies = async () => ({ get: () => ({value: globalThis.securitySchool}), set: (_name, value) => { globalThis.securitySchool = value; } }); export const headers = async () => new Headers({host: 'localhost:3000'});", shortCircuit: true };
    if (url === "security:cache") return { format: "module", source: "export const revalidatePath = () => {};", shortCircuit: true };
    if (url.startsWith(pathToFileURL(root).href) && url.endsWith(".ts")) {
      const loaded = nextLoad(url, context);
      return { format: "module", source: ts.transpileModule(loaded.source.toString(), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
// Las respuestas que terminan después del logout no pueden reemitir la sesión.
const { default: proxy } = await import(pathToFileURL(resolve("src/proxy.ts")).href);
for (const status of [200, 307]) {
  globalThis.securityProxyAuth = async () => new Response(null, { status, headers: { "set-cookie": "qa-session=rotated; Path=/; HttpOnly", location: "https://example.invalid/login" } });
  const response = await proxy({}, {});
  assert.equal(response.headers.get("set-cookie"), null);
  assert.equal(response.status, status);
  assert.equal(response.headers.get("location"), "https://example.invalid/login");
}
globalThis.securityProxyAuth = async () => undefined;
assert.equal(await proxy({}, {}), undefined);
delete globalThis.securityProxyAuth;
const schema = await import("@/db/schema");
const client = postgres(process.env.DATABASE_URL, { max: 1, prepare: false, connect_timeout: 5 });
const database = drizzle(client, { schema });
const rollback = new Error("Comprobación terminada: revertir todos los datos de prueba");
const previousStripeKey = process.env.STRIPE_SECRET_KEY;
try {
  await database.transaction(async (tx) => {
    if (!(await tx.execute("select to_regclass('public.activity_log') as existing"))[0].existing) {
      await tx.execute(readFileSync("drizzle/0024_roles_activity.sql", "utf8"));
    }
    const schoolColumns = await tx.execute("select attname from pg_attribute where attrelid = 'public.schools'::regclass and not attisdropped");
    const columns = new Set(schoolColumns.map(({ attname }) => attname));
    for (const [column, migration] of [
      ["trial_expires_at", "0028_youthful_triton.sql"],
      ["institution_customer_id", "0029_institution_subscription.sql"],
    ]) {
      if (!columns.has(column)) await tx.execute(readFileSync(`drizzle/${migration}`, "utf8"));
    }
    globalThis.securityDb = tx;
    const { claimStudentsByEmail, getMyChildren, getMyChild } = await import("@/lib/guardians");
    const { assignExistingCoach, getCoachTeams } = await import("@/lib/coach");
    const { createInvitation, getInvitationByToken, acceptInvitation } = await import("@/lib/invitations");
    const { createStaffInvitation, getStaffInvitationByToken, acceptStaffInvitation } = await import("@/lib/staff-invitations");
    const { tenantDb } = await import("@/lib/tenant-db");
    const { setCallups } = await import("@/lib/callups");
    const { captureMatchEvent, correctMatchEvent } = await import("@/lib/match-events");
    const { INVITATION_TTL_MS, isPendingInvitation } = await import("@/lib/invitation-validity");
    const id = () => crypto.randomUUID();
    const [school, foreignSchool] = await tx.insert(schema.schools).values([
      { name: "Security check", slug: id() }, { name: "Other school", slug: id() },
    ]).returning();
    const [user, otherUser] = await tx.insert(schema.users).values([
      { email: `${id()}@example.invalid` }, { email: `${id()}@example.invalid` },
    ]).returning();
    const [team, otherTeam, foreignTeam] = await tx.insert(schema.teams).values([
      { schoolId: school.id, name: "Team" }, { schoolId: school.id, name: "Other team" },
      { schoolId: foreignSchool.id, name: "Foreign team" },
    ]).returning();
    const [student, teammate, otherStudent, foreignStudent] = await tx.insert(schema.students).values([
      { schoolId: school.id, teamId: team.id, firstName: "A", lastName: "Test", guardianEmail: user.email },
      { schoolId: school.id, teamId: team.id, firstName: "B", lastName: "Test" },
      { schoolId: school.id, teamId: otherTeam.id, firstName: "C", lastName: "Test" },
      { schoolId: foreignSchool.id, teamId: foreignTeam.id, firstName: "D", lastName: "Test" },
    ]).returning();
    const links = () => tx.query.guardianships.findMany({ where: eq(schema.guardianships.userId, user.id) });
    await claimStudentsByEmail(user.id, user.email);
    assert.equal((await links()).length, 0);
    await tx.update(schema.users).set({ emailVerified: new Date() }).where(eq(schema.users.id, user.id));
    await claimStudentsByEmail(user.id, otherUser.email);
    assert.equal((await links()).length, 0);
    await claimStudentsByEmail(user.id, user.email.toUpperCase());
    assert.equal((await links()).length, 1);

    const now = Date.now();
    assert.equal(isPendingInvitation({ status: "pending", createdAt: new Date(now - INVITATION_TTL_MS) }, now), false);
    assert.equal(isPendingInvitation({ status: "pending", createdAt: new Date(now - INVITATION_TTL_MS + 1) }, now), true);
    for (const [create, get, accept, target, result, table] of [
      [createInvitation, getInvitationByToken, acceptInvitation, teammate.id, teammate.id, schema.guardianInvitations],
      [createStaffInvitation, getStaffInvitationByToken, acceptStaffInvitation, team.id, school.id, schema.staffInvitations],
    ]) {
      const invitation = await create(school.id, target, user.email);
      assert.equal((await create(school.id, target, user.email)).token, invitation.token);
      const changed = await create(school.id, target, otherUser.email);
      assert.notEqual(changed.token, invitation.token);
      assert.equal(await get(invitation.token), null);
      await tx.update(table).set({ createdAt: new Date(now - INVITATION_TTL_MS - 1000) }).where(eq(table.id, changed.id));
      assert.equal(await get(changed.token), null);
      assert.equal(await accept(changed.token, otherUser.id), null);
      const renewed = await create(school.id, target, user.email);
      assert.notEqual(renewed.token, changed.token);
      // Una cuenta inexistente no debe consumir el enlace.
      if (table === schema.staffInvitations) assert.equal(await accept(renewed.token, "missing-user"), null);
      else await assert.rejects(accept(renewed.token, "missing-user"));
      assert.ok(await get(renewed.token));
      assert.equal(await accept(renewed.token, user.id), result);
      assert.equal(await get(renewed.token), null);
      assert.equal(await accept(renewed.token, otherUser.id), null);
      assert.equal(await accept(renewed.token, user.id), result);
      const revoked = await create(school.id, target, user.email);
      await tx.update(table).set({ status: "revoked" }).where(eq(table.id, revoked.id));
      assert.equal(await get(revoked.token), null);
      assert.equal(await accept(revoked.token, user.id), null);
    }
    assert.equal((await tx.query.memberships.findFirst({ where: eq(schema.memberships.userId, user.id) })).role, "coach");
    assert.equal((await tx.query.guardianships.findMany({ where: eq(schema.guardianships.userId, otherUser.id) })).length, 0);
    assert.deepEqual(new Set((await getMyChildren(user.id)).map((child) => child.id)), new Set([student.id, teammate.id]));
    assert.equal(await getMyChild(user.id, otherStudent.id), null);

    // El destinatario se comprueba dentro del UPDATE, también al invocar el servidor directamente.
    const [recipient, intruder] = await tx.insert(schema.users).values([
      { email: `${id()}@example.invalid` }, { email: `${id()}@example.invalid` },
    ]).returning();
    for (const role of ["coach", "admin"]) {
      const bound = await createStaffInvitation(school.id, role === "coach" ? otherTeam.id : null, ` ${recipient.email.toUpperCase()} `, role);
      assert.equal(bound.email, recipient.email);
      assert.equal(await acceptStaffInvitation(bound.token, intruder.id), null);
      assert.ok(await getStaffInvitationByToken(bound.token));
      assert.equal(await tx.query.memberships.findFirst({ where: eq(schema.memberships.userId, intruder.id) }), undefined);
      assert.equal(await tx.query.coachTeams.findFirst({ where: eq(schema.coachTeams.userId, intruder.id) }), undefined);
      // Los enlaces existentes también toleran mayúsculas y espacios sin aceptar otro correo.
      await tx.update(schema.staffInvitations).set({ email: ` ${recipient.email.toUpperCase()} ` }).where(eq(schema.staffInvitations.id, bound.id));
      assert.equal(await acceptStaffInvitation(bound.token, recipient.id), school.id);
      assert.equal((await tx.query.memberships.findFirst({ where: eq(schema.memberships.userId, recipient.id) })).role, role);
      assert.equal(await acceptStaffInvitation(bound.token, intruder.id), null);
      assert.equal(await acceptStaffInvitation(bound.token, recipient.id), school.id);
    }
    for (const email of [undefined, null, "", "invalid"]) {
      await assert.rejects(createStaffInvitation(school.id, otherTeam.id, email), /correo válido/);
    }
    const [unbound] = await tx.insert(schema.staffInvitations).values({ schoolId: school.id, teamId: otherTeam.id, role: "coach", email: null }).returning();
    assert.equal(await getStaffInvitationByToken(unbound.token), null);
    assert.equal(await acceptStaffInvitation(unbound.token, intruder.id), null);
    assert.equal((await tx.query.staffInvitations.findFirst({ where: eq(schema.staffInvitations.id, unbound.id) })).status, "pending");

    const [scorekeeper] = await tx.insert(schema.users).values({ email: `${id()}@example.invalid` }).returning();
    await tx.insert(schema.memberships).values({ schoolId: school.id, userId: scorekeeper.id, role: "admin" });
    const [match, otherMatch] = await tx.insert(schema.matches).values([team, otherTeam].map((t) => ({ schoolId: school.id, teamId: t.id, opponentName: "Test", kickoffAt: new Date() }))).returning();
    const [session] = await tx.insert(schema.trainingSessions).values({ schoolId: school.id, teamId: team.id, title: "Test", startsAt: new Date() }).returning();
    const tdb = tenantDb(school.id);
    const { attendanceVersion } = await import("@/lib/attendance-version");
    const roster = [student, teammate];
    const marks = roster.map(({ id: studentId }) => ({ studentId, status: "present" }));
    await tdb.attendance.replaceForSession(session.id, marks, attendanceVersion(session.id, roster, []));
    const previousMarks = await tdb.attendance.findMany({ where: eq(schema.attendance.sessionId, session.id) });
    const version = attendanceVersion(session.id, roster, previousMarks);
    await tdb.matchPlayerStats.replaceForMatch(match.id, [{ studentId: student.id, goals: 1 }]);
    await setCallups({ schoolId: school.id, matchId: match.id }, [student.id]);
    for (const invalid of [otherStudent.id, foreignStudent.id, "missing-student"]) {
      await assert.rejects(tdb.attendance.replaceForSession(session.id, [{ studentId: invalid }, marks[1]], version), /alumnos inválidos/);
      await assert.rejects(tdb.matchPlayerStats.replaceForMatch(match.id, [{ studentId: invalid, goals: 1 }]), /alumnos inválidos/);
      await assert.rejects(setCallups({ schoolId: school.id, matchId: match.id }, [invalid]), /alumnos inválidos/);
      await assert.rejects(captureMatchEvent(match.id, scorekeeper.id, { type: "goal", studentId: invalid }),
        (error) => error.reason === "invalid");
    }
    await assert.rejects(tenantDb(foreignSchool.id).attendance.replaceForSession(session.id, [], version), /Evento/);
    await assert.rejects(setCallups({ schoolId: school.id, matchId: match.id }, [student.id, student.id]), /alumnos inválidos/);
    // Error después del DELETE: las filas originales deben sobrevivir.
    await assert.rejects(tdb.attendance.replaceForSession(session.id, [{ studentId: student.id, status: "invalid" }, marks[1]], version));
    await assert.rejects(tdb.matchPlayerStats.replaceForMatch(match.id, [{ studentId: student.id, goals: 1.5 }]));
    assert.equal((await tdb.attendance.findMany({ where: eq(schema.attendance.sessionId, session.id) }))[0].status, "present");
    assert.equal((await tdb.matchPlayerStats.findMany({ where: eq(schema.matchPlayerStats.matchId, match.id) }))[0].goals, 1);
    assert.equal((await tx.query.callups.findMany({ where: eq(schema.callups.matchId, match.id) }))[0].studentId, student.id);
    const eventId = id();
    await captureMatchEvent(otherMatch.id, scorekeeper.id, { type: "goal", eventId, studentId: otherStudent.id });
    await correctMatchEvent(match.id, scorekeeper.id, eventId);
    assert.ok(await tx.query.matchEvents.findFirst({ where: eq(schema.matchEvents.id, eventId) }));
    await correctMatchEvent(otherMatch.id, scorekeeper.id, eventId);
    assert.equal(await tx.query.matchEvents.findFirst({ where: eq(schema.matchEvents.id, eventId) }), undefined);

    const { sendPendingCallupReminders } = await import("@/lib/callup-reminders");
    const { GET: callupRemindersCron } = await import("@/app/api/cron/callup-reminders/route");
    const cronUrl = "http://localhost/api/cron/callup-reminders";
    assert.equal((await callupRemindersCron(new Request(cronUrl))).status, 401);

    const reminderRun = new Date("2040-04-10T14:00:00Z");
    const kickoff = (hours) => new Date(reminderRun.getTime() + hours * 60 * 60 * 1000);
    const reminderMatches = await tx.insert(schema.matches).values([
      { opponentName: "Rival próximo", kickoffAt: kickoff(36), status: "scheduled" },
      { opponentName: "Rival lejano", kickoffAt: kickoff(37), status: "scheduled" },
      { opponentName: "Rival anterior", kickoffAt: reminderRun, status: "scheduled" },
      { opponentName: "Rival pospuesto", kickoffAt: kickoff(10), status: "postponed" },
      { opponentName: "Rival cancelado", kickoffAt: kickoff(10), status: "canceled" },
      { opponentName: "Rival respondido", kickoffAt: kickoff(10), status: "scheduled" },
    ].map((game) => ({ schoolId: school.id, teamId: team.id, ...game }))).returning();
    const [upcoming, distant, , , , answered] = reminderMatches;
    await setCallups({ schoolId: school.id, matchId: upcoming.id }, [student.id, teammate.id]);
    for (const game of reminderMatches.slice(1)) {
      await setCallups({ schoolId: school.id, matchId: game.id }, [student.id]);
    }
    await tx.update(schema.callups).set({ rsvp: "no", respondedAt: reminderRun })
      .where(eq(schema.callups.matchId, answered.id));
    await tx.insert(schema.guardianships).values({ userId: otherUser.id, studentId: foreignStudent.id });

    assert.equal(await sendPendingCallupReminders(reminderRun), 1);
    assert.equal(await sendPendingCallupReminders(reminderRun), 0);
    const { getMyNotifications } = await import("@/lib/notifications");
    const [reminder, ...duplicates] = await getMyNotifications(user.id, 40, [school.id]);
    assert.equal(duplicates.length, 0);
    assert.equal(reminder.title, "Convocatoria pendiente · Rival próximo");
    assert.equal(reminder.link, `/padres/agenda?tipo=partidos#partido-${upcoming.id}`);
    assert.equal(reminder.readAt, null);
    assert.deepEqual(await getMyNotifications(user.id, 40, [foreignSchool.id]), []);
    assert.deepEqual(await getMyNotifications(otherUser.id), []);

    // El cron usa la hora real y el mismo secreto que el proceso de cobros.
    const [liveMatch] = await tx.update(schema.matches).set({ kickoffAt: new Date(Date.now() + 60 * 60 * 1000) })
      .where(eq(schema.matches.id, distant.id)).returning();
    const previousCronSecret = process.env.CRON_SECRET;
    try {
      process.env.CRON_SECRET = "secreto-local-de-prueba";
      const cronRequest = (token) => new Request(cronUrl, { headers: { authorization: `Bearer ${token}` } });
      assert.equal((await callupRemindersCron(cronRequest("secreto-local-de-fallas"))).status, 401);
      assert.equal((await getMyNotifications(user.id)).length, 1);
      const response = await callupRemindersCron(cronRequest(process.env.CRON_SECRET));
      assert.equal(response.status, 200);
      assert.ok((await getMyNotifications(user.id)).some((notice) =>
        notice.link === `/padres/agenda?tipo=partidos#partido-${liveMatch.id}`));
    } finally {
      if (previousCronSecret === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = previousCronSecret;
    }

    const [season] = await tx.insert(schema.seasons).values({ schoolId: school.id, name: "Check" }).returning();
    const [home, away, unrelated] = await tx.insert(schema.leagueTeams).values(["Home", "Away", "Other"].map((name) => ({ schoolId: school.id, name }))).returning();
    const [player, unrelatedPlayer] = await tx.insert(schema.rosterPlayers).values([home, unrelated].map((t) => ({ schoolId: school.id, teamId: t.id, name: "Test" }))).returning();
    const [leagueMatch] = await tx.insert(schema.leagueMatches).values({ schoolId: school.id, seasonId: season.id, homeTeamId: home.id, awayTeamId: away.id }).returning();
    const stat = { playerId: player.id, teamId: home.id, stats: { goals: 1 } };
    await tdb.leagueMatchStats.replaceForMatch(leagueMatch.id, [stat]);
    await assert.rejects(tdb.leagueMatchStats.replaceForMatch(leagueMatch.id, [{ ...stat, teamId: away.id }]), /jugadores inválidos/);
    await assert.rejects(tdb.leagueMatchStats.replaceForMatch(leagueMatch.id, [{ ...stat, playerId: unrelatedPlayer.id, teamId: unrelated.id }]), /jugadores inválidos/);
    assert.equal((await tdb.leagueMatchStats.findMany({ where: eq(schema.leagueMatchStats.matchId, leagueMatch.id) }))[0].playerId, player.id);

    const [owner, admin] = await tx.insert(schema.users).values([{ email: `${id()}@example.invalid` }, { email: `${id()}@example.invalid` }]).returning();
    await tx.insert(schema.memberships).values([{ schoolId: school.id, userId: owner.id, role: "owner" }, { schoolId: school.id, userId: admin.id, role: "admin" }]);
    globalThis.securitySchool = school.id;
    const actor = (u) => { globalThis.securitySession = { user: { id: u.id, name: "Check", email: u.email } }; };
    const form = (values) => { const f = new FormData(); for (const [key, value] of Object.entries(values)) f.set(key, String(value)); return f; };
    const payments = await import("@/app/admin/pagos/actions");
    const expenses = await import("@/app/admin/gastos/actions");
    const finance = await import("@/app/admin/finanzas/actions");
    const schoolActions = await import("@/app/admin/escuela/actions");
    const usersActions = await import("@/app/admin/usuarios/actions");
    const { requireRole, requireInstitutionRole, ADMIN_ROLES, OWNER_ROLES } = await import("@/lib/tenant");
    const notices = await import("@/app/coach/equipos/[teamId]/notice-actions");
    const { pesosToCents } = await import("@/lib/billing");
    assert.equal(pesosToCents("500.50"), 50050);
    for (const amount of ["-500", "", "abc500", "1.001", "999999999999"]) assert.equal(pesosToCents(amount), null);
    const leagueActions = await import("@/app/admin/liga/temporadas/actions");
    const leagueTeamActions = await import("@/app/admin/liga/equipos/actions");
    const forbidden = [payments.createPlan, payments.createDiscount, payments.assignDiscount, payments.unassignDiscount, payments.deleteDiscount, payments.deletePlan, payments.setPaymentSchedule, payments.createOneOffCharge, payments.generateCharges, payments.cancelCharge, expenses.deleteExpense, finance.cancelCharge, finance.markChargePending, schoolActions.updateSchool, usersActions.inviteStaff, usersActions.revokeUserInvitation, usersActions.removeStaffAccess, leagueActions.setRegistrationFee, leagueActions.generateRegistration, leagueActions.cancelRegistrationCharge, leagueTeamActions.deleteLeagueTeam];
    forbidden.push(usersActions.grantStaffAdministration);
    for (const restricted of [admin, user]) {
      actor(restricted);
      const beforeLogs = (await tx.query.activityLog.findMany({ where: eq(schema.activityLog.schoolId, school.id) })).length;
      for (const fn of forbidden) {
        await assert.rejects(fn.length > 1 ? fn(undefined, new FormData()) : fn(new FormData()), (error) => error?.digest?.startsWith("NEXT_REDIRECT;"));
      }
      assert.equal((await tx.query.activityLog.findMany({ where: eq(schema.activityLog.schoolId, school.id) })).length, beforeLogs);
    }
    actor(owner);
    // El panel se habilita al comenzar la prueba y se bloquea cuando vence.
    await tx.update(schema.schools).set({ institutionSubscriptionStatus: "not_started" }).where(eq(schema.schools.id, school.id));
    await assert.rejects(requireInstitutionRole(OWNER_ROLES), (error) => error?.digest?.includes("/admin/suscripcion"));
    actor(admin);
    await assert.rejects(requireInstitutionRole(ADMIN_ROLES), (error) => error?.digest?.startsWith("NEXT_REDIRECT;"));
    actor(owner);
    await tx.update(schema.schools).set({
      institutionSubscriptionStatus: "trialing",
      trialExpiresAt: new Date(Date.now() + 60_000),
    }).where(eq(schema.schools.id, school.id));
    assert.equal((await requireInstitutionRole(OWNER_ROLES)).membership.schoolId, school.id);
    await tx.update(schema.schools).set({ trialExpiresAt: new Date(Date.now() - 60_000) }).where(eq(schema.schools.id, school.id));
    await assert.rejects(requireInstitutionRole(OWNER_ROLES), (error) => error?.digest?.includes("/admin/suscripcion"));
    await tx.update(schema.schools).set({ institutionSubscriptionStatus: "active" }).where(eq(schema.schools.id, school.id));
    assert.equal((await requireInstitutionRole(OWNER_ROLES)).membership.schoolId, school.id);
    await tx.update(schema.schools).set({ institutionSubscriptionStatus: null, trialExpiresAt: null }).where(eq(schema.schools.id, school.id));

    // Usuarios: ambos roles usan invitaciones; el entrenador exige un equipo propio.
    const [newCoach, newAdmin] = await tx.insert(schema.users).values([
      { email: `${id()}@example.invalid` }, { email: `${id()}@example.invalid` },
    ]).returning();
    for (const invalid of [
      { email: "invalid", role: "admin" },
      { email: newCoach.email, role: "owner" },
      { email: newCoach.email, role: "coach" },
      { email: newCoach.email, role: "coach", teamId: foreignTeam.id },
    ]) {
      assert.ok((await usersActions.inviteStaff(undefined, form(invalid))).error);
    }
    assert.equal((await tx.query.staffInvitations.findMany({ where: eq(schema.staffInvitations.email, newCoach.email) })).length, 0);
    assert.equal((await usersActions.inviteStaff(undefined, form({ email: newAdmin.email, role: "admin", teamId: foreignTeam.id }))).ok, true);
    const newAdminInvite = await tx.query.staffInvitations.findFirst({ where: eq(schema.staffInvitations.email, newAdmin.email) });
    assert.equal(newAdminInvite.role, "admin");
    assert.equal(newAdminInvite.teamId, null);
    await acceptStaffInvitation(newAdminInvite.token, newAdmin.id);
    assert.equal((await usersActions.inviteStaff(undefined, form({ email: ` ${newCoach.email.toUpperCase()} `, role: "coach", teamId: otherTeam.id }))).ok, true);
    const newCoachInvite = await tx.query.staffInvitations.findFirst({ where: eq(schema.staffInvitations.email, newCoach.email) });
    assert.equal(newCoachInvite.role, "coach");
    assert.equal(newCoachInvite.teamId, otherTeam.id);
    await usersActions.revokeUserInvitation(form({ id: newCoachInvite.id }));
    assert.equal(await getStaffInvitationByToken(newCoachInvite.token), null);
    const renewedCoachInvite = await createStaffInvitation(school.id, otherTeam.id, newCoach.email);
    await acceptStaffInvitation(renewedCoachInvite.token, newCoach.id);
    const coachMembership = await tx.query.memberships.findFirst({ where: eq(schema.memberships.userId, newCoach.id) });
    assert.equal(coachMembership.role, "coach");
    assert.equal((await tx.query.coachTeams.findFirst({ where: eq(schema.coachTeams.userId, newCoach.id) })).teamId, otherTeam.id);
    const [foreignMembership] = await tx.insert(schema.memberships).values({ schoolId: foreignSchool.id, userId: newCoach.id, role: "coach" }).returning();
    const [foreignAssignment] = await tx.insert(schema.coachTeams).values({ schoolId: foreignSchool.id, userId: newCoach.id, teamId: foreignTeam.id }).returning();
    const staffMembership = (membershipId) => tx.query.memberships.findFirst({ where: eq(schema.memberships.id, membershipId) });
    await usersActions.grantStaffAdministration(form({ id: foreignMembership.id }));
    assert.equal((await staffMembership(foreignMembership.id)).role, "coach");
    await usersActions.grantStaffAdministration(form({ id: coachMembership.id }));
    const dual = await staffMembership(coachMembership.id);
    assert.equal(dual.role, "admin");
    assert.equal(dual.alsoCoach, true);
    actor(newCoach);
    assert.equal((await requireRole(ADMIN_ROLES)).membership.schoolId, school.id);
    assert.equal((await requireRole(["coach"])).membership.role, "coach");
    await assert.rejects(requireRole(OWNER_ROLES), (e) => e?.digest?.startsWith("NEXT_REDIRECT;"));
    assert.deepEqual((await getCoachTeams(newCoach.id, school.id)).map((t) => t.id), [otherTeam.id]);
    actor(owner);
    await usersActions.removeStaffAccess(form({ id: coachMembership.id, role: "admin" }));
    assert.equal((await staffMembership(coachMembership.id)).role, "coach");
    assert.deepEqual((await getCoachTeams(newCoach.id, school.id)).map((t) => t.id), [otherTeam.id]);
    const promotion = await createStaffInvitation(school.id, null, newCoach.email, "admin");
    await acceptStaffInvitation(promotion.token, newCoach.id);
    assert.equal((await staffMembership(coachMembership.id)).alsoCoach, true);
    assert.equal(await assignExistingCoach(school.id, team.id, newCoach.email), true);
    await usersActions.removeStaffAccess(form({ id: coachMembership.id, role: "coach" }));
    const adminOnly = await staffMembership(coachMembership.id);
    assert.equal(adminOnly.role, "admin");
    assert.equal(adminOnly.alsoCoach, false);
    assert.equal((await getCoachTeams(newCoach.id, school.id)).length, 0);
    const coachingInvite = await createStaffInvitation(school.id, otherTeam.id, newCoach.email);
    await acceptStaffInvitation(coachingInvite.token, newCoach.id);
    assert.equal((await staffMembership(coachMembership.id)).role, "admin");
    assert.equal((await staffMembership(coachMembership.id)).alsoCoach, true);
    const foreignInvite = await createStaffInvitation(foreignSchool.id, foreignTeam.id, newCoach.email);
    await usersActions.revokeUserInvitation(form({ id: foreignInvite.id }));
    assert.ok(await getStaffInvitationByToken(foreignInvite.token));
    await usersActions.removeStaffAccess(form({ id: foreignMembership.id }));
    assert.ok(await tx.query.memberships.findFirst({ where: eq(schema.memberships.id, foreignMembership.id) }));
    const ownerMembership = await tx.query.memberships.findFirst({ where: eq(schema.memberships.userId, owner.id) });
    await usersActions.removeStaffAccess(form({ id: ownerMembership.id }));
    assert.ok(await tx.query.memberships.findFirst({ where: eq(schema.memberships.id, ownerMembership.id) }));
    await usersActions.removeStaffAccess(form({ id: coachMembership.id }));
    assert.equal(await tx.query.memberships.findFirst({ where: eq(schema.memberships.id, coachMembership.id) }), undefined);
    const remainingAssignments = await tx.query.coachTeams.findMany({ where: eq(schema.coachTeams.userId, newCoach.id) });
    assert.deepEqual(remainingAssignments.map((assignment) => assignment.id), [foreignAssignment.id]);
    const adminMembership = await tx.query.memberships.findFirst({ where: eq(schema.memberships.userId, newAdmin.id) });
    await usersActions.removeStaffAccess(form({ id: adminMembership.id }));
    assert.equal(await tx.query.memberships.findFirst({ where: eq(schema.memberships.id, adminMembership.id) }), undefined);
    assert.equal((await payments.createPlan(undefined, form({ name: "Monthly", kind: "monthly", amount: "500" }))).ok, true);
    const plan = await tx.query.plans.findFirst({ where: eq(schema.plans.schoolId, school.id) });
    assert.equal((await payments.createPlan(undefined, form({ id: plan.id, name: "Monthly", kind: "monthly", amount: "600" }))).ok, true);
    assert.equal((await tx.query.plans.findFirst({ where: eq(schema.plans.id, plan.id) })).amountCents, 60000);
    assert.equal((await payments.createDiscount(undefined, form({ name: "Beca", kind: "percent", value: "100" }))).ok, true);
    const discount = await tx.query.discounts.findFirst({ where: eq(schema.discounts.schoolId, school.id) });
    await payments.assignDiscount(form({ discountId: discount.id, studentIds: student.id }));
    assert.ok(await tx.query.studentDiscounts.findFirst({ where: eq(schema.studentDiscounts.discountId, discount.id) }));
    actor(admin);
    const [charge, foreignCharge] = await tx.insert(schema.charges).values([
      { schoolId: school.id, studentId: student.id, kind: "event", description: "Tournament", amountCents: 25000 },
      { schoolId: foreignSchool.id, studentId: foreignStudent.id, kind: "monthly", description: "Other", amountCents: 10000 },
    ]).returning();
    await payments.markChargePaid(form({ id: foreignCharge.id }));
    assert.equal((await tx.query.charges.findFirst({ where: eq(schema.charges.id, foreignCharge.id) })).status, "pending");
    await payments.markChargePaid(form({ id: charge.id }));
    const paid = await tx.query.charges.findFirst({ where: eq(schema.charges.id, charge.id) });
    assert.equal(paid.status, "paid");
    await payments.markChargePaid(form({ id: charge.id }));
    assert.equal((await tx.query.charges.findFirst({ where: eq(schema.charges.id, charge.id) })).paidAt.getTime(), paid.paidAt.getTime());
    await finance.undoManualPayment(form({ id: charge.id }));
    assert.equal((await tx.query.charges.findFirst({ where: eq(schema.charges.id, charge.id) })).status, "pending");
    await tx.update(schema.charges).set({ status: "paid", paidAt: new Date(), stripePaymentIntentId: "pi_test" })
      .where(eq(schema.charges.id, charge.id));
    await finance.undoManualPayment(form({ id: charge.id }));
    assert.equal((await tx.query.charges.findFirst({ where: eq(schema.charges.id, charge.id) })).status, "paid");
    assert.equal((await expenses.createExpense(undefined, form({ description: "Test expense", amount: "50", category: "otro", spentOn: "2026-10-07" }))).ok, true);
    assert.equal((await tdb.expenses.findMany({ with: { sportsCategory: true } }))[0].category, "otro");
    assert.ok((await expenses.createExpense(undefined, form({ description: "Invalid date", amount: "50", category: "otro", spentOn: "2026-02-30" }))).error);
    const [league] = await tx.insert(schema.schools).values({ name: "Liga QA", slug: id(), kind: "league" }).returning();
    await tx.insert(schema.memberships).values({ schoolId: league.id, userId: admin.id, role: "admin" });
    const [leagueSeason] = await tx.insert(schema.seasons).values({ schoolId: league.id, name: "Temporada QA" }).returning();
    const [leagueTeam] = await tx.insert(schema.leagueTeams).values({ schoolId: league.id, name: "Equipo QA" }).returning();
    const [registration] = await tx.insert(schema.leagueCharges).values({ schoolId: league.id, seasonId: leagueSeason.id, teamId: leagueTeam.id, description: "Registration", amountCents: 10000, status: "canceled" }).returning();
    globalThis.securitySchool = league.id;
    await leagueActions.markRegistrationPaid(form({ id: registration.id, seasonId: leagueSeason.id }));
    globalThis.securitySchool = school.id;
    assert.equal((await tx.query.leagueCharges.findFirst({ where: eq(schema.leagueCharges.id, registration.id) })).status, "canceled");
    actor(user); // El usuario existente aceptó la invitación de coach del equipo.
    assert.equal((await notices.sendTeamNotice(undefined, form({ teamId: team.id, recipientId: otherUser.id, title: "Hello", body: "Team notice" }))).error !== undefined, true);
    await assert.rejects(notices.sendTeamNotice(undefined, form({ teamId: otherTeam.id, recipientId: "", title: "Hello", body: "Team notice" })), (e) => e?.digest?.startsWith("NEXT_REDIRECT;"));
    assert.equal((await notices.sendTeamNotice(undefined, form({ teamId: team.id, recipientId: user.id, title: "Hello", body: "Team notice" }))).ok, true);
    const logs = await tx.query.activityLog.findMany({ where: eq(schema.activityLog.schoolId, school.id) });
    assert.ok(logs.some((log) => log.actorId === admin.id && log.action === "Registrar pago de alumno" && log.status === "completed"));
    assert.ok(logs.some((log) => log.actorId === user.id && log.action === "Enviar aviso a tutores" && log.details.body?.[0] === "Team notice"));
    const adminInvite = await createStaffInvitation(school.id, null, otherUser.email, "admin");
    assert.equal(await acceptStaffInvitation(adminInvite.token, otherUser.id), school.id);
    assert.equal((await tx.query.memberships.findFirst({ where: eq(schema.memberships.userId, otherUser.id) })).role, "admin");
    assert.equal(await acceptStaffInvitation(adminInvite.token, owner.id), null);
    const ownerInvite = await createStaffInvitation(school.id, team.id, owner.email);
    await acceptStaffInvitation(ownerInvite.token, owner.id);
    assert.equal((await tx.query.memberships.findFirst({ where: eq(schema.memberships.userId, owner.id) })).role, "owner");
    assert.equal((await tx.execute("select relrowsecurity from pg_class where oid = 'public.activity_log'::regclass"))[0].relrowsecurity, true);

    assert.equal(await assignExistingCoach(school.id, otherTeam.id, user.email), true);
    assert.equal(await assignExistingCoach(school.id, otherTeam.id, user.email), true);
    assert.equal(await assignExistingCoach(school.id, foreignTeam.id, user.email), false);
    assert.deepEqual(new Set((await getCoachTeams(user.id, school.id)).map((team) => team.id)), new Set([team.id, otherTeam.id]));

    const { generateMonthlyCharges, generateAnnualRenewals } = await import("@/lib/recurring-billing");
    const { billingDate } = await import("@/lib/billing-rules");
    assert.equal(billingDate(new Date("2026-03-01T05:59:59Z")), "2026-02-28");
    const [academy] = await tx.insert(schema.schools).values({ name: "Becas QA", slug: id(), paymentDueDay: 10 }).returning();
    const [category] = await tx.insert(schema.categories).values({ schoolId: academy.id, name: "Sub-10" }).returning();
    const [partial, full, regular, inactive] = await tx.insert(schema.students).values([
      { firstName: "Parcial", categoryId: category.id, scholarshipPaymentDay: 5, enrolledOn: "2024-02-29" },
      { firstName: "Completa", enrolledOn: "2026-02-02" },
      { firstName: "Regular", enrolledOn: "2025-08-15" },
      { firstName: "Inactivo", status: "inactive", enrolledOn: "2024-02-28" },
    ].map((row) => ({ ...row, lastName: "QA", schoolId: academy.id }))).returning();
    const [generalPlan, categoryPlan] = await tx.insert(schema.plans).values([
      { kind: "monthly", name: "General", amountCents: 50000 },
      { kind: "monthly", name: "Sub-10", amountCents: 60000, categoryId: category.id },
      { kind: "enrollment", name: "Anual", amountCents: 30000, annualRenewalStartsOn: "2026-01-01" },
    ].map((row) => ({ ...row, schoolId: academy.id }))).returning();
    const [partialGrant, fixedGrant, fullGrant] = await tx.insert(schema.discounts).values([
      { name: "Deportiva", kind: "percent", value: 25 },
      { name: "Fija", kind: "fixed", value: 12000 },
      { name: "Completa", kind: "percent", value: 100 },
    ].map((row) => ({ ...row, schoolId: academy.id }))).returning();
    await tx.insert(schema.studentDiscounts).values([
      [partial, partialGrant], [partial, fixedGrant], [full, fullGrant],
    ].map(([student, grant]) => ({ schoolId: academy.id, studentId: student.id, discountId: grant.id })));
    assert.equal(await generateMonthlyCharges(academy.id, "2026-02", "2026-02-05"), 3);
    assert.equal(await generateMonthlyCharges(academy.id, "2026-02", "2026-02-05"), 0);
    const monthly = (period = "2026-02") => tx.query.charges.findMany({
      where: and(eq(schema.charges.schoolId, academy.id), eq(schema.charges.kind, "monthly"),
        eq(schema.charges.periodMonth, period)),
    }).then((rows) => new Map(rows.map((row) => [row.studentId, row])));
    let month = await monthly();
    assert.equal(month.get(partial.id).amountCents, 45000);
    assert.equal(month.get(partial.id).scholarshipName, "Deportiva");
    assert.equal(month.get(partial.id).planId, categoryPlan.id);
    assert.equal(month.get(partial.id).dueDate, "2026-02-05");
    assert.equal(month.get(full.id).amountCents, 0);
    assert.equal(month.get(full.id).status, "paid");
    assert.equal(month.get(regular.id).planId, generalPlan.id);
    assert.equal(month.has(inactive.id), false);
    await tx.update(schema.plans).set({ amountCents: 70000 }).where(eq(schema.plans.id, categoryPlan.id));
    await generateMonthlyCharges(academy.id, "2026-02", "2026-02-06");
    month = await monthly();
    assert.equal(month.get(partial.id).amountCents, 60000);
    assert.equal(month.get(full.id).status, "paid");

    // A late scholarship assignment must update an existing unpaid charge
    // even when the school's general payment day has passed.
    await tx.insert(schema.studentDiscounts).values({
      schoolId: academy.id, studentId: regular.id, discountId: fixedGrant.id,
    });
    await generateMonthlyCharges(academy.id, "2026-02", "2026-02-11", regular.id, false);
    const discounted = (await monthly()).get(regular.id);
    assert.equal(discounted.id, month.get(regular.id).id);
    assert.equal(discounted.amountCents, 38000);
    assert.equal(discounted.scholarshipName, "Fija");
    assert.equal(discounted.dueDate, "2026-02-10");
    assert.equal(discounted.status, "pending");

    await generateMonthlyCharges(academy.id, "2026-03", "2026-03-11", regular.id);
    const followingMonth = (await monthly("2026-03")).get(regular.id);
    assert.equal(followingMonth.periodMonth, "2026-03");
    assert.equal(followingMonth.amountCents, 38000);
    assert.equal((await monthly()).get(regular.id).amountCents, 38000);

    assert.equal(await generateAnnualRenewals(academy.id, "2026-02-27"), 0);
    assert.equal(await generateAnnualRenewals(academy.id, "2026-02-28"), 1);
    assert.equal(await generateAnnualRenewals(academy.id, "2026-02-28"), 0);
    const annual = await tx.query.charges.findFirst({
      where: and(eq(schema.charges.schoolId, academy.id), eq(schema.charges.renewalYear, 2026)),
    });
    assert.equal(annual.studentId, partial.id);
    assert.equal(annual.dueDate, "2026-02-28");

    const { chargeAutopayForPeriod } = await import("@/lib/stripe");
    assert.equal(academy.paymentGenerationDay, 1);
    await tx.insert(schema.memberships).values({ schoolId: academy.id, userId: owner.id, role: "owner" });
    actor(owner);
    globalThis.securitySchool = academy.id;
    const schedule = (generationDay, dueDay) => payments.setPaymentSchedule(undefined, form({ generationDay, dueDay }));
    assert.ok((await schedule(5, 4)).error);
    assert.equal((await tx.query.schools.findFirst({ where: eq(schema.schools.id, academy.id) })).paymentGenerationDay, 1);
    assert.deepEqual(await schedule(5, 10), { ok: true });

    const scheduled = (date) => generateMonthlyCharges(academy.id, date.slice(0, 7), date, undefined, "scheduled");
    assert.equal(await scheduled("2026-07-04"), 0);
    assert.equal((await monthly("2026-07")).size, 0);
    assert.equal(await scheduled("2026-07-05"), 3);
    assert.equal(await scheduled("2026-07-05"), 0);
    assert.equal((await monthly("2026-07")).get(partial.id).dueDate, "2026-07-05");
    assert.equal((await monthly("2026-07")).get(regular.id).dueDate, "2026-07-10");

    process.env.STRIPE_SECRET_KEY = "sk_test_local_mock";
    const stripeAttempts = [];
    globalThis.securityStripePayment = async (params) => {
      stripeAttempts.push(params);
      return { id: `pi_local_${params.metadata.chargeId}`, status: "succeeded" };
    };
    await tx.update(schema.schools).set({ stripeAccountId: "acct_local_mock", stripeChargesEnabled: true })
      .where(eq(schema.schools.id, academy.id));
    await tx.insert(schema.autopay).values([partial, regular].map((student) => ({
      schoolId: academy.id, studentId: student.id, userId: owner.id, status: "active",
      stripeCustomerId: `cus_${student.id}`, stripePaymentMethodId: `pm_${student.id}`,
    })));
    assert.equal(await chargeAutopayForPeriod(academy.id, "2026-07", "2026-07-04"), 0);
    assert.equal(await chargeAutopayForPeriod(academy.id, "2026-07", "2026-07-05"), 1);
    assert.equal(stripeAttempts[0].amount, 52500);
    assert.equal(await chargeAutopayForPeriod(academy.id, "2026-07", "2026-07-09"), 0);
    assert.equal(await chargeAutopayForPeriod(academy.id, "2026-07", "2026-07-11"), 1);
    assert.equal(await chargeAutopayForPeriod(academy.id, "2026-07", "2026-07-11"), 0);
    assert.equal(stripeAttempts.length, 2);
    assert.equal((await monthly("2026-07")).get(regular.id).status, "paid");

    assert.equal(await scheduled("2026-08-06"), 3);
    assert.equal(await scheduled("2026-08-06"), 0);
    const manual = await payments.generateCharges(undefined, form({ period: billingDate().slice(0, 7) }));
    assert.equal(manual.ok, true);
    assert.equal(stripeAttempts.length, 2);

    const { createSchool } = await import("@/app/onboarding/actions");
    const { initializeInstitutionCheckout } = await import("@/app/onboarding/pago/actions");
    const { getFamilyPortal } = await import("@/lib/guardians");
    const [newOwner] = await tx.insert(schema.users).values({ email: `${id()}@example.invalid` }).returning();
    actor(newOwner);
    await assert.rejects(getFamilyPortal(), (error) => error?.digest?.includes("/acceso-familias"));

    const schoolForm = form({ name: `Alta institucional ${id()}` });
    const checkouts = [];
    const clientSecret = "cs_test_institution_secret_mock";
    globalThis.securityInstitutionCheckout = async (schoolId, email) => {
      const [created] = await tx.select().from(schema.schools).where(eq(schema.schools.id, schoolId));
      assert.equal(email, newOwner.email);
      assert.equal(created.kind, "academy");
      assert.equal(created.sport, "futbol");
      assert.equal(created.institutionSubscriptionStatus, "not_started");
      assert.equal(created.trialExpiresAt, null);
      assert.equal(globalThis.securitySchool, schoolId);
      checkouts.push(schoolId);
      return { type: "embedded", clientSecret };
    };
    for (const fields of [{ kind: "league" }, { sport: "beisbol" }]) {
      const rejected = await createSchool(undefined, form({ name: "Alta fuera de catálogo", ...fields }));
      assert.match(rejected.error, /escuelas de fútbol/);
    }
    assert.equal((await tx.query.memberships.findMany({ where: eq(schema.memberships.userId, newOwner.id) })).length, 0);
    assert.equal(checkouts.length, 0);
    await assert.rejects(createSchool(undefined, schoolForm), (error) => error?.digest?.includes("/onboarding/pago"));
    const createdSchoolId = globalThis.securitySchool;
    await assert.rejects(createSchool(undefined, schoolForm), (error) => error?.digest?.includes("/onboarding/pago"));
    assert.equal(globalThis.securitySchool, createdSchoolId);
    assert.equal(checkouts.length, 0);
    assert.deepEqual(await initializeInstitutionCheckout(school.id), { type: "error" });
    assert.equal(checkouts.length, 0);
    assert.deepEqual(await initializeInstitutionCheckout(createdSchoolId), { type: "embedded", clientSecret });
    assert.deepEqual(checkouts, [createdSchoolId]);
    // Horarios: 6 pm de México sigue siendo "próximo" a mediodía, en cualquier zona del servidor.
    const { schoolNow } = await import("@/lib/calendar");
    const { monthOf } = await import("@/lib/finance");
    assert.ok(new Date("2026-12-26T18:00") > schoolNow(new Date("2026-12-26T18:01:00Z")));
    assert.ok(new Date("2026-12-26T18:00") < schoolNow(new Date("2026-12-27T00:01:00Z")));
    assert.equal(monthOf(new Date("2027-01-01T01:00:00Z")), "2026-12");

    // Partidos: reprogramar conserva respuestas y avisa; cancelar avisa una sola vez.
    const { toDatetimeLocal } = await import("@/lib/competition");
    const matchActions = await import("@/app/admin/partidos/actions");
    const sessionActions = await import("@/app/admin/asistencias/actions");
    const studentActions = await import("@/app/admin/alumnos/actions");
    actor(owner);
    globalThis.securitySchool = school.id;
    const notified = async (text) => (await getMyNotifications(user.id, 200, [school.id])).filter((notice) => notice.title.startsWith(text)).length;
    const [cup] = await tx.insert(schema.tournaments).values({ schoolId: school.id, name: "Copa" }).returning();
    const [game] = await tx.insert(schema.matches).values({
      schoolId: school.id, teamId: team.id, tournamentId: cup.id, opponentName: "Rival", kickoffAt: new Date("2041-05-01T10:00"),
    }).returning();
    const reloadGame = () => tx.query.matches.findFirst({ where: eq(schema.matches.id, game.id), with: { team: true } });
    await setCallups({ schoolId: school.id, matchId: game.id }, [student.id]);
    await tx.update(schema.callups).set({ rsvp: "yes" }).where(eq(schema.callups.matchId, game.id));
    const edit = (kickoff, extra = {}) => matchActions.updateMatch(undefined, form({ matchId: game.id, opponentName: "Rival", kickoff, isHome: "home", ...extra }));
    assert.deepEqual(await edit("2041-05-01T10:00"), { ok: true });
    assert.equal(await notified("Nueva fecha"), 0);
    await matchActions.setMatchStatus(form({ matchId: game.id, status: "postponed" }));
    await matchActions.setMatchStatus(form({ matchId: game.id, status: "postponed" }));
    assert.equal(await notified("Partido pospuesto"), 1);
    assert.deepEqual(await edit("2041-05-08T12:30"), { ok: true });
    assert.equal(await notified("Nueva fecha"), 1);
    assert.equal((await reloadGame()).status, "scheduled");
    assert.equal(toDatetimeLocal((await reloadGame()).kickoffAt), "2041-05-08T12:30");
    assert.equal((await tx.query.callups.findFirst({ where: eq(schema.callups.matchId, game.id) })).rsvp, "yes");
    const [foreignGame] = await tx.insert(schema.matches).values({ schoolId: foreignSchool.id, teamId: foreignTeam.id, opponentName: "X", kickoffAt: new Date("2041-05-01T10:00") }).returning();
    assert.ok((await edit("2041-06-01T10:00", { matchId: foreignGame.id })).error);
    assert.deepEqual(await sessionActions.updateSession(undefined, form({ sessionId: session.id, kind: "training", title: "Test", startsAt: "2041-05-02T17:00" })), { ok: true });
    assert.equal(toDatetimeLocal((await tdb.sessions.findById(session.id)).startsAt), "2041-05-02T17:00");
    assert.equal((await tdb.attendance.findMany({ where: eq(schema.attendance.sessionId, session.id) })).length, roster.length);

    // Marcador en vivo: corregir eventos corrige el resultado, la tabla y conserva asistencias.
    const ownRow = () => tx.query.tournamentStandings.findFirst({ where: eq(schema.tournamentStandings.tournamentId, cup.id) });
    const addEvent = async (type, studentId) => {
      const eventId = id();
      await captureMatchEvent(game.id, owner.id, { type, studentId, eventId });
      return eventId;
    };
    await tdb.matchPlayerStats.replaceForMatch(game.id, [{ studentId: teammate.id, assists: 2, minutesPlayed: 40 }]);
    const goal = await addEvent("goal", student.id);
    await addEvent("goal", student.id);
    const final = await addEvent("full_time");
    assert.equal((await ownRow()).goalsFor, 2);
    await correctMatchEvent(game.id, owner.id, goal);
    assert.equal((await reloadGame()).ourScore, 1);
    assert.equal((await ownRow()).goalsFor, 1);
    const gameStats = await tdb.matchPlayerStats.findMany({ where: eq(schema.matchPlayerStats.matchId, game.id) });
    assert.equal(gameStats.find((row) => row.studentId === student.id).goals, 1);
    assert.equal(gameStats.find((row) => row.studentId === teammate.id).assists, 2);
    await correctMatchEvent(game.id, owner.id, final);
    assert.equal((await reloadGame()).status, "scheduled");
    assert.equal((await reloadGame()).ourScore, null);
    assert.equal((await ownRow()).played, 0);
    // El resultado manual actualiza la tabla, salvo que la escuela ya lleve más partidos a mano.
    const result = (ourScore) => matchActions.saveResult(undefined, form({ matchId: game.id, ourScore, opponentScore: 0, studentIds: "" }));
    assert.deepEqual(await result(3), { ok: true });
    assert.equal((await ownRow()).goalsFor, 3);
    await tx.update(schema.tournamentStandings).set({ played: 5, goalsFor: 9 }).where(eq(schema.tournamentStandings.tournamentId, cup.id));
    await result(4);
    assert.equal((await ownRow()).goalsFor, 9);

    // Baja de alumnos: conserva pagos y deja de avisar; borrar exige baja y cero cargos.
    const findStudent = (studentId) => tx.query.students.findFirst({ where: eq(schema.students.id, studentId) });
    const { guardiansOfTeam } = await import("@/lib/notifications");
    await studentActions.deleteStudent(form({ id: student.id }));
    assert.equal((await findStudent(student.id)).status, "active");
    for (const target of [student, teammate]) await studentActions.setStudentStatus(form({ id: target.id, status: "inactive" }));
    assert.equal((await guardiansOfTeam(team.id)).length, 0);
    await studentActions.deleteStudent(form({ id: student.id }));
    assert.ok(await findStudent(student.id), "un alumno con cargos no se borra");
    await studentActions.deleteStudent(form({ id: teammate.id }));
    assert.equal(await findStudent(teammate.id), undefined);
    await studentActions.setStudentStatus(form({ id: foreignStudent.id, status: "inactive" }));
    assert.equal((await findStudent(foreignStudent.id)).status, "active");
    await studentActions.setStudentStatus(form({ id: student.id, status: "active" }));
    assert.equal((await findStudent(student.id)).status, "active");

    // Inscripción de liga: solo la registra un pago de la misma cuenta e importe.
    const { createRegistrationCheckout, recordRegistrationPayment } = await import("@/lib/league-billing");
    await tx.update(schema.schools).set({ stripeAccountId: "acct_liga_mock", stripeChargesEnabled: true }).where(eq(schema.schools.id, league.id));
    globalThis.securityCheckout = {
      create: async () => ({ id: "cs_liga", url: "https://checkout.invalid/nuevo" }),
      retrieve: async () => ({ id: "cs_liga", status: "open", url: "https://checkout.invalid/abierto" }),
    };
    assert.equal(await createRegistrationCheckout(registration.id, "https://app.invalid"), null);
    await tx.update(schema.leagueCharges).set({ status: "pending" }).where(eq(schema.leagueCharges.id, registration.id));
    assert.equal(await createRegistrationCheckout(registration.id, "https://app.invalid"), "https://checkout.invalid/nuevo");
    assert.equal(await createRegistrationCheckout(registration.id, "https://app.invalid"), "https://checkout.invalid/abierto");
    const leaguePayment = { id: "cs_liga", metadata: { leagueChargeId: registration.id }, payment_status: "paid", amount_total: 10000, currency: "mxn", payment_intent: "pi_liga" };
    assert.equal(await recordRegistrationPayment(leaguePayment, "acct_local_mock"), false);
    assert.equal(await recordRegistrationPayment({ ...leaguePayment, amount_total: 1 }, "acct_liga_mock"), false);
    assert.equal(await recordRegistrationPayment(leaguePayment, "acct_liga_mock"), true);
    assert.equal(await recordRegistrationPayment(leaguePayment, "acct_liga_mock"), false);

    // Correos: texto sin HTML ajeno, lotes de 100 y reintento individual si el lote se rechaza.
    const { renderEmail, sendEmails } = await import("@/lib/email");
    assert.ok(!renderEmail('<a href="https://malo.invalid">x</a>', "<img>").match(/<a |<img/));
    const realFetch = globalThis.fetch;
    const mailEnv = [process.env.RESEND_API_KEY, process.env.EMAIL_FROM];
    try {
      process.env.RESEND_API_KEY = "re_local_mock";
      process.env.EMAIL_FROM = "qa@example.invalid";
      const sent = [];
      globalThis.fetch = async (url, init) => {
        const batch = String(url).endsWith("/batch");
        const size = batch ? JSON.parse(init.body).length : 1;
        sent.push([batch, size]);
        return new Response("{}", { status: size === 2 ? 422 : 200 });
      };
      await sendEmails(Array.from({ length: 102 }, (_, i) => ({ to: `${i}@example.invalid`, subject: "s", html: "h" })));
      assert.deepEqual(sent, [[true, 100], [true, 2], [false, 1], [false, 1]]);
    } finally {
      globalThis.fetch = realFetch;
      for (const [index, name] of ["RESEND_API_KEY", "EMAIL_FROM"].entries()) {
        if (mailEnv[index] === undefined) delete process.env[name];
        else process.env[name] = mailEnv[index];
      }
    }
    throw rollback;
  });
} catch (error) {
  if (error !== rollback) throw error;
  console.log("Seguridad: permisos, cobros, avisos, partidos, bajas, recordatorios e invitaciones comprobados en Postgres local con rollback.");
} finally {
  delete globalThis.securityDb;
  delete globalThis.securitySession;
  delete globalThis.securitySchool;
  delete globalThis.securityStripePayment;
  delete globalThis.securityInstitutionCheckout;
  delete globalThis.securityCheckout;
  if (previousStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
  else process.env.STRIPE_SECRET_KEY = previousStripeKey;
  await client.end();
}
