import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { config } from "dotenv";
import bcrypt from "bcryptjs";
import postgres from "postgres";

config({ path: [".env.local", ".env"], quiet: true });

const dbUrlRaw = process.env.DATABASE_URL ?? "";
if (!dbUrlRaw) {
  throw new Error("DATABASE_URL no está definida en el entorno local.");
}
const target = new URL(dbUrlRaw);
if (!["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)) {
  throw new Error("db:seed-mobile-qa rechaza hosts remotos: solo admite PostgreSQL local.");
}

const IDS = {
  schoolA: "00000000-0000-4000-8000-000000000101",
  schoolB: "00000000-0000-4000-8000-000000000102",
  leagueL: "00000000-0000-4000-8000-000000000103",
  catA10: "00000000-0000-4000-8000-000000000201",
  catA12: "00000000-0000-4000-8000-000000000202",
  catB10: "00000000-0000-4000-8000-000000000203",
  teamA1: "00000000-0000-4000-8000-000000000301",
  teamA2: "00000000-0000-4000-8000-000000000302",
  teamB1: "00000000-0000-4000-8000-000000000303",
  tutor: "00000000-0000-4000-8000-000000000401",
  cotutor: "00000000-0000-4000-8000-000000000402",
  ajeno: "00000000-0000-4000-8000-000000000403",
  nuevo: "00000000-0000-4000-8000-000000000404",
  sinVerificar: "00000000-0000-4000-8000-000000000405",
  dueno: "00000000-0000-4000-8000-000000000406",
  admin: "00000000-0000-4000-8000-000000000407",
  coach: "00000000-0000-4000-8000-000000000408",
  doble: "00000000-0000-4000-8000-000000000409",
  proveedor: "00000000-0000-4000-8000-000000000410",
  studentAlex: "00000000-0000-4000-8000-000000000501",
  studentSam: "00000000-0000-4000-8000-000000000502",
  studentDani: "00000000-0000-4000-8000-000000000503",
  studentLeo: "00000000-0000-4000-8000-000000000504",
  studentBruno: "00000000-0000-4000-8000-000000000505",
  studentVale: "00000000-0000-4000-8000-000000000506",
  tournamentA: "00000000-0000-4000-8000-000000000601",
  matchA1Main: "00000000-0000-4000-8000-000000000701",
  matchA1Partial: "00000000-0000-4000-8000-000000000702",
  matchA1Canceled: "00000000-0000-4000-8000-000000000703",
  matchB1: "00000000-0000-4000-8000-000000000704",
  matchA2Alien: "00000000-0000-4000-8000-000000000705",
  sessionA1Training: "00000000-0000-4000-8000-000000000801",
  sessionA1Event: "00000000-0000-4000-8000-000000000802",
  callupAlexMain: "00000000-0000-4000-8000-000000000901",
  callupSamMain: "00000000-0000-4000-8000-000000000902",
  callupDaniMain: "00000000-0000-4000-8000-000000000903",
  callupAlexPartial: "00000000-0000-4000-8000-000000000904",
  callupValeB1: "00000000-0000-4000-8000-000000000905",
  callupBrunoAlien: "00000000-0000-4000-8000-000000000906",
  planMonthlyA: "00000000-0000-4000-8000-000000000a01",
  discountFullA: "00000000-0000-4000-8000-000000000a02",
  chargePending: "00000000-0000-4000-8000-000000000a03",
  chargeScholarship: "00000000-0000-4000-8000-000000000a04",
  chargePaid: "00000000-0000-4000-8000-000000000a05",
  noticeA: "00000000-0000-4000-8000-000000000b01",
  noticeB: "00000000-0000-4000-8000-000000000b02",
  invValid: "00000000-0000-4000-8000-000000000c01",
  invConsumed: "00000000-0000-4000-8000-000000000c02",
  invExpired: "00000000-0000-4000-8000-000000000c03",
  invRevoked: "00000000-0000-4000-8000-000000000c04",
  invStaff: "00000000-0000-4000-8000-000000000c05",
};

function schoolDateParts(now = new Date()) {
  const formatted = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Mexico_City",
    dateStyle: "short",
  }).format(now);
  const [y, m, d] = formatted.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(base, days) {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

function ymd(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Igualar `PgTimestamp.mapToDriverValue` de Drizzle (`date.toISOString()`) al sembrar con SQL directo.
function civilDate(dateStr, timeStr) {
  return new Date(`${dateStr}T${timeStr}`).toISOString();
}

const baseArg = process.argv.find((arg) => arg.startsWith("--base-date="));
const todaySchool = baseArg
  ? new Date(`${baseArg.slice("--base-date=".length)}T00:00:00`)
  : schoolDateParts();

// Elige el sábado a >= 7 días para que siempre sea futuro en /padres/agenda y caiga en una ventana de 14 días.
const minTarget = addDays(todaySchool, 7);
const daysToSaturday = (6 - minTarget.getDay() + 7) % 7;
const matchSaturday = addDays(minTarget, daysToSaturday);
const trainingThursday = addDays(matchSaturday, -2);
const matchSunday = addDays(matchSaturday, 1);
const eventMonday = addDays(matchSaturday, 2);
const canceledTuesday = addDays(matchSaturday, 3);
const windowFrom = ymd(addDays(matchSaturday, -4));
const windowUntil = ymd(addDays(matchSaturday, 10));

const scenarioPath = resolve(".local/mobile-qa-scenario.json");
let password = randomBytes(12).toString("base64url");
if (existsSync(scenarioPath)) {
  try {
    const existing = JSON.parse(readFileSync(scenarioPath, "utf8"));
    if (typeof existing.password === "string" && existing.password.length >= 10) {
      password = existing.password;
    }
  } catch {
    // Regenerar si el archivo previo estaba corrupto.
  }
}
const passwordHash = await bcrypt.hash(password, 10);

const ACCOUNTS = [
  { id: IDS.tutor, name: "Paty Morales", email: "tutor.qa@escuelitas.test", verified: true, withPassword: true },
  { id: IDS.cotutor, name: "Raúl Morales", email: "cotutor.qa@escuelitas.test", verified: true, withPassword: true },
  { id: IDS.ajeno, name: "Clara Soto", email: "ajeno.qa@escuelitas.test", verified: true, withPassword: true },
  { id: IDS.nuevo, name: "Cuenta Nueva", email: "nuevo.qa@escuelitas.test", verified: true, withPassword: true },
  { id: IDS.sinVerificar, name: "Correo Sin Verificar", email: "sinverificar.qa@escuelitas.test", verified: false, withPassword: true },
  { id: IDS.dueno, name: "Dirección QA", email: "dueno.qa@escuelitas.test", verified: true, withPassword: true },
  { id: IDS.admin, name: "Administración QA", email: "admin.qa@escuelitas.test", verified: true, withPassword: true },
  { id: IDS.coach, name: "Profe Martín", email: "coach.qa@escuelitas.test", verified: true, withPassword: true },
  { id: IDS.doble, name: "Elena Ríos", email: "doble.qa@escuelitas.test", verified: true, withPassword: true },
  { id: IDS.proveedor, name: "Cuenta Proveedor", email: "proveedor.qa@escuelitas.test", verified: true, withPassword: false },
];

const sql = postgres(target.href, { max: 1, prepare: false, connect_timeout: 5 });

try {
  await sql.begin(async (tx) => {
    // 1. Organizaciones: Escuelas A y B + Liga L
    const orgs = [
      { id: IDS.schoolA, name: "Academia Águilas QA", slug: "qa-escuela-a", kind: "academy", city: "Ciudad de México", color: "#216142" },
      { id: IDS.schoolB, name: "Academia Zorros QA", slug: "qa-escuela-b", kind: "academy", city: "Guadalajara", color: "#184d33" },
      { id: IDS.leagueL, name: "Liga Metropolitana QA", slug: "qa-liga-l", kind: "league", city: "Ciudad de México", color: "#216142" },
    ];
    for (const org of orgs) {
      await tx`
        insert into schools (id, name, slug, kind, sport, city, primary_color, institution_subscription_status)
        values (${org.id}, ${org.name}, ${org.slug}, ${org.kind}, 'futbol', ${org.city}, ${org.color}, 'active')
        on conflict (id) do update set
          name = excluded.name,
          slug = excluded.slug,
          kind = excluded.kind,
          city = excluded.city,
          primary_color = excluded.primary_color,
          institution_subscription_status = 'active'
      `;
    }

    // 2. Categorías y equipos A1, A2, B1
    for (const cat of [
      { id: IDS.catA10, schoolId: IDS.schoolA, name: "Sub-10 QA", year: 2016 },
      { id: IDS.catA12, schoolId: IDS.schoolA, name: "Sub-12 QA", year: 2014 },
      { id: IDS.catB10, schoolId: IDS.schoolB, name: "Sub-10 QA", year: 2016 },
    ]) {
      await tx`
        insert into categories (id, school_id, name, birth_year)
        values (${cat.id}, ${cat.schoolId}, ${cat.name}, ${cat.year})
        on conflict (id) do update set name = excluded.name, birth_year = excluded.birth_year
      `;
    }

    for (const team of [
      { id: IDS.teamA1, schoolId: IDS.schoolA, categoryId: IDS.catA10, name: "Sub-10 Águilas", color: "#216142" },
      { id: IDS.teamA2, schoolId: IDS.schoolA, categoryId: IDS.catA12, name: "Sub-12 Halcones", color: "#184d33" },
      { id: IDS.teamB1, schoolId: IDS.schoolB, categoryId: IDS.catB10, name: "Sub-10 Zorros", color: "#184d33" },
    ]) {
      await tx`
        insert into teams (id, school_id, category_id, name, color)
        values (${team.id}, ${team.schoolId}, ${team.categoryId}, ${team.name}, ${team.color})
        on conflict (id) do update set
          category_id = excluded.category_id,
          name = excluded.name,
          color = excluded.color
      `;
    }

    // 3. Usuarios sintéticos
    for (const acct of ACCOUNTS) {
      const verifiedAt = acct.verified ? new Date() : null;
      const hash = acct.withPassword ? passwordHash : null;
      await tx`
        insert into users (id, name, email, email_verified, password_hash)
        values (${acct.id}, ${acct.name}, ${acct.email}, ${verifiedAt}, ${hash})
        on conflict (id) do update set
          name = excluded.name,
          email = excluded.email,
          email_verified = excluded.email_verified,
          password_hash = excluded.password_hash
      `;
    }

    await tx`
      insert into accounts (user_id, type, provider, provider_account_id)
      values (${IDS.proveedor}, 'oauth', 'google', 'qa-google-provider-410')
      on conflict (provider, provider_account_id) do update set user_id = excluded.user_id
    `;

    // Limpiar membresías y vínculos previos de los usuarios QA para que el estado sea exacto
    const qaUserIds = ACCOUNTS.map((a) => a.id);
    await tx`delete from coach_teams where user_id = any(${qaUserIds})`;
    await tx`delete from guardianships where user_id = any(${qaUserIds})`;
    await tx`delete from memberships where user_id = any(${qaUserIds})`;

    // 4. Membresías y asignaciones de entrenador
    const membershipRows = [
      { userId: IDS.dueno, schoolId: IDS.schoolA, role: "owner", alsoCoach: false },
      { userId: IDS.dueno, schoolId: IDS.schoolB, role: "owner", alsoCoach: false },
      { userId: IDS.dueno, schoolId: IDS.leagueL, role: "owner", alsoCoach: false },
      { userId: IDS.admin, schoolId: IDS.schoolA, role: "admin", alsoCoach: false },
      { userId: IDS.coach, schoolId: IDS.schoolA, role: "coach", alsoCoach: false },
      { userId: IDS.doble, schoolId: IDS.schoolA, role: "admin", alsoCoach: true },
      { userId: IDS.tutor, schoolId: IDS.schoolA, role: "parent", alsoCoach: false },
      { userId: IDS.tutor, schoolId: IDS.schoolB, role: "parent", alsoCoach: false },
      { userId: IDS.cotutor, schoolId: IDS.schoolA, role: "parent", alsoCoach: false },
      { userId: IDS.ajeno, schoolId: IDS.schoolA, role: "parent", alsoCoach: false },
    ];
    for (const m of membershipRows) {
      await tx`
        insert into memberships (id, user_id, school_id, role, also_coach)
        values (${randomUUID()}, ${m.userId}, ${m.schoolId}, ${m.role}, ${m.alsoCoach})
      `;
    }

    await tx`
      insert into coach_teams (id, school_id, user_id, team_id)
      values
        (${randomUUID()}, ${IDS.schoolA}, ${IDS.coach}, ${IDS.teamA1}),
        (${randomUUID()}, ${IDS.schoolA}, ${IDS.doble}, ${IDS.teamA1})
    `;

    // 5. Alumnos (4 en A1, 1 ajeno en A2, 1 tercer hijo en B1)
    const studentRows = [
      { id: IDS.studentAlex, schoolId: IDS.schoolA, categoryId: IDS.catA10, teamId: IDS.teamA1, firstName: "Alex", lastName: "Morales", guardianEmail: "tutor.qa@escuelitas.test" },
      { id: IDS.studentSam, schoolId: IDS.schoolA, categoryId: IDS.catA10, teamId: IDS.teamA1, firstName: "Sam", lastName: "Morales", guardianEmail: "tutor.qa@escuelitas.test" },
      { id: IDS.studentDani, schoolId: IDS.schoolA, categoryId: IDS.catA10, teamId: IDS.teamA1, firstName: "Dani", lastName: "Ríos", guardianEmail: "doble.qa@escuelitas.test" },
      { id: IDS.studentLeo, schoolId: IDS.schoolA, categoryId: IDS.catA10, teamId: IDS.teamA1, firstName: "Leo", lastName: "Vega", guardianEmail: "sinverificar.qa@escuelitas.test" },
      { id: IDS.studentBruno, schoolId: IDS.schoolA, categoryId: IDS.catA12, teamId: IDS.teamA2, firstName: "Bruno", lastName: "Soto", guardianEmail: "ajeno.qa@escuelitas.test" },
      { id: IDS.studentVale, schoolId: IDS.schoolB, categoryId: IDS.catB10, teamId: IDS.teamB1, firstName: "Vale", lastName: "Morales", guardianEmail: "tutor.qa@escuelitas.test" },
    ];
    for (const s of studentRows) {
      await tx`
        insert into students (id, school_id, category_id, team_id, first_name, last_name, guardian_email, status, enrolled_on)
        values (${s.id}, ${s.schoolId}, ${s.categoryId}, ${s.teamId}, ${s.firstName}, ${s.lastName}, ${s.guardianEmail}, 'active', '2026-01-15')
        on conflict (id) do update set
          school_id = excluded.school_id,
          category_id = excluded.category_id,
          team_id = excluded.team_id,
          first_name = excluded.first_name,
          last_name = excluded.last_name,
          guardian_email = excluded.guardian_email,
          status = 'active'
      `;
    }

    // Vínculos familiares (Tutor T con 3 hijos; segundo tutor de Alex; tutor ajeno de Bruno; doble rol con Dani)
    await tx`
      insert into guardianships (id, user_id, student_id)
      values
        (${randomUUID()}, ${IDS.tutor}, ${IDS.studentAlex}),
        (${randomUUID()}, ${IDS.tutor}, ${IDS.studentSam}),
        (${randomUUID()}, ${IDS.tutor}, ${IDS.studentVale}),
        (${randomUUID()}, ${IDS.cotutor}, ${IDS.studentAlex}),
        (${randomUUID()}, ${IDS.ajeno}, ${IDS.studentBruno}),
        (${randomUUID()}, ${IDS.doble}, ${IDS.studentDani})
    `;

    // 6. Torneo, partidos, sesiones, asistencia (4 estados) y convocatorias
    await tx`
      insert into tournaments (id, school_id, category_id, name, format, status, starts_on)
      values (${IDS.tournamentA}, ${IDS.schoolA}, ${IDS.catA10}, 'Copa Invierno QA', 'league', 'active', ${windowFrom})
      on conflict (id) do update set name = excluded.name, status = 'active', starts_on = excluded.starts_on
    `;

    const matchesToSeed = [
      {
        id: IDS.matchA1Main,
        schoolId: IDS.schoolA,
        tournamentId: IDS.tournamentA,
        teamId: IDS.teamA1,
        opponentName: "Club Sol",
        isHome: true,
        kickoffAt: civilDate(ymd(matchSaturday), "18:00:00"),
        location: "Cancha 2",
        requiredUniform: "Local verde",
        status: "scheduled",
      },
      {
        id: IDS.matchA1Partial,
        schoolId: IDS.schoolA,
        tournamentId: null,
        teamId: IDS.teamA1,
        opponentName: "Atlético Norte",
        isHome: false,
        kickoffAt: civilDate(ymd(matchSunday), "10:30:00"),
        location: "Campo Norte",
        requiredUniform: "Visita blanco",
        status: "scheduled",
      },
      {
        id: IDS.matchA1Canceled,
        schoolId: IDS.schoolA,
        tournamentId: null,
        teamId: IDS.teamA1,
        opponentName: "Rayos FC",
        isHome: true,
        kickoffAt: civilDate(ymd(canceledTuesday), "16:00:00"),
        location: "Cancha 1",
        requiredUniform: null,
        status: "canceled",
      },
      {
        id: IDS.matchB1,
        schoolId: IDS.schoolB,
        tournamentId: null,
        teamId: IDS.teamB1,
        opponentName: "Leones del Sur",
        isHome: true,
        kickoffAt: civilDate(ymd(matchSaturday), "12:00:00"),
        location: "Unidad Deportiva Sur",
        requiredUniform: "Local verde oscuro",
        status: "scheduled",
      },
      {
        id: IDS.matchA2Alien,
        schoolId: IDS.schoolA,
        tournamentId: null,
        teamId: IDS.teamA2,
        opponentName: "Titanes",
        isHome: true,
        kickoffAt: civilDate(ymd(matchSaturday), "19:30:00"),
        location: "Cancha 3",
        requiredUniform: null,
        status: "scheduled",
      },
    ];

    for (const m of matchesToSeed) {
      await tx`
        insert into matches (id, school_id, tournament_id, team_id, opponent_name, is_home, kickoff_at, location, required_uniform, status)
        values (${m.id}, ${m.schoolId}, ${m.tournamentId}, ${m.teamId}, ${m.opponentName}, ${m.isHome}, ${m.kickoffAt}, ${m.location}, ${m.requiredUniform}, ${m.status})
        on conflict (id) do update set
          tournament_id = excluded.tournament_id,
          team_id = excluded.team_id,
          opponent_name = excluded.opponent_name,
          is_home = excluded.is_home,
          kickoff_at = excluded.kickoff_at,
          location = excluded.location,
          required_uniform = excluded.required_uniform,
          status = excluded.status
      `;
    }

    const sessionsToSeed = [
      {
        id: IDS.sessionA1Training,
        schoolId: IDS.schoolA,
        teamId: IDS.teamA1,
        kind: "training",
        title: "Técnica y definición",
        startsAt: civilDate(ymd(trainingThursday), "17:00:00"),
        location: "Cancha 1",
      },
      {
        id: IDS.sessionA1Event,
        schoolId: IDS.schoolA,
        teamId: IDS.teamA1,
        kind: "event",
        title: "Reunión de inicio de torneo",
        startsAt: civilDate(ymd(eventMonday), "18:30:00"),
        location: "Explanada principal",
      },
    ];

    for (const s of sessionsToSeed) {
      await tx`
        insert into training_sessions (id, school_id, team_id, kind, title, starts_at, location)
        values (${s.id}, ${s.schoolId}, ${s.teamId}, ${s.kind}, ${s.title}, ${s.startsAt}, ${s.location})
        on conflict (id) do update set
          team_id = excluded.team_id,
          kind = excluded.kind,
          title = excluded.title,
          starts_at = excluded.starts_at,
          location = excluded.location
      `;
    }

    // Sesión con cuatro alumnos en los cuatro estados de asistencia
    await tx`delete from attendance where session_id = ${IDS.sessionA1Training}`;
    for (const [studentId, status] of [
      [IDS.studentAlex, "present"],
      [IDS.studentSam, "late"],
      [IDS.studentDani, "excused"],
      [IDS.studentLeo, "absent"],
    ]) {
      await tx`
        insert into attendance (id, school_id, session_id, student_id, status)
        values (${randomUUID()}, ${IDS.schoolA}, ${IDS.sessionA1Training}, ${studentId}, ${status})
      `;
    }

    // Reiniciar convocatorias del escenario a pending
    await tx`
      delete from callups
      where match_id = any(${[IDS.matchA1Main, IDS.matchA1Partial, IDS.matchA1Canceled, IDS.matchB1, IDS.matchA2Alien]})
    `;
    const callupRows = [
      { id: IDS.callupAlexMain, schoolId: IDS.schoolA, matchId: IDS.matchA1Main, studentId: IDS.studentAlex },
      { id: IDS.callupSamMain, schoolId: IDS.schoolA, matchId: IDS.matchA1Main, studentId: IDS.studentSam },
      { id: IDS.callupDaniMain, schoolId: IDS.schoolA, matchId: IDS.matchA1Main, studentId: IDS.studentDani },
      { id: IDS.callupAlexPartial, schoolId: IDS.schoolA, matchId: IDS.matchA1Partial, studentId: IDS.studentAlex },
      { id: IDS.callupValeB1, schoolId: IDS.schoolB, matchId: IDS.matchB1, studentId: IDS.studentVale },
      { id: IDS.callupBrunoAlien, schoolId: IDS.schoolA, matchId: IDS.matchA2Alien, studentId: IDS.studentBruno },
    ];
    for (const c of callupRows) {
      await tx`
        insert into callups (id, school_id, match_id, student_id, rsvp, responded_at)
        values (${c.id}, ${c.schoolId}, ${c.matchId}, ${c.studentId}, 'pending', null)
      `;
    }

    // 7. Dos avisos, cargos (pendiente, cubierto por beca, pagado) y cuatro variantes de invitación
    await tx`
      insert into notifications (id, school_id, user_id, type, title, body, link, read_at)
      values
        (${IDS.noticeA}, ${IDS.schoolA}, ${IDS.tutor}, 'general', 'Llegar 20 minutos antes', 'Traer espinilleras e hidratación.', '/padres/agenda', null),
        (${IDS.noticeB}, ${IDS.schoolB}, ${IDS.tutor}, 'general', 'Cambio de acceso sur', 'Entrada por puerta 2 el sábado.', '/padres/agenda', null)
      on conflict (id) do update set read_at = null, title = excluded.title, body = excluded.body, created_at = excluded.created_at
    `;

    await tx`
      insert into plans (id, school_id, name, kind, amount_cents)
      values (${IDS.planMonthlyA}, ${IDS.schoolA}, 'Mensualidad QA', 'monthly', 65000)
      on conflict (id) do update set amount_cents = excluded.amount_cents
    `;
    await tx`
      insert into discounts (id, school_id, name, kind, value)
      values (${IDS.discountFullA}, ${IDS.schoolA}, 'Beca Completa QA', 'percent', 100)
      on conflict (id) do update set value = excluded.value
    `;
    await tx`
      insert into student_discounts (id, school_id, student_id, discount_id)
      values (${randomUUID()}, ${IDS.schoolA}, ${IDS.studentSam}, ${IDS.discountFullA})
      on conflict do nothing
    `;

    await tx`
      insert into charges (id, school_id, student_id, plan_id, kind, description, amount_cents, currency, period_month, due_date, status, paid_at, scholarship_name)
      values
        (${IDS.chargePending}, ${IDS.schoolA}, ${IDS.studentAlex}, ${IDS.planMonthlyA}, 'monthly', 'Mensualidad vigente QA', 65000, 'MXN', '2027-01', '2027-01-10', 'pending', null, null),
        (${IDS.chargeScholarship}, ${IDS.schoolA}, ${IDS.studentSam}, ${IDS.planMonthlyA}, 'monthly', 'Mensualidad beca 100% QA', 0, 'MXN', '2027-01', '2027-01-10', 'paid', now(), 'Beca Completa QA'),
        (${IDS.chargePaid}, ${IDS.schoolA}, ${IDS.studentAlex}, ${IDS.planMonthlyA}, 'monthly', 'Mensualidad anterior QA', 65000, 'MXN', '2026-12', '2026-12-10', 'paid', now(), null)
      on conflict (id) do update set
        amount_cents = excluded.amount_cents,
        status = excluded.status,
        paid_at = excluded.paid_at,
        scholarship_name = excluded.scholarship_name
    `;

    const expiredDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await tx`
      delete from guardian_invitations
      where id = any(${[IDS.invValid, IDS.invConsumed, IDS.invExpired, IDS.invRevoked]})
    `;
    await tx`
      insert into guardian_invitations (id, school_id, student_id, token, email, status, accepted_by_user_id, accepted_at, created_at)
      values
        (${IDS.invValid}, ${IDS.schoolA}, ${IDS.studentSam}, 'qa-inv-vigente-0001', 'cotutor.qa@escuelitas.test', 'pending', null, null, now()),
        (${IDS.invConsumed}, ${IDS.schoolA}, ${IDS.studentAlex}, 'qa-inv-consumida-0002', 'cotutor.qa@escuelitas.test', 'accepted', ${IDS.cotutor}, now(), now()),
        (${IDS.invExpired}, ${IDS.schoolA}, ${IDS.studentLeo}, 'qa-inv-caducada-0003', 'nuevo.qa@escuelitas.test', 'pending', null, null, ${expiredDate}),
        (${IDS.invRevoked}, ${IDS.schoolA}, ${IDS.studentLeo}, 'qa-inv-revocada-0004', 'nuevo.qa@escuelitas.test', 'revoked', null, null, now())
    `;
    // Enlace sintético para probar la aceptación del personal desde el emulador.
    await tx`delete from staff_invitations where id = ${IDS.invStaff}`;
    await tx`
      insert into staff_invitations (id, school_id, team_id, email, role, token, status)
      values (${IDS.invStaff}, ${IDS.schoolA}, ${IDS.teamA1}, 'nuevo.qa@escuelitas.test',
        'coach', 'qa-inv-personal-0005', 'pending')
    `;

  });

  mkdirSync(resolve(".local"), { recursive: true });
  writeFileSync(
    scenarioPath,
    JSON.stringify(
      {
        password,
        window: { from: windowFrom, until: windowUntil, matchDate: ymd(matchSaturday) },
        ids: IDS,
        accounts: Object.fromEntries(ACCOUNTS.map((a) => [a.id, a.email])),
      },
      null,
      2
    ) + "\n",
    { mode: 0o600 }
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        host: target.hostname,
        scenarioFile: ".local/mobile-qa-scenario.json",
        window: { from: windowFrom, until: windowUntil, matchStartsAtLocal: `${ymd(matchSaturday)}T18:00:00` },
        schools: ["qa-escuela-a", "qa-escuela-b", "qa-liga-l"],
        accountsSeeded: ACCOUNTS.map((a) => a.email),
      },
      null,
      2
    )
  );
} finally {
  await sql.end();
}
