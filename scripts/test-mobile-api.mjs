import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { config } from "dotenv";
import bcrypt from "bcryptjs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, sql } from "drizzle-orm";
import ts from "typescript";

config({ path: [".env.local", ".env"], quiet: true });

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL es requerida para test:mobile-api");
}
const dbHost = new URL(process.env.DATABASE_URL).hostname;
if (!["localhost", "127.0.0.1", "[::1]"].includes(dbHost)) {
  throw new Error("test:mobile-api solo admite PostgreSQL local");
}
if (!process.env.AUTH_SECRET) {
  process.env.AUTH_SECRET = "secreto-local-para-pruebas-mobile-api-0123456789";
}

const root = resolve("src");
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/db") {
      return { url: "mobile-test:db", shortCircuit: true };
    }
    if (specifier === "@/auth") {
      return { url: "mobile-test:auth", shortCircuit: true };
    }
    if (specifier === "next/cache") {
      return { url: "mobile-test:cache", shortCircuit: true };
    }
    if (specifier === "next/server") {
      return { url: "mobile-test:server", shortCircuit: true };
    }
    if (specifier === "next/headers") {
      return { url: "mobile-test:headers", shortCircuit: true };
    }
    if (
      specifier.startsWith("@/") ||
      (specifier.startsWith(".") &&
        context.parentURL?.startsWith(pathToFileURL(root).href))
    ) {
      const targetPath = specifier.startsWith("@/")
        ? resolve(root, specifier.slice(2))
        : fileURLToPath(new URL(specifier, context.parentURL));
      const file = [`${targetPath}.ts`, `${targetPath}/index.ts`].find(
        existsSync
      );
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    if (
      specifier.startsWith("next/") &&
      !specifier.startsWith("next/dist/") &&
      !specifier.endsWith(".js")
    ) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mobile-test:db") {
      return {
        format: "module",
        source: "export const db = globalThis.mobileTestDb;",
        shortCircuit: true,
      };
    }
    if (url === "mobile-test:auth") {
      return {
        format: "module",
        source: "export const auth = async () => globalThis.mobileWebSession ?? null;",
        shortCircuit: true,
      };
    }
    if (url === "mobile-test:cache") {
      return {
        format: "module",
        source:
          "export const revalidatePath = (p) => { globalThis.revalidatedPaths?.push(p); };",
        shortCircuit: true,
      };
    }
    if (url === "mobile-test:server") {
      return {
        format: "module",
        source: "export const after = (task) => { globalThis.afterTasks.push(task); };",
        shortCircuit: true,
      };
    }
    if (url === "mobile-test:headers") {
      return {
        format: "module",
        source:
          "export const cookies = async () => ({ get: () => undefined, set: () => {} }); export const headers = async () => new Headers();",
        shortCircuit: true,
      };
    }
    if (url.startsWith(pathToFileURL(root).href) && url.endsWith(".ts")) {
      const loaded = nextLoad(url, context);
      return {
        format: "module",
        source: ts.transpileModule(loaded.source.toString(), {
          compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
          },
        }).outputText,
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const schema = await import("@/db/schema");
const client = postgres(process.env.DATABASE_URL, {
  max: 1,
  prepare: false,
  connect_timeout: 5,
});
const database = drizzle(client, { schema });
const rollbackSignal = new Error("ROLLBACK_MOBILE_API_TESTS");

function assertErrorPayload(body) {
  assert.deepEqual(
    Object.keys(body).sort(),
    ["code", "message", "requestId"],
    "El error debe exponer únicamente code, message y requestId"
  );
  assert.equal(typeof body.code, "string");
  assert.ok(body.code.length > 0);
  assert.equal(typeof body.message, "string");
  assert.ok(body.message.length > 0);
  assert.equal(typeof body.requestId, "string");
  assert.ok(body.requestId.length > 0);
}

function assertSessionPayload(body) {
  assert.deepEqual(
    Object.keys(body).sort(),
    ["accessExpiresAt", "accessToken", "refreshExpiresAt", "refreshToken"]
  );
  assert.ok(body.accessToken.length >= 32);
  assert.ok(body.refreshToken.length >= 32);
  assert.notEqual(body.accessToken, body.refreshToken);
  assert.ok(!Number.isNaN(Date.parse(body.accessExpiresAt)));
  assert.ok(!Number.isNaN(Date.parse(body.refreshExpiresAt)));
  assert.ok(body.accessExpiresAt.endsWith("Z"));
  assert.ok(body.refreshExpiresAt.endsWith("Z"));
}

function assertNoStore(response) {
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
}

function jsonReq(url, method, body, extraHeaders = {}) {
  return new Request(url, {
    method,
    headers: {
      "content-type": "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

try {
  await database.transaction(async (tx) => {
    globalThis.mobileTestDb = tx;
    globalThis.revalidatedPaths = [];

    // 1. Verificar RLS y revocación de privilegios en tablas nuevas de M1
    for (const role of ["anon", "authenticated"]) {
      const exists = await tx.execute(
        sql`select 1 from pg_roles where rolname = ${role}`
      );
      if (!exists.length) {
        await tx.execute(sql.raw(`create role ${role} nologin`));
      }
    }
    for (const table of [
      "mobile_session_families",
      "mobile_session_tokens",
      "mobile_rate_limits",
    ]) {
      const [rls] = await tx.execute(
        sql`select relrowsecurity from pg_class where oid = ${`public.${table}`}::regclass`
      );
      assert.equal(rls.relrowsecurity, true, `Falta RLS en ${table}`);
      for (const role of ["anon", "authenticated"]) {
        const [priv] = await tx.execute(
          sql`select has_table_privilege(${role}, ${`public.${table}`}::regclass, 'SELECT,INSERT,UPDATE,DELETE') as allowed`
        );
        assert.equal(priv.allowed, false, `${role} no debe acceder a ${table}`);
      }
    }

    // Importar handlers y servicios reales
    const { POST: loginHandler } = await import(
      "@/app/api/mobile/v1/auth/login/route"
    );
    const { POST: refreshHandler } = await import(
      "@/app/api/mobile/v1/auth/refresh/route"
    );
    const { POST: logoutHandler } = await import(
      "@/app/api/mobile/v1/auth/logout/route"
    );
    const { GET: meHandler } = await import("@/app/api/mobile/v1/me/route");
    const { GET: agendaHandler } = await import(
      "@/app/api/mobile/v1/family/agenda/route"
    );
    const { PUT: callupResponseHandler } = await import(
      "@/app/api/mobile/v1/family/callups/[callupId]/response/route"
    );
    const {
      issueMobileSession,
      rotateMobileSession,
      requireMobileActor,
      hashOpaqueToken,
    } = await import("@/lib/mobile/sessions");
    const { respondToCallup } = await import("@/lib/callups");
    const { credentialsInputSchema, strictCredentialsInputSchema } =
      await import("@/lib/credentials");
    assert.equal(
      credentialsInputSchema.safeParse({
        email: "tutor@escuelitas.test",
        password: "secret",
        csrfToken: "nextauth-csrf",
        callbackUrl: "/padres/agenda",
      }).success,
      true,
      "Auth.js web envía csrfToken/callbackUrl dentro del payload de authorize()"
    );
    assert.equal(
      strictCredentialsInputSchema.safeParse({
        email: "tutor@escuelitas.test",
        password: "secret",
        csrfToken: "extra",
      }).success,
      false,
      "La API móvil debe seguir rechazando propiedades adicionales"
    );

    // 2. Construir escenario sintético aislado dentro del rollback
    const uid = () => crypto.randomUUID();
    const secretPassword = "PasswordPrueba!2027";
    const passwordHash = await bcrypt.hash(secretPassword, 10);

    const [schoolA, schoolB, leagueL] = await tx
      .insert(schema.schools)
      .values([
        {
          name: "Escuela A Test",
          slug: `test-a-${uid()}`,
          kind: "academy",
          institutionSubscriptionStatus: "active",
        },
        {
          name: "Escuela B Test",
          slug: `test-b-${uid()}`,
          kind: "academy",
          institutionSubscriptionStatus: "active",
        },
        {
          name: "Liga L Test",
          slug: `test-l-${uid()}`,
          kind: "league",
          institutionSubscriptionStatus: "active",
        },
      ])
      .returning();

    const [teamA1, teamA2, teamB1] = await tx
      .insert(schema.teams)
      .values([
        { schoolId: schoolA.id, name: "Sub-10 A1" },
        { schoolId: schoolA.id, name: "Sub-12 A2" },
        { schoolId: schoolB.id, name: "Sub-10 B1" },
      ])
      .returning();

    const now = new Date();
    const [
      tutor,
      alienTutor,
      unlinkedUser,
      unverifiedUser,
      dualUser,
      ownerUser,
      bareParentUser,
      oauthOnlyUser,
      autoClaimUser,
    ] = await tx
      .insert(schema.users)
      .values([
        {
          name: "Tutor Principal",
          email: `tutor.${uid()}@escuelitas.test`,
          emailVerified: now,
          passwordHash,
        },
        {
          name: "Tutor Ajeno",
          email: `ajeno.${uid()}@escuelitas.test`,
          emailVerified: now,
          passwordHash,
        },
        {
          name: "Sin Vínculos",
          email: `nuevo.${uid()}@escuelitas.test`,
          emailVerified: now,
          passwordHash,
        },
        {
          name: "Sin Verificar",
          email: `unverified.${uid()}@escuelitas.test`,
          emailVerified: null,
          passwordHash,
        },
        {
          name: "Doble Rol",
          email: `doble.${uid()}@escuelitas.test`,
          emailVerified: now,
          passwordHash,
        },
        {
          name: "Dueño",
          email: `dueno.${uid()}@escuelitas.test`,
          emailVerified: now,
          passwordHash,
        },
        {
          name: "Padre Sin Hijos",
          email: `bare.${uid()}@escuelitas.test`,
          emailVerified: now,
          passwordHash,
        },
        {
          name: "Solo Google",
          email: `oauth.${uid()}@escuelitas.test`,
          emailVerified: now,
          passwordHash: null,
        },
        {
          name: "Tutor AutoClaim",
          email: `claim.${uid()}@escuelitas.test`,
          emailVerified: now,
          passwordHash,
        },
      ])
      .returning();

    await tx.insert(schema.memberships).values([
      { userId: tutor.id, schoolId: schoolA.id, role: "parent" },
      { userId: tutor.id, schoolId: schoolB.id, role: "parent" },
      { userId: alienTutor.id, schoolId: schoolA.id, role: "parent" },
      {
        userId: dualUser.id,
        schoolId: schoolA.id,
        role: "admin",
        alsoCoach: true,
      },
      { userId: ownerUser.id, schoolId: schoolA.id, role: "owner" },
      { userId: ownerUser.id, schoolId: leagueL.id, role: "owner" },
      { userId: bareParentUser.id, schoolId: schoolA.id, role: "parent" },
    ]);

    const [
      sibling1,
      sibling2,
      teammateDual,
      unverifiedStudent,
      alienStudent,
      childB,
      autoClaimStudent,
    ] = await tx
      .insert(schema.students)
      .values([
        {
          schoolId: schoolA.id,
          teamId: teamA1.id,
          firstName: "Alex",
          lastName: "Test",
        },
        {
          schoolId: schoolA.id,
          teamId: teamA1.id,
          firstName: "Sam",
          lastName: "Test",
        },
        {
          schoolId: schoolA.id,
          teamId: teamA1.id,
          firstName: "Dani",
          lastName: "Test",
        },
        {
          schoolId: schoolA.id,
          teamId: teamA1.id,
          firstName: "Leo",
          lastName: "Test",
          guardianEmail: unverifiedUser.email,
        },
        {
          schoolId: schoolA.id,
          teamId: teamA2.id,
          firstName: "Bruno",
          lastName: "Ajeno",
        },
        {
          schoolId: schoolB.id,
          teamId: teamB1.id,
          firstName: "Vale",
          lastName: "Test",
        },
        {
          schoolId: schoolA.id,
          teamId: teamA1.id,
          firstName: "Nico",
          lastName: "Auto",
          guardianEmail: autoClaimUser.email,
        },
      ])
      .returning();

    await tx.insert(schema.guardianships).values([
      { userId: tutor.id, studentId: sibling1.id },
      { userId: tutor.id, studentId: sibling2.id },
      { userId: tutor.id, studentId: childB.id },
      { userId: alienTutor.id, studentId: alienStudent.id },
      { userId: dualUser.id, studentId: teammateDual.id },
    ]);

    const [matchMain, matchPartial, matchCanceled, matchAlienA2, matchB1] =
      await tx
        .insert(schema.matches)
        .values([
          {
            schoolId: schoolA.id,
            teamId: teamA1.id,
            opponentName: "Sol",
            isHome: true,
            kickoffAt: new Date("2027-01-09T18:00:00"),
            location: "Cancha 2",
            status: "scheduled",
          },
          {
            schoolId: schoolA.id,
            teamId: teamA1.id,
            opponentName: "Norte",
            isHome: false,
            kickoffAt: new Date("2027-01-10T10:30:00"),
            location: "Campo Norte",
            status: "scheduled",
          },
          {
            schoolId: schoolA.id,
            teamId: teamA1.id,
            opponentName: "Cancelado FC",
            isHome: true,
            kickoffAt: new Date("2027-01-11T16:00:00"),
            location: "Cancha 1",
            status: "canceled",
          },
          {
            schoolId: schoolA.id,
            teamId: teamA2.id,
            opponentName: "Rival Ajeno",
            isHome: true,
            kickoffAt: new Date("2027-01-09T19:00:00"),
            location: "Cancha 3",
            status: "scheduled",
          },
          {
            schoolId: schoolB.id,
            teamId: teamB1.id,
            opponentName: "Leones",
            isHome: true,
            kickoffAt: new Date("2027-01-09T12:00:00"),
            location: "Sur",
            status: "scheduled",
          },
        ])
        .returning();

    await tx.insert(schema.trainingSessions).values([
      {
        schoolId: schoolA.id,
        teamId: teamA1.id,
        kind: "training",
        title: "Entrenamiento táctico",
        startsAt: new Date("2027-01-08T17:00:00"),
        location: "Cancha 1",
      },
      {
        schoolId: schoolA.id,
        teamId: teamA1.id,
        kind: "event",
        title: "Foto oficial",
        startsAt: new Date("2027-01-12T11:00:00"),
        location: null,
      },
    ]);

    const [
      callupSib1,
      callupSib2,
      callupTeammate,
      callupPartialSib1,
      callupCanceledSib1,
      callupChildB,
    ] = await tx
      .insert(schema.callups)
      .values([
        {
          schoolId: schoolA.id,
          matchId: matchMain.id,
          studentId: sibling1.id,
          rsvp: "pending",
        },
        {
          schoolId: schoolA.id,
          matchId: matchMain.id,
          studentId: sibling2.id,
          rsvp: "pending",
        },
        {
          schoolId: schoolA.id,
          matchId: matchMain.id,
          studentId: teammateDual.id,
          rsvp: "pending",
        },
        {
          schoolId: schoolA.id,
          matchId: matchPartial.id,
          studentId: sibling1.id,
          rsvp: "pending",
        },
        {
          schoolId: schoolA.id,
          matchId: matchCanceled.id,
          studentId: sibling1.id,
          rsvp: "pending",
        },
        {
          schoolId: schoolB.id,
          matchId: matchB1.id,
          studentId: childB.id,
          rsvp: "pending",
        },
      ])
      .returning();

    // 3. Pruebas de /auth/login: validación 422, errores genéricos 401, no guardar token plano y límite 429
    {
      const nonJson = await loginHandler(
        new Request("http://localhost/api/mobile/v1/auth/login", {
          method: "POST",
          headers: { "content-type": "text/plain" },
          body: "hola",
        })
      );
      assert.equal(nonJson.status, 422);
      assertNoStore(nonJson);
      assertErrorPayload(await nonJson.json());

      const extraProp = await loginHandler(
        jsonReq("http://localhost/api/mobile/v1/auth/login", "POST", {
          email: tutor.email,
          password: secretPassword,
          extra: true,
        })
      );
      assert.equal(extraProp.status, 422);

      const unknownEmailRes = await loginHandler(
        jsonReq(
          "http://localhost/api/mobile/v1/auth/login",
          "POST",
          { email: "noexiste@escuelitas.test", password: secretPassword },
          { "x-forwarded-for": "10.10.0.1" }
        )
      );
      const wrongPassRes = await loginHandler(
        jsonReq(
          "http://localhost/api/mobile/v1/auth/login",
          "POST",
          { email: tutor.email, password: "incorrecta" },
          { "x-forwarded-for": "10.10.0.2" }
        )
      );
      const oauthRes = await loginHandler(
        jsonReq(
          "http://localhost/api/mobile/v1/auth/login",
          "POST",
          { email: oauthOnlyUser.email, password: secretPassword },
          { "x-forwarded-for": "10.10.0.3" }
        )
      );
      assert.equal(unknownEmailRes.status, 401);
      assert.equal(wrongPassRes.status, 401);
      assert.equal(oauthRes.status, 401);
      const b1 = await unknownEmailRes.json();
      const b2 = await wrongPassRes.json();
      assertErrorPayload(b1);
      assertErrorPayload(b2);
      assert.equal(b1.code, b2.code);
      assert.equal(b1.message, b2.message);

      // Límite de intentos por cuenta (8 intentos -> el 9° recibe 429 + Retry-After)
      let rateLimitedRes = null;
      for (let i = 0; i < 9; i++) {
        const res = await loginHandler(
          jsonReq(
            "http://localhost/api/mobile/v1/auth/login",
            "POST",
            { email: "ratelimit@escuelitas.test", password: "mal" },
            { "x-forwarded-for": `10.20.0.${i + 1}` }
          )
        );
        if (res.status === 429) {
          rateLimitedRes = res;
          break;
        }
      }
      assert.ok(rateLimitedRes, "Debe devolver 429 al superar el límite de login");
      assertNoStore(rateLimitedRes);
      assert.ok(Number(rateLimitedRes.headers.get("Retry-After")) >= 1);
      assertErrorPayload(await rateLimitedRes.json());
    }

    // 4. Correo sin verificar NO vincula alumnos; correo verificado vincula en login pero NO muta en GET /me
    {
      const unvLogin = await loginHandler(
        jsonReq(
          "http://localhost/api/mobile/v1/auth/login",
          "POST",
          { email: unverifiedUser.email, password: secretPassword },
          { "x-forwarded-for": "10.30.0.1" }
        )
      );
      assert.equal(unvLogin.status, 200);
      const unvSession = await unvLogin.json();
      assertSessionPayload(unvSession);
      const unvLinks = await tx.query.guardianships.findMany({
        where: eq(schema.guardianships.userId, unverifiedUser.id),
      });
      assert.equal(unvLinks.length, 0);
      assert.equal(unverifiedStudent.guardianEmail, unverifiedUser.email);

      const claimLogin = await loginHandler(
        jsonReq(
          "http://localhost/api/mobile/v1/auth/login",
          "POST",
          { email: autoClaimUser.email, password: secretPassword },
          { "x-forwarded-for": "10.30.0.2" }
        )
      );
      assert.equal(claimLogin.status, 200);
      const claimSession = await claimLogin.json();
      const claimedLinks = await tx.query.guardianships.findMany({
        where: eq(schema.guardianships.userId, autoClaimUser.id),
      });
      assert.equal(claimedLinks.length, 1);
      assert.equal(claimedLinks[0].studentId, autoClaimStudent.id);

      // Si después del login se crea otro alumno con su correo, GET /me NO debe mutar guardianships
      await tx.insert(schema.students).values({
        schoolId: schoolB.id,
        teamId: teamB1.id,
        firstName: "Posterior",
        lastName: "SinMutarEnMe",
        guardianEmail: autoClaimUser.email,
      });
      const meRes = await meHandler(
        new Request("http://localhost/api/mobile/v1/me", {
          headers: { authorization: `Bearer ${claimSession.accessToken}` },
        })
      );
      assert.equal(meRes.status, 200);
      const linksAfterMe = await tx.query.guardianships.findMany({
        where: eq(schema.guardianships.userId, autoClaimUser.id),
      });
      assert.equal(linksAfterMe.length, 1, "GET /me no debe mutar vínculos");
    }

    // 5. Sesiones móviles: almacenamiento solo de huellas, rotación, detección de reutilización, caducidad, multi-dispositivo y cambio de contraseña
    let tutorDevice1;
    let tutorDevice2;
    {
      const login1 = await loginHandler(
        jsonReq(
          "http://localhost/api/mobile/v1/auth/login",
          "POST",
          { email: tutor.email.toUpperCase(), password: secretPassword },
          { "x-forwarded-for": "10.40.0.1" }
        )
      );
      assert.equal(login1.status, 200);
      assertNoStore(login1);
      tutorDevice1 = await login1.json();
      assertSessionPayload(tutorDevice1);

      // Verificar que en BD solo existe el hash SHA-256 y nunca el token en claro
      const storedByRaw = await tx.query.mobileSessionTokens.findFirst({
        where: eq(
          schema.mobileSessionTokens.accessTokenHash,
          tutorDevice1.accessToken
        ),
      });
      assert.equal(storedByRaw, undefined);
      const storedByHash = await tx.query.mobileSessionTokens.findFirst({
        where: eq(
          schema.mobileSessionTokens.accessTokenHash,
          hashOpaqueToken(tutorDevice1.accessToken)
        ),
      });
      assert.ok(storedByHash);

      const login2 = await loginHandler(
        jsonReq(
          "http://localhost/api/mobile/v1/auth/login",
          "POST",
          { email: tutor.email, password: secretPassword },
          { "x-forwarded-for": "10.40.0.2" }
        )
      );
      tutorDevice2 = await login2.json();

      // Rotación normal en Device 1
      const oldAccess1 = tutorDevice1.accessToken;
      const oldRefresh1 = tutorDevice1.refreshToken;
      const refreshRes = await refreshHandler(
        jsonReq(
          "http://localhost/api/mobile/v1/auth/refresh",
          "POST",
          { refreshToken: oldRefresh1 },
          { "x-forwarded-for": "10.40.0.1" }
        )
      );
      assert.equal(refreshRes.status, 200);
      assertNoStore(refreshRes);
      const rotated1 = await refreshRes.json();
      assertSessionPayload(rotated1);
      assert.notEqual(rotated1.accessToken, oldAccess1);
      assert.notEqual(rotated1.refreshToken, oldRefresh1);

      // El accessToken viejo ya fue consumido -> 401
      const oldAccessMe = await meHandler(
        new Request("http://localhost/api/mobile/v1/me", {
          headers: { authorization: `Bearer ${oldAccess1}` },
        })
      );
      assert.equal(oldAccessMe.status, 401);

      // Reutilización del refreshToken viejo revoca TODA la familia de Device 1, dejando Device 2 intacto
      const replayRes = await refreshHandler(
        jsonReq(
          "http://localhost/api/mobile/v1/auth/refresh",
          "POST",
          { refreshToken: oldRefresh1 },
          { "x-forwarded-for": "10.40.0.1" }
        )
      );
      assert.equal(replayRes.status, 401);

      const afterReplayMe = await meHandler(
        new Request("http://localhost/api/mobile/v1/me", {
          headers: { authorization: `Bearer ${rotated1.accessToken}` },
        })
      );
      assert.equal(
        afterReplayMe.status,
        401,
        "El token activo de la familia comprometida debe quedar revocado"
      );

      const afterReplayRefresh = await refreshHandler(
        jsonReq(
          "http://localhost/api/mobile/v1/auth/refresh",
          "POST",
          { refreshToken: rotated1.refreshToken },
          { "x-forwarded-for": "10.40.0.1" }
        )
      );
      assert.equal(afterReplayRefresh.status, 401);

      // Device 2 sigue funcionando
      const dev2Me = await meHandler(
        new Request("http://localhost/mobile/v1/me", {
          headers: { authorization: `Bearer ${tutorDevice2.accessToken}` },
        })
      );
      assert.equal(dev2Me.status, 200);

      // Caducidad con reloj controlado: 16 min invalida acceso pero permite renovar; >30 días invalida renovación
      const t0 = new Date("2027-01-01T00:00:00Z");
      const timed = await issueMobileSession(tutor.id, tutor.sessionVersion, t0);
      assert.ok(timed);
      await assert.rejects(
        requireMobileActor(
          new Request("http://localhost/me", {
            headers: { authorization: `Bearer ${timed.accessToken}` },
          }),
          new Date(t0.getTime() + 16 * 60 * 1000)
        ),
        (err) => err.status === 401
      );
      const timedRotated = await rotateMobileSession(
        timed.refreshToken,
        new Date(t0.getTime() + 16 * 60 * 1000)
      );
      assert.ok(timedRotated);
      const expiredRotate = await rotateMobileSession(
        timedRotated.refreshToken,
        new Date(t0.getTime() + 31 * 24 * 60 * 60 * 1000)
      );
      assert.equal(expiredRotate, null);

      // Logout en un nuevo dispositivo no afecta Device 2 y es idempotente
      const dev3Login = await loginHandler(
        jsonReq("http://localhost/api/mobile/v1/auth/login", "POST", {
          email: tutor.email,
          password: secretPassword,
        })
      );
      const dev3 = await dev3Login.json();
      const logout1 = await logoutHandler(
        jsonReq("http://localhost/api/mobile/v1/auth/logout", "POST", {
          refreshToken: dev3.refreshToken,
        })
      );
      assert.equal(logout1.status, 204);
      assertNoStore(logout1);
      const logoutRepeat = await logoutHandler(
        jsonReq("http://localhost/api/mobile/v1/auth/logout", "POST", {
          refreshToken: dev3.refreshToken,
        })
      );
      assert.equal(logoutRepeat.status, 204);
      const logoutUnknown = await logoutHandler(
        jsonReq("http://localhost/api/mobile/v1/auth/logout", "POST", {
          refreshToken: "token-inexistente",
        })
      );
      assert.equal(logoutUnknown.status, 204);
      const dev3Me = await meHandler(
        new Request("http://localhost/api/mobile/v1/me", {
          headers: { authorization: `Bearer ${dev3.accessToken}` },
        })
      );
      assert.equal(dev3Me.status, 401);

      // Device 2 sigue válido
      assert.equal(
        (
          await meHandler(
            new Request("http://localhost/api/mobile/v1/me", {
              headers: { authorization: `Bearer ${tutorDevice2.accessToken}` },
            })
          )
        ).status,
        200
      );

      // Incrementar sessionVersion (como en restablecimiento de contraseña) invalida acceso y renovación
      const resetTargetLogin = await loginHandler(
        jsonReq("http://localhost/api/mobile/v1/auth/login", "POST", {
          email: unlinkedUser.email,
          password: secretPassword,
        })
      );
      const resetSession = await resetTargetLogin.json();
      await tx
        .update(schema.users)
        .set({ sessionVersion: sql`${schema.users.sessionVersion} + 1` })
        .where(eq(schema.users.id, unlinkedUser.id));

      assert.equal(
        (
          await meHandler(
            new Request("http://localhost/api/mobile/v1/me", {
              headers: { authorization: `Bearer ${resetSession.accessToken}` },
            })
          )
        ).status,
        401
      );
      assert.equal(
        (
          await refreshHandler(
            jsonReq("http://localhost/api/mobile/v1/auth/refresh", "POST", {
              refreshToken: resetSession.refreshToken,
            })
          )
        ).status,
        401
      );
    }

    // 6. Pruebas de GET /me por tipo de cuenta y roles
    {
      const tutorMeRes = await meHandler(
        new Request("http://localhost/api/mobile/v1/me", {
          headers: { authorization: `Bearer ${tutorDevice2.accessToken}` },
        })
      );
      assert.equal(tutorMeRes.status, 200);
      assertNoStore(tutorMeRes);
      const tutorMe = await tutorMeRes.json();
      assert.equal(tutorMe.userId, tutor.id);
      assert.equal(tutorMe.displayName, "Tutor Principal");
      assert.equal(tutorMe.schools.length, 2);
      for (const s of tutorMe.schools) {
        assert.deepEqual(s.portals, ["family"]);
        assert.equal(
          "institutionAccess" in s,
          false,
          "institutionAccess no debe exponerse a cuentas solo familiares"
        );
      }

      // Cuenta con doble acceso (admin + alsoCoach + padre)
      const dualSession = await (
        await loginHandler(
          jsonReq("http://localhost/api/mobile/v1/auth/login", "POST", {
            email: dualUser.email,
            password: secretPassword,
          })
        )
      ).json();
      const dualMe = await (
        await meHandler(
          new Request("http://localhost/api/mobile/v1/me", {
            headers: { authorization: `Bearer ${dualSession.accessToken}` },
          })
        )
      ).json();
      assert.deepEqual(dualMe.schools, [
        {
          id: schoolA.id,
          name: "Escuela A Test",
          kind: "academy",
          portals: ["family", "coach", "admin"],
          institutionAccess: "active",
        },
      ]);

      // Dueño con academia + liga
      const ownerSession = await (
        await loginHandler(
          jsonReq("http://localhost/api/mobile/v1/auth/login", "POST", {
            email: ownerUser.email,
            password: secretPassword,
          })
        )
      ).json();
      const ownerMe = await (
        await meHandler(
          new Request("http://localhost/api/mobile/v1/me", {
            headers: { authorization: `Bearer ${ownerSession.accessToken}` },
          })
        )
      ).json();
      assert.equal(ownerMe.schools.length, 2);
      assert.deepEqual(ownerMe.schools[0].portals, ["admin", "owner"]);
      assert.equal(ownerMe.schools[0].institutionAccess, "active");
      assert.equal(ownerMe.schools[1].kind, "league");

      // Membresía parent sin vínculos reales en guardianships -> schools vacío
      const bareSession = await (
        await loginHandler(
          jsonReq("http://localhost/api/mobile/v1/auth/login", "POST", {
            email: bareParentUser.email,
            password: secretPassword,
          })
        )
      ).json();
      const bareMe = await (
        await meHandler(
          new Request("http://localhost/api/mobile/v1/me", {
            headers: { authorization: `Bearer ${bareSession.accessToken}` },
          })
        )
      ).json();
      assert.deepEqual(bareMe.schools, []);
    }

    // 7. Pruebas de GET /family/agenda: filtros, hermanos, hijo sin convocatoria, aislamiento y cursor firmado
    const alienSession = await (
      await loginHandler(
        jsonReq("http://localhost/api/mobile/v1/auth/login", "POST", {
          email: alienTutor.email,
          password: secretPassword,
        })
      )
    ).json();

    {
      // Sin sesión -> 401
      assert.equal(
        (
          await agendaHandler(
            new Request(
              `http://localhost/api/mobile/v1/family/agenda?schoolId=${schoolA.id}&from=2027-01-01&until=2027-01-20`
            )
          )
        ).status,
        401
      );

      // Fechas inválidas o intervalo fuera de [1, 31] días -> 422
      for (const query of [
        `schoolId=${schoolA.id}&from=2027-02-30&until=2027-03-05`,
        `schoolId=${schoolA.id}&from=2027-01-10&until=2027-01-10`,
        `schoolId=${schoolA.id}&from=2027-01-10&until=2027-01-09`,
        `schoolId=${schoolA.id}&from=2027-01-01&until=2027-02-02`,
      ]) {
        const badRes = await agendaHandler(
          new Request(
            `http://localhost/api/mobile/v1/family/agenda?${query}`,
            { headers: { authorization: `Bearer ${tutorDevice2.accessToken}` } }
          )
        );
        assert.equal(badRes.status, 422, `Debió fallar con 422: ${query}`);
      }

      // Escuela no autorizada -> 403
      const forbiddenSchool = await agendaHandler(
        new Request(
          `http://localhost/api/mobile/v1/family/agenda?schoolId=${schoolB.id}&from=2027-01-01&until=2027-01-20`,
          { headers: { authorization: `Bearer ${alienSession.accessToken}` } }
        )
      );
      assert.equal(forbiddenSchool.status, 403);

      // Agenda de Escuela A para Tutor T
      const agendaARes = await agendaHandler(
        new Request(
          `http://localhost/api/mobile/v1/family/agenda?schoolId=${schoolA.id}&from=2027-01-01&until=2027-01-31`,
          { headers: { authorization: `Bearer ${tutorDevice2.accessToken}` } }
        )
      );
      assert.equal(agendaARes.status, 200);
      assertNoStore(agendaARes);
      const agendaA = await agendaARes.json();
      assert.equal(agendaA.nextCursor, null);
      // A1: training (08), matchMain (09), matchPartial (10), matchCanceled (11) y event (12). Excluye matchAlienA2
      assert.equal(agendaA.events.length, 5);
      assert.deepEqual(
        agendaA.events.map((e) => e.kind),
        ["training", "match", "match", "match", "event"]
      );

      const serialized = JSON.stringify(agendaA);
      assert.equal(
        serialized.includes("rsvpToken"),
        false,
        "No debe filtrar tokens mágicos"
      );
      assert.equal(
        serialized.includes(teammateDual.id),
        false,
        "No debe incluir compañeros ajenos"
      );
      assert.equal(
        serialized.includes(matchAlienA2.id),
        false,
        "No debe incluir equipos sin hijos vinculados"
      );
      // El cancelado se muestra como tal, sin convocatoria que responder
      const canceledEvent = agendaA.events.find((e) => e.id === matchCanceled.id);
      assert.equal(canceledEvent.status, "canceled");
      assert.ok(canceledEvent.children.every((c) => c.callupId === null));

      const mainEvent = agendaA.events.find((e) => e.id === matchMain.id);
      assert.ok(mainEvent);
      assert.equal(mainEvent.startsAtLocal, "2027-01-09T18:00:00");
      assert.equal(mainEvent.timeZone, "America/Mexico_City");
      assert.equal(mainEvent.title, "vs. Sol");
      assert.equal(mainEvent.location, "Cancha 2");
      assert.deepEqual(mainEvent.children, [
        {
          studentId: sibling1.id,
          displayName: "Alex",
          callupId: callupSib1.id,
          rsvp: "pending",
        },
        {
          studentId: sibling2.id,
          displayName: "Sam",
          callupId: callupSib2.id,
          rsvp: "pending",
        },
      ]);

      // Segundo partido: Alex convocado, Sam sin convocatoria (callupId y rsvp nulos juntos)
      const partialEvent = agendaA.events.find((e) => e.id === matchPartial.id);
      assert.ok(partialEvent);
      assert.equal(partialEvent.title, "Visita a Norte");
      assert.deepEqual(partialEvent.children, [
        {
          studentId: sibling1.id,
          displayName: "Alex",
          callupId: callupPartialSib1.id,
          rsvp: "pending",
        },
        {
          studentId: sibling2.id,
          displayName: "Sam",
          callupId: null,
          rsvp: null,
        },
      ]);

      // schoolId=all combina Escuela A y Escuela B autorizadas
      const agendaAll = await (
        await agendaHandler(
          new Request(
            "http://localhost/api/mobile/v1/family/agenda?schoolId=all&from=2027-01-01&until=2027-01-31",
            { headers: { authorization: `Bearer ${tutorDevice2.accessToken}` } }
          )
        )
      ).json();
      assert.equal(agendaAll.events.length, 6);
      const eventB = agendaAll.events.find((e) => e.id === matchB1.id);
      assert.ok(eventB);
      assert.equal(eventB.children[0].callupId, callupChildB.id);

      // Paginación por cursor (> 50 eventos) y rechazo de cursor de otro usuario o filtro distinto
      const extraSessions = Array.from({ length: 51 }, (_, idx) => ({
        schoolId: schoolB.id,
        teamId: teamB1.id,
        kind: "training",
        title: `Sesión lote ${idx + 1}`,
        startsAt: new Date(
          `2027-02-${String((idx % 20) + 1).padStart(2, "0")}T${String(
            8 + (idx % 10)
          ).padStart(2, "0")}:00:00`
        ),
      }));
      await tx.insert(schema.trainingSessions).values(extraSessions);

      const page1Res = await agendaHandler(
        new Request(
          `http://localhost/api/mobile/v1/family/agenda?schoolId=${schoolB.id}&from=2027-02-01&until=2027-02-28`,
          { headers: { authorization: `Bearer ${tutorDevice2.accessToken}` } }
        )
      );
      const page1 = await page1Res.json();
      assert.equal(page1.events.length, 50);
      assert.ok(page1.nextCursor);

      // Cursor usado con otro schoolId -> 422
      const mismatchedFilterCursor = await agendaHandler(
        new Request(
          `http://localhost/api/mobile/v1/family/agenda?schoolId=all&from=2027-02-01&until=2027-02-28&cursor=${encodeURIComponent(
            page1.nextCursor
          )}`,
          { headers: { authorization: `Bearer ${tutorDevice2.accessToken}` } }
        )
      );
      assert.equal(mismatchedFilterCursor.status, 422);

      const page2Res = await agendaHandler(
        new Request(
          `http://localhost/api/mobile/v1/family/agenda?schoolId=${schoolB.id}&from=2027-02-01&until=2027-02-28&cursor=${encodeURIComponent(
            page1.nextCursor
          )}`,
          { headers: { authorization: `Bearer ${tutorDevice2.accessToken}` } }
        )
      );
      const page2 = await page2Res.json();
      assert.equal(page2.events.length, 1);
      assert.equal(page2.nextCursor, null);
    }

    // 8. Pruebas de PUT /family/callups/{callupId}/response (Caso C completo)
    {
      // schoolId: "all" en escritura -> 422
      const allWrite = await callupResponseHandler(
        jsonReq(
          `http://localhost/api/mobile/v1/family/callups/${callupSib1.id}/response`,
          "PUT",
          { schoolId: "all", rsvp: "yes" },
          { authorization: `Bearer ${tutorDevice2.accessToken}` }
        ),
        { params: Promise.resolve({ callupId: callupSib1.id }) }
      );
      assert.equal(allWrite.status, 422);

      // Escuela incorrecta -> 404 sin tocar filas
      const wrongSchool = await callupResponseHandler(
        jsonReq(
          `http://localhost/api/mobile/v1/family/callups/${callupSib1.id}/response`,
          "PUT",
          { schoolId: schoolB.id, rsvp: "yes" },
          { authorization: `Bearer ${tutorDevice2.accessToken}` }
        ),
        { params: Promise.resolve({ callupId: callupSib1.id }) }
      );
      assert.equal(wrongSchool.status, 404);

      // Tutor ajeno -> 404 sin tocar filas
      const alienAttempt = await callupResponseHandler(
        jsonReq(
          `http://localhost/api/mobile/v1/family/callups/${callupSib1.id}/response`,
          "PUT",
          { schoolId: schoolA.id, rsvp: "yes" },
          { authorization: `Bearer ${alienSession.accessToken}` }
        ),
        { params: Promise.resolve({ callupId: callupSib1.id }) }
      );
      assert.equal(alienAttempt.status, 404);

      // Partido cancelado -> 404 sin tocar filas
      const canceledAttempt = await callupResponseHandler(
        jsonReq(
          `http://localhost/api/mobile/v1/family/callups/${callupCanceledSib1.id}/response`,
          "PUT",
          { schoolId: schoolA.id, rsvp: "yes" },
          { authorization: `Bearer ${tutorDevice2.accessToken}` }
        ),
        { params: Promise.resolve({ callupId: callupCanceledSib1.id }) }
      );
      assert.equal(canceledAttempt.status, 404);

      // Compañero del mismo equipo pero de otro tutor -> 404
      const teammateAttempt = await callupResponseHandler(
        jsonReq(
          `http://localhost/api/mobile/v1/family/callups/${callupTeammate.id}/response`,
          "PUT",
          { schoolId: schoolA.id, rsvp: "yes" },
          { authorization: `Bearer ${tutorDevice2.accessToken}` }
        ),
        { params: Promise.resolve({ callupId: callupTeammate.id }) }
      );
      assert.equal(teammateAttempt.status, 404);

      // Verificar que callupSib1 sigue pending tras todos los rechazos
      const untouched = await tx.query.callups.findFirst({
        where: eq(schema.callups.id, callupSib1.id),
      });
      assert.equal(untouched.rsvp, "pending");
      assert.equal(untouched.respondedAt, null);

      // Responder Sí por Hermano 1 (Alex)
      globalThis.revalidatedPaths = [];
      const yesRes = await callupResponseHandler(
        jsonReq(
          `http://localhost/api/mobile/v1/family/callups/${callupSib1.id}/response`,
          "PUT",
          { schoolId: schoolA.id, rsvp: "yes" },
          { authorization: `Bearer ${tutorDevice2.accessToken}` }
        ),
        { params: Promise.resolve({ callupId: callupSib1.id }) }
      );
      assert.equal(yesRes.status, 200);
      assertNoStore(yesRes);
      const yesBody = await yesRes.json();
      assert.equal(yesBody.callupId, callupSib1.id);
      assert.equal(yesBody.rsvp, "yes");
      assert.ok(yesBody.respondedAt.endsWith("Z"));
      assert.deepEqual(globalThis.revalidatedPaths, [
        "/padres",
        "/padres/agenda",
      ]);

      // Repetir Sí por Hermano 1 conserva exactamente respondedAt y no reemite efectos
      globalThis.revalidatedPaths = [];
      await new Promise((r) => setTimeout(r, 15));
      const repeatRes = await callupResponseHandler(
        jsonReq(
          `http://localhost/api/mobile/v1/family/callups/${callupSib1.id}/response`,
          "PUT",
          { schoolId: schoolA.id, rsvp: "yes" },
          { authorization: `Bearer ${tutorDevice2.accessToken}` }
        ),
        { params: Promise.resolve({ callupId: callupSib1.id }) }
      );
      assert.equal(repeatRes.status, 200);
      const repeatBody = await repeatRes.json();
      assert.equal(
        repeatBody.respondedAt,
        yesBody.respondedAt,
        "Repetir la misma respuesta no debe cambiar respondedAt"
      );
      assert.deepEqual(globalThis.revalidatedPaths, []);

      // Hermano 2 (Sam) permanece pending
      const samRow = await tx.query.callups.findFirst({
        where: eq(schema.callups.id, callupSib2.id),
      });
      assert.equal(samRow.rsvp, "pending");
      assert.equal(samRow.respondedAt, null);

      // Cambiar desde el servicio web compartido a "no" y verificar lectura en API móvil
      const webApplied = await respondToCallup(tutor.id, callupSib1.id, "no");
      assert.equal(webApplied, true);

      const refreshedAgenda = await (
        await agendaHandler(
          new Request(
            `http://localhost/api/mobile/v1/family/agenda?schoolId=${schoolA.id}&from=2027-01-01&until=2027-01-31`,
            { headers: { authorization: `Bearer ${tutorDevice2.accessToken}` } }
          )
        )
      ).json();
      const refreshedMatch = refreshedAgenda.events.find(
        (e) => e.id === matchMain.id
      );
      assert.deepEqual(refreshedMatch.children, [
        {
          studentId: sibling1.id,
          displayName: "Alex",
          callupId: callupSib1.id,
          rsvp: "no",
        },
        {
          studentId: sibling2.id,
          displayName: "Sam",
          callupId: callupSib2.id,
          rsvp: "pending",
        },
      ]);
    }

    // 9. M3: portal familiar, avisos, invitaciones, registro y recuperación
    {
      const api = "http://localhost/api/mobile/v1";
      const bearer = (session) => ({ authorization: `Bearer ${session.accessToken}` });
      const get = (handler, path, session, params) =>
        handler(new Request(`${api}${path}`, { headers: session ? bearer(session) : {} }), {
          params: Promise.resolve(params ?? {}),
        });
      const load = (path) => import(`@/app/api/mobile/v1/${path}/route`);
      const { GET: home } = await load("family/home");
      const { GET: chargesGet } = await load("family/charges");
      const { GET: standings } = await load("family/standings");
      const { GET: childGet } = await load("family/children/[studentId]");
      const { GET: noticesGet } = await load("notifications");
      const { POST: noticesRead } = await load("notifications/read");
      const { GET: imageGet } = await load("images/[filename]");
      const { POST: preview } = await load("family/invitations/preview");
      const { POST: accept } = await load("family/invitations/accept");
      const { POST: register } = await load("auth/register");
      const { POST: forgot } = await load("auth/password/forgot");

      const [charge, coveredCharge, chargeB, alienCharge] = await tx.insert(schema.charges).values([
        { schoolId: schoolA.id, studentId: sibling1.id, kind: "monthly", description: "Cuota A", amountCents: 65000, dueDate: "2020-01-10", status: "pending" },
        { schoolId: schoolA.id, studentId: sibling2.id, kind: "monthly", description: "Beca total", amountCents: 0, status: "pending" },
        { schoolId: schoolB.id, studentId: childB.id, kind: "monthly", description: "Cuota B", amountCents: 40000, status: "pending" },
        { schoolId: schoolA.id, studentId: alienStudent.id, kind: "monthly", description: "Cuota ajena", amountCents: 99900, status: "pending" },
      ]).returning();
      await tx.insert(schema.notifications).values([
        { schoolId: schoolA.id, userId: tutor.id, type: "general", title: "Aviso A", body: "a" },
        { schoolId: schoolB.id, userId: tutor.id, type: "general", title: "Aviso B", body: "b" },
        { schoolId: schoolA.id, userId: alienTutor.id, type: "general", title: "Aviso ajeno", body: "x" },
      ]);

      // Sin sesión, sin escuela y escuela sin vínculo
      for (const [handler, path] of [
        [home, "/family/home"], [chargesGet, "/family/charges"],
        [standings, "/family/standings"], [noticesGet, "/notifications"],
      ]) {
        assert.equal((await get(handler, `${path}?schoolId=all`)).status, 401);
        assert.equal((await get(handler, path, tutorDevice2)).status, 422);
        assert.equal((await get(handler, `${path}?schoolId=${leagueL.id}`, tutorDevice2)).status, 403);
        const ok = await get(handler, `${path}?schoolId=${schoolA.id}`, tutorDevice2);
        assert.equal(ok.status, 200);
        assertNoStore(ok);
        const text = await ok.text();
        for (const secret of [alienStudent.id, alienCharge.id, "Aviso ajeno", "Aviso B", chargeB.id, "rsvpToken", "stripe"]) {
          assert.equal(text.includes(secret), false, `${path} filtró ${secret}`);
        }
      }

      const homeA = await (await get(home, `/family/home?schoolId=${schoolA.id}`, tutorDevice2)).json();
      assert.deepEqual(homeA.children.map((c) => c.firstName).sort(), ["Alex", "Sam"]);
      assert.equal(homeA.nextCharge.id, charge.id);
      assert.equal(homeA.nextCharge.overdue, true);
      assert.equal(homeA.unreadNotifications, 1);

      const chargesAll = await (await get(chargesGet, "/family/charges?schoolId=all", tutorDevice2)).json();
      assert.deepEqual(chargesAll.pending.map((c) => c.id), [charge.id, chargeB.id]);
      assert.deepEqual(chargesAll.history.map((c) => c.id), [coveredCharge.id]);
      assert.deepEqual(chargesAll.totals, [{ currency: "MXN", amountCents: 105000 }]);

      // Ficha: propia sí, ajena 404, sin CURP ni domicilio
      await tx.update(schema.students).set({ curp: "CURPSECRETA", address: "Calle Secreta" }).where(eq(schema.students.id, sibling1.id));
      const ownChild = await get(childGet, `/family/children/${sibling1.id}`, tutorDevice2, { studentId: sibling1.id });
      assert.equal(ownChild.status, 200);
      assert.doesNotMatch(await ownChild.text(), /SECRETA|Secreta/);
      assert.equal((await get(childGet, "/family/children/x", tutorDevice2, { studentId: alienStudent.id })).status, 404);

      // Foto ajena: 404 aunque exista
      const photo = `alumno_${uid()}.png`;
      await tx.update(schema.students).set({ photoUrl: `/api/images/${photo}` }).where(eq(schema.students.id, alienStudent.id));
      assert.equal((await get(imageGet, "/images/x", tutorDevice2, { filename: photo })).status, 404);

      // Marcar leídos en A conserva B y los avisos de otra cuenta
      assert.equal((await noticesRead(jsonReq(`${api}/notifications/read`, "POST", { schoolId: schoolA.id }, bearer(tutorDevice2)))).status, 204);
      const noticesAll = await (await get(noticesGet, "/notifications?schoolId=all", tutorDevice2)).json();
      assert.equal(noticesAll.unreadCount, 1);
      assert.deepEqual(noticesAll.items.filter((n) => !n.read).map((n) => n.title), ["Aviso B"]);
      const alienUnread = await tx.query.notifications.findFirst({ where: eq(schema.notifications.title, "Aviso ajeno") });
      assert.equal(alienUnread.readAt, null);

      // Registro: sesión inmediata, sin vincular menores por correo, y correo repetido
      const newEmail = `alta.${uid()}@escuelitas.test`;
      const post = (handler, path, body, session) =>
        handler(jsonReq(`${api}${path}`, "POST", body, session ? bearer(session) : {}));
      await tx.update(schema.students).set({ guardianEmail: newEmail }).where(eq(schema.students.id, teammateDual.id));
      const signup = { name: "Alta Móvil", email: newEmail.toUpperCase(), password: secretPassword };
      assert.equal((await post(register, "/auth/register", { ...signup, password: "corta" })).status, 422);
      const registered = await post(register, "/auth/register", signup);
      assert.equal(registered.status, 201);
      const newSession = await registered.json();
      assertSessionPayload(newSession);
      const newMe = await (await meHandler(new Request(`${api}/me`, { headers: bearer(newSession) }))).json();
      assert.deepEqual(newMe.schools, [], "Un correo sin verificar no vincula menores");
      const repeated = await post(register, "/auth/register", signup);
      assert.equal(repeated.status, 409);
      assertErrorPayload(await repeated.json());

      // Invitaciones: vigente, reintento, segunda cuenta, vencida y revocada
      const day = 24 * 60 * 60 * 1000;
      const [valid, expired, revoked] = await tx.insert(schema.guardianInvitations).values([
        { schoolId: schoolA.id, studentId: sibling2.id },
        { schoolId: schoolA.id, studentId: teammateDual.id, createdAt: new Date(Date.now() - 8 * day) },
        { schoolId: schoolA.id, studentId: teammateDual.id, status: "revoked" },
      ]).returning();
      const seen = await post(preview, "/family/invitations/preview", { token: valid.token });
      assert.equal(seen.status, 200);
      assert.deepEqual(await seen.json(), { childName: "Sam Test", schoolName: "Escuela A Test", categoryName: null, teamName: "Sub-10 A1" });
      assert.equal((await post(accept, "/family/invitations/accept", { token: valid.token })).status, 401);
      for (let i = 0; i < 2; i++) {
        const accepted = await post(accept, "/family/invitations/accept", { token: valid.token }, newSession);
        assert.equal(accepted.status, 200, "Reintentar con la misma cuenta es idempotente");
        assert.deepEqual(await accepted.json(), { studentId: sibling2.id, schoolId: schoolA.id });
      }
      const newLinks = await tx.query.guardianships.findMany({ where: eq(schema.guardianships.userId, newMe.userId) });
      assert.deepEqual(newLinks.map((l) => l.studentId), [sibling2.id]);
      const otherSession = await (await post(loginHandler, "/auth/login", { email: alienTutor.email, password: secretPassword })).json();
      for (const token of [valid.token, expired.token, revoked.token, "inexistente"]) {
        assert.equal((await post(accept, "/family/invitations/accept", { token }, otherSession)).status, 404);
        assert.equal((await post(preview, "/family/invitations/preview", { token })).status, 404);
      }

      // Recuperación: misma respuesta exista o no la cuenta; restablecer cierra la sesión móvil
      const savedEnv = { ...process.env };
      const savedFetch = globalThis.fetch;
      const emails = [];
      globalThis.afterTasks = [];
      try {
        delete process.env.RESEND_API_KEY;
        assert.equal((await post(forgot, "/auth/password/forgot", { email: newEmail })).status, 503);
        Object.assign(process.env, { RESEND_API_KEY: "prueba", EMAIL_FROM: "qa@escuelitas.test", APP_URL: "https://app.example" });
        globalThis.fetch = async (_url, options) => {
          emails.push(options.body);
          return Response.json({ id: "correo" });
        };
        for (const email of [newEmail, `nadie.${uid()}@escuelitas.test`]) {
          assert.equal((await post(forgot, "/auth/password/forgot", { email })).status, 204);
        }
        for (const task of globalThis.afterTasks) await task();
      } finally {
        globalThis.fetch = savedFetch;
        for (const key of ["RESEND_API_KEY", "EMAIL_FROM", "APP_URL"]) {
          if (savedEnv[key] === undefined) delete process.env[key];
          else process.env[key] = savedEnv[key];
        }
        delete globalThis.afterTasks;
      }
      assert.equal(emails.length, 1, "Solo se escribe a la cuenta existente");
      const resetToken = emails[0].match(/token=([A-Za-z0-9_-]{43})/)[1];
      const { resetPassword } = await import("@/lib/password-reset");
      assert.equal(await resetPassword(resetToken, "OtraClaveSegura2027"), newEmail);
      assert.equal((await meHandler(new Request(`${api}/me`, { headers: bearer(newSession) }))).status, 401);
      assert.equal((await post(refreshHandler, "/auth/refresh", { refreshToken: newSession.refreshToken })).status, 401);
    }

    // M4. Handlers móviles y acción web comparten la misma lista y versión.
    {
      const api = "http://localhost/api/mobile/v1";
      const invoke = async (route, method, path, userSession, params = {}, body) => {
        const headers = userSession ? { authorization: `Bearer ${userSession.accessToken}` } : {};
        const request = body === undefined
          ? new Request(api + path, { method, headers })
          : jsonReq(api + path, method, body, headers);
        const handler = (await import(`@/app/api/mobile/v1/${route}/route`))[method];
        const response = await handler(request, { params: Promise.resolve(params) });
        assertNoStore(response);
        return [response.status, response.status === 204 ? null : await response.json()];
      };
      const getSession = async (user) => {
        const current = await tx.query.users.findFirst({ where: eq(schema.users.id, user.id) });
        return issueMobileSession(user.id, current.sessionVersion);
      };
      const [dualSession, familySession, alienSession, newSession] = await Promise.all(
        [dualUser, tutor, alienTutor, unlinkedUser].map(getSession),
      );
      const schoolId = schoolA.id;
      const scope = { schoolId };
      const school = `/schools/${schoolId}`;
      const route = (suffix) => `schools/[schoolId]/${suffix}`;
      const teams = "/coach/teams";
      const team = (teamId, userSession = dualSession) =>
        invoke(route("coach/teams/[teamId]"), "GET", `${school}${teams}/${teamId}`, userSession, { schoolId, teamId });

      const assign = (user, team) => tx.insert(schema.coachTeams)
        .values({ schoolId, userId: user.id, teamId: team.id }).onConflictDoNothing();
      await assign(dualUser, teamA1);
      await tx.update(schema.students).set({ teamId: null }).where(eq(schema.students.id, autoClaimStudent.id));

      const [teamStatus, teamDetail] = await team(teamA1.id);
      assert.equal(teamStatus, 200);
      assert.equal(teamDetail.players.length, 4);
      for (const player of teamDetail.players) {
        assert.deepEqual(Object.keys(player).sort(), ["displayName", "hasGuardians", "paymentStatus", "studentId"]);
      }
      assert.equal((await team(teamA2.id))[0], 404, "alsoCoach no concede todos los equipos");
      assert.equal((await team(teamA1.id, familySession))[0], 403);

      const inviteRoute = (action) => `staff/invitations/${action}`;
      const invite = (action, token, session) =>
        invoke(inviteRoute(action), "POST", `/${inviteRoute(action)}`, session, {}, { token });
      const [pending, expired, revoked] = await tx.insert(schema.staffInvitations).values([
        { schoolId, teamId: teamA1.id, email: unlinkedUser.email, role: "coach" },
        { schoolId, teamId: teamA1.id, email: unlinkedUser.email, role: "coach", createdAt: new Date(Date.now() - 8 * 86400000) },
        { schoolId, teamId: teamA1.id, email: unlinkedUser.email, role: "coach", status: "revoked" },
      ]).returning();
      assert.equal((await invite("preview", pending.token, alienSession))[0], 404);
      assert.equal((await invite("accept", pending.token, alienSession))[0], 404);
      assert.equal((await invite("preview", pending.token, newSession))[1].role, "coach");
      assert.deepEqual(await invite("accept", pending.token, newSession), [200, { schoolId, role: "coach" }]);
      assert.equal((await invite("accept", pending.token, newSession))[0], 200);
      assert.equal((await invite("accept", expired.token, newSession))[0], 404);
      assert.equal((await invite("accept", revoked.token, newSession))[0], 404);
      assert.equal((await team(teamA1.id, newSession))[0], 200);

      const [, sessions] = await invoke(route("sessions"), "GET",
        `${school}/sessions?teamId=${teamA1.id}&from=2027-01-08&until=2027-01-13`, dualSession, scope);
      const event = sessions.events.find((e) => e.title === "Entrenamiento táctico");
      assert.equal(event.startsAtLocal, "2027-01-08T17:00:00");
      const list = (method, payload) => invoke(route("sessions/[sessionId]/attendance"), method,
        `${school}/sessions/${event.id}/attendance`, newSession, { schoolId, sessionId: event.id }, payload);
      const [, before] = await list("GET");
      const marks = new Map([
        [sibling1.id, "present"], [sibling2.id, "absent"], [teammateDual.id, "late"], [unverifiedStudent.id, "excused"],
      ]);
      const payload = { version: before.version, players: before.players.map((p) => ({
        studentId: p.studentId, status: marks.get(p.studentId), note: null,
      })) };
      assert.equal((await list("PUT", { ...payload, players: payload.players.slice(1) }))[0], 422);
      assert.equal((await list("PUT", payload))[0], 204);
      assert.equal((await list("PUT", payload))[0], 204, "Reintento después de enviar");
      const [, after] = await list("GET");
      assert.notEqual(after.version, before.version);
      assert.deepEqual(new Set(after.players.map((p) => p.status)), new Set(marks.values()));
      const recordedAbsences = await tx.query.notifications.findMany({ where: (n, ops) => ops.and(
        ops.eq(n.schoolId, schoolId), ops.eq(n.userId, tutor.id), ops.eq(n.title, "Falta registrada"),
      ) });
      assert.equal(recordedAbsences.length, 1);

      globalThis.mobileWebSession = { user: { id: ownerUser.id, name: ownerUser.name } };
      try {
        const { saveAttendance } = await import("@/app/admin/asistencias/actions");
        const form = new FormData();
        form.set("sessionId", event.id);
        form.set("version", after.version);
        form.set("studentIds", after.players.map((p) => p.studentId).join(","));
        for (const p of after.players) form.set(`status_${p.studentId}`, p.studentId === sibling1.id ? "late" : p.status);
        assert.deepEqual(await saveAttendance(undefined, form), { ok: true });
        form.set(`status_${sibling1.id}`, "excused");
        assert.equal((await saveAttendance(undefined, form)).conflict, true);
      } finally {
        delete globalThis.mobileWebSession;
      }
      assert.equal((await list("PUT", payload))[0], 409);
      const [, familyAgenda] = await invoke("family/agenda", "GET",
        `/family/agenda?schoolId=${schoolId}&from=2027-01-08&until=2027-01-13`, familySession);
      const children = familyAgenda.events.find((item) => item.id === event.id).children;
      assert.equal(children.length, 2);
      assert.equal(children.find((c) => c.studentId === sibling1.id).attendanceStatus, "late");
      assert.equal(children.find((c) => c.studentId === sibling2.id).attendanceStatus, "absent");
      assert.ok(children.every((c) => !("note" in c)));

      const notice = (studentId, title) => invoke(route("teams/[teamId]/notices"), "POST",
        `${school}/teams/${teamA1.id}/notices`, dualSession,
        { schoolId, teamId: teamA1.id }, { studentId, title, body: "Aviso sintético M4" });
      assert.equal((await notice(alienStudent.id, "Aviso inválido M4"))[0], 404);
      assert.equal((await notice(sibling1.id, "Aviso individual M4"))[0], 204);
      const recipients = async (title) => new Set((await tx.query.notifications.findMany({
        where: eq(schema.notifications.title, title),
      })).map((n) => n.userId));
      assert.deepEqual(await recipients("Aviso individual M4"), new Set([tutor.id]));
      assert.equal((await notice(null, "Aviso grupal M4"))[0], 204);
      const linkedGuardians = await tx.query.guardianships.findMany({
        where: (g, { inArray }) => inArray(g.studentId, [...marks.keys()]),
        columns: { userId: true },
      });
      const groupRecipients = await recipients("Aviso grupal M4");
      assert.deepEqual(groupRecipients, new Set(linkedGuardians.map((g) => g.userId)));
      assert.ok(groupRecipients.has(tutor.id) && groupRecipients.has(dualUser.id) && !groupRecipients.has(alienTutor.id));

      const dateField = { startsAtLocal: "2027-01-10T18:00:00", location: "Cancha QA" };
      const [createStatus, savedMatch] = await invoke(route("matches"), "POST",
        `${school}/matches?teamId=${teamA1.id}`, dualSession, scope,
        { ...dateField, opponentName: "Sol QA", isHome: true, mapUrl: null, requiredUniform: null });
      assert.equal(createStatus, 200);
      const matchId = savedMatch.id;
      const matchAction = (resource, method, body) => invoke(route(`matches/[matchId]/${resource}`), method,
        `${school}/matches/${matchId}/${resource}`, dualSession, { schoolId, matchId }, body);
      assert.equal((await matchAction("callups", "PUT", { studentIds: [alienStudent.id] }))[0], 422);
      assert.equal((await matchAction("callups", "PUT", { studentIds: [sibling1.id] }))[0], 204);
      assert.equal((await matchAction("callups", "GET"))[1].players.find((p) => p.studentId === sibling1.id).rsvp, "pending");
      assert.equal((await matchAction("result", "PUT", { ourScore: 2, opponentScore: 1, players: [] }))[0], 204);
      assert.equal((await matchAction("result", "GET"))[1].ourScore, 2);
      assert.equal((await tx.query.matches.findFirst({ where: eq(schema.matches.id, matchId) })).status, "played");

      await tx.delete(schema.coachTeams).where(eq(schema.coachTeams.userId, dualUser.id));
      assert.equal((await team(teamA1.id))[0], 404);
      await tx.update(schema.memberships).set({ alsoCoach: false }).where(eq(schema.memberships.userId, dualUser.id));
      assert.equal((await team(teamA1.id))[0], 403);
      const [, profile] = await invoke("me", "GET", "/me", dualSession);
      assert.deepEqual(profile.schools.find((s) => s.id === schoolId).portals, ["family", "admin"]);
    }

    // M6 y M7. Las rutas, las operaciones web y el webhook usan la misma base.
    {
      const api = "http://localhost/api/mobile/v1";
      const schoolId = schoolA.id;
      const { APP_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET } = process.env;
      const token = async (user) => {
        const current = await tx.query.users.findFirst({ where: eq(schema.users.id, user.id) });
        return (await issueMobileSession(user.id, current.sessionVersion)).accessToken;
      };
      const [owner, admin, guardian, other, outsider, coach] = await Promise.all(
        [ownerUser, dualUser, tutor, bareParentUser, alienTutor, unlinkedUser].map(token),
      );
      await tx.insert(schema.guardianships).values({ userId: bareParentUser.id, studentId: sibling1.id }).onConflictDoNothing();
      const invoke = async (route, method, path, accessToken, params = {}, body) => {
        const headers = { authorization: `Bearer ${accessToken}` };
        const request = body === undefined ? new Request(api + path, { method, headers })
          : jsonReq(api + path, method, body, headers);
        const handler = (await import(`@/app/api/mobile/v1/${route}/route`))[method];
        const response = await handler(request, { params: Promise.resolve(params) });
        assertNoStore(response);
        const json = await response.json();
        assert.ok(response.status < 500, `${method} ${path} devolvió ${response.status} (${json.code})`);
        return [response.status, json];
      };

      const [charge] = await tx.insert(schema.charges).values({
        schoolId, studentId: sibling1.id, description: "Pago sintético de torneo M6", kind: "event", amountCents: 12345,
      }).returning();
      const stripeAccount = `acct_qa_${uid()}`;
      await tx.update(schema.schools).set({
        stripeAccountId: stripeAccount, stripeChargesEnabled: true,
      }).where(eq(schema.schools.id, schoolId));
      const checkout = (session, body = { schoolId }) => invoke(
        "family/charges/[chargeId]/checkout", "POST", `/family/charges/${charge.id}/checkout`,
        session, { chargeId: charge.id }, body,
      );
      const chargeStatus = (session, id = schoolId) => invoke(
        "family/charges/[chargeId]/status", "GET", `/family/charges/${charge.id}/status?schoolId=${id}`,
        session, { chargeId: charge.id },
      );
      const setup = (method, session, body = method === "GET" ? undefined : { schoolId, ...method === "POST" && { consent: true } }) =>
        invoke("family/children/[studentId]/autopay", method,
          `/family/children/${sibling1.id}/autopay${method === "GET" ? `?schoolId=${schoolId}` : ""}`,
          session, { studentId: sibling1.id }, body);
      assert.equal((await checkout(outsider))[0], 404);
      assert.equal((await chargeStatus(guardian, schoolB.id))[0], 404);
      assert.equal((await checkout(guardian, { schoolId, amount: 1, returnUrl: "https://example.com" }))[0], 422);
      assert.equal((await setup("POST", guardian, { schoolId, consent: false }))[0], 422);

      try {
        process.env.APP_URL = "https://checkout.escuelitas.test";
        process.env.STRIPE_SECRET_KEY = "synthetic-test-key";
        process.env.STRIPE_WEBHOOK_SECRET = "synthetic-test-webhook";
        const { getStripe } = await import("@/lib/stripe");
        const stripe = getStripe();
        const { POST: webhook } = await import("@/app/api/webhooks/stripe/route");
        const sessions = new Map();
        const intents = new Map();
        let payCount = 0;
        let customerCount = 0;
        let lastSetup;
        function checkAccount(account) {
          assert.equal(account?.stripeAccount, stripeAccount);
        }
        stripe.checkout.sessions.create = async (params, account) => {
          checkAccount(account);
          assert.equal(params.success_url, "https://checkout.escuelitas.test/mobile/pagos/retorno");
          assert.equal(params.cancel_url, params.success_url);
          const id = `cs_qa_${sessions.size + 1}`;
          const session = {
            id, mode: params.mode, status: "open", url: `https://checkout.stripe.com/c/pay/${id}`,
            metadata: params.metadata, customer: params.customer,
          };
          if (params.mode === "payment") {
            payCount++;
            assert.equal(params.line_items[0].price_data.unit_amount, 12345);
            assert.equal(params.line_items[0].price_data.currency, "mxn");
            session.payment_status = "unpaid";
          } else {
            session.setup_intent = `seti_qa_${id}`;
            intents.set(session.setup_intent, {
              status: "succeeded", customer: params.customer, metadata: params.setup_intent_data.metadata,
              payment_method: `pm_qa_${id}`,
            });
            lastSetup = session;
          }
          sessions.set(id, session);
          return session;
        };
        stripe.checkout.sessions.retrieve = async (id, _params, account) => {
          checkAccount(account);
          assert.ok(sessions.has(id));
          return sessions.get(id);
        };
        stripe.customers.create = async (_params, account) => {
          checkAccount(account);
          return { id: `cus_qa_${++customerCount}` };
        };
        stripe.setupIntents.retrieve = async (id, _params, account) => {
          checkAccount(account);
          assert.ok(intents.has(id));
          return intents.get(id);
        };
        const deliver = async (type, object, valid = true) => {
          const payload = JSON.stringify({ id: "evt_qa", type, account: stripeAccount, data: { object } });
          const signature = stripe.webhooks.generateTestHeaderString({
            payload, secret: valid ? process.env.STRIPE_WEBHOOK_SECRET : "invalid-signature-key",
          });
          return (await webhook(new Request("http://localhost/api/webhooks/stripe", {
            method: "POST", body: payload, headers: { "stripe-signature": signature },
          }))).status;
        };
        const opened = await checkout(guardian);
        assert.equal(opened[0], 200);
        assert.deepEqual(await checkout(other), opened);
        assert.equal(payCount, 1);
        const first = [...sessions.values()][0];
        first.status = "expired";
        assert.equal(await deliver("checkout.session.expired", first), 200);
        const reopened = await checkout(guardian);
        assert.equal(reopened[0], 200);
        assert.equal(payCount, 2);
        assert.notEqual(reopened[1].url, opened[1].url);
        const paid = [...sessions.values()].at(-1);
        Object.assign(paid, { status: "complete", payment_status: "unpaid", amount_total: 12345,
          currency: "mxn", payment_intent: `pi_qa_${uid()}` });
        assert.deepEqual((await chargeStatus(guardian))[1], { id: charge.id, status: "pending", awaitingConfirmation: true });
        paid.payment_status = "paid";
        assert.equal(await deliver("checkout.session.completed", paid, false), 400);
        assert.equal(await deliver("checkout.session.completed", { ...paid, amount_total: 1 }), 200);
        assert.equal((await tx.query.charges.findFirst({ where: eq(schema.charges.id, charge.id) })).status, "pending");
        assert.equal(await deliver("checkout.session.completed", paid), 200);
        assert.equal(await deliver("checkout.session.async_payment_succeeded", paid), 200);
        assert.equal((await chargeStatus(guardian))[1].status, "paid");
        assert.equal((await checkout(guardian))[0], 409);
        const receipts = await tx.query.notifications.findMany({ where: (n, ops) => ops.and(
          ops.eq(n.title, "Pago recibido"), ops.eq(n.userId, tutor.id), ops.ilike(n.body, "%torneo M6%"),
        ) });
        assert.equal(receipts.length, 1);

        const firstSetup = await setup("POST", guardian);
        assert.equal(firstSetup[0], 200);
        assert.deepEqual(await setup("POST", guardian), firstSetup);
        const initial = lastSetup;
        assert.equal((await setup("POST", other))[0], 409);
        assert.equal((await setup("DELETE", other))[0], 409);
        assert.equal((await setup("GET", other))[1].canManage, false);
        initial.status = "complete";
        assert.equal(await deliver("checkout.session.completed", { ...initial,
          metadata: { ...initial.metadata, userId: bareParentUser.id } }), 200);
        assert.equal((await tx.query.autopay.findFirst({ where: eq(schema.autopay.studentId, sibling1.id) })).status, "pending");
        assert.equal(await deliver("checkout.session.completed", initial), 200);
        assert.equal((await setup("GET", guardian))[1].status, "active");
        assert.equal((await setup("DELETE", guardian))[1].status, "off");
        assert.equal(await deliver("checkout.session.completed", initial), 200);
        assert.equal((await setup("GET", guardian))[1].status, "off");
        assert.equal((await setup("POST", other))[0], 200);
        assert.notEqual(lastSetup.customer, initial.customer);
        lastSetup.status = "complete";
        assert.equal((await setup("GET", other))[1].status, "active");
        assert.equal((await setup("GET", guardian))[1].canManage, false);
      } finally {
        for (const [key, value] of Object.entries({ APP_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET })) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }

      const base = `/schools/${schoolId}/admin`;
      const view = (section, session = owner, query = "", school = schoolId) => invoke(
        "schools/[schoolId]/admin/sections/[section]", "GET",
        `/schools/${school}/admin/sections/${section}${query}`, session, { schoolId: school, section },
      );
      const action = (action, values, session = owner) => invoke(
        "schools/[schoolId]/admin/actions/[action]", "POST", `${base}/actions/${action}`,
        session, { schoolId, action }, { values },
      );
      const exportCsv = (session, query = "") => invoke(
        "schools/[schoolId]/admin/finance/export", "GET", `${base}/finance/export${query}`, session, { schoolId },
      );

      assert.equal((await view("inicio", guardian))[0], 403);
      assert.equal((await view("inicio", coach))[0], 403);
      assert.equal((await view("inicio", owner, "", leagueL.id))[0], 403);
      assert.equal((await view("alumno", owner, `?id=${childB.id}`))[0], 404);
      const [, home] = await view("inicio", admin);
      assert.ok(home.rows.some((row) => row.destination === "pagos"));
      assert.ok(!home.rows.some((row) => row.destination === "finanzas"));
      assert.equal((await view("finanzas", admin))[0], 403);
      assert.equal((await exportCsv(admin))[0], 403);
      assert.equal((await action("createPlan", { name: "Plan ajeno", kind: "monthly", amount: "800" }, admin))[0], 403);

      assert.equal((await action("createCategory", { name: "Categoría M7", birthYear: "2016" }, admin))[0], 200);
      const category = (await view("equipos"))[1].rows.find((r) => r.title === "Categoría M7");
      assert.ok(category);
      assert.equal((await action("createTeam", { name: "Equipo M7", categoryId: category.id }, admin))[0], 200);
      const team = (await view("equipos"))[1].rows.find((r) => r.title === "Equipo M7");
      assert.equal((await action("createStudent", {
        firstName: "Alumno", lastName: "Nuevo M7", categoryId: category.id, teamId: team.id,
      }, admin))[0], 200);
      const [, pupils] = await view("alumnos", admin, "?q=Nuevo%20M7");
      assert.equal(pupils.rows.length, 1);
      const pupil = pupils.rows[0].id;

      const [, ownerPayments] = await view("pagos");
      assert.ok(ownerPayments.actions.includes("createOneOffCharge"));
      assert.equal(ownerPayments.forms.createOneOffCharge.label, "Nuevo cobro");
      assert.ok(ownerPayments.options.students.some(({ value }) => value === pupil));
      assert.ok(ownerPayments.options.categories.some(({ value }) => value === category.id));
      const [, adminPayments] = await view("pagos", admin);
      assert.ok(adminPayments.actions.includes("createOneOffCharge"));
      assert.ok(adminPayments.actions.includes("generateCharges"));
      assert.ok(adminPayments.options.students.some(({ value }) => value === pupil));
      assert.ok(adminPayments.options.categories.some(({ value }) => value === category.id));
      assert.ok(adminPayments.options.teams.some(({ value }) => value === team.id));
      assert.ok(!adminPayments.options.teams.some(({ value }) => value === teamB1.id));
      const [, plans] = await view("cuotas");
      assert.ok(!plans.actions.includes("createOneOffCharge"));
      assert.ok(plans.actions.includes("createPlan"));

      const { billingDate } = await import("@/lib/billing-rules");
      const period = billingDate().slice(0, 7);
      assert.equal((await action("createExpense", { category: "renta_campo", amount: "20", description: "Gasto M7", spentOn: billingDate() }, admin))[0], 200);
      const productCharge = { kind: "product", name: "Cargo sintético M7", amount: "250", target: "student", studentId: pupil };
      assert.equal((await action("createOneOffCharge", productCharge, coach))[0], 403);
      assert.equal((await action("createOneOffCharge", productCharge, admin))[0], 200);
      assert.equal((await action("createOneOffCharge", {
        kind: "event", name: "Inscripción torneo M7", amount: "150", target: "category", categoryId: category.id,
      }, admin))[0], 200);
      assert.equal((await view("pagos", admin, "?kind=event&q=Inscripción%20torneo%20M7"))[1].rows[0].amountCents, 15000);

      const selectedCharge = {
        kind: "event", name: "Torneo por selección QA", amount: "125.50", target: "students", studentIds: [pupil, sibling1.id],
      };
      const [previewStatus, { preview }] = await action("previewOneOffCharge", selectedCharge, admin);
      assert.equal(previewStatus, 200);
      assert.deepEqual([preview.recipientCount, preview.amountCents, preview.totalCents], [2, 12550, 25100]);
      assert.equal((await view("pagos", admin, "?q=Torneo%20por%20selección%20QA"))[1].rows.length, 0);
      assert.equal((await action("previewOneOffCharge", { ...selectedCharge, studentIds: [pupil, childB.id] }, admin))[0], 422);
      assert.equal((await action("createOneOffCharge", {
        ...selectedCharge, studentIds: [pupil, sibling2.id], previewVersion: preview.version,
      }, admin))[0], 422);
      assert.equal((await action("createOneOffCharge", { ...selectedCharge, previewVersion: preview.version }, admin))[0], 200);
      const selectedBills = await tx.query.charges.findMany({ where: (r, o) =>
        o.and(o.eq(r.schoolId, schoolId), o.eq(r.description, selectedCharge.name)),
      });
      assert.deepEqual(selectedBills.map((r) => r.studentId).sort(), [...selectedCharge.studentIds].sort());

      const [teammate, inactiveTeammate] = await tx.insert(schema.students).values([
        { schoolId, teamId: team.id, firstName: "Compañero", lastName: "Activo QA" },
        { schoolId, teamId: team.id, firstName: "Compañero", lastName: "Inactivo QA", status: "inactive" },
      ]).returning();
      const teamCharge = { kind: "product", name: "Uniforme por equipo QA", amount: "250.50", target: "team", teamId: team.id };
      const [teamPreviewStatus, { preview: teamPreview }] = await action("previewOneOffCharge", teamCharge, admin);
      assert.equal(teamPreviewStatus, 200);
      assert.equal(teamPreview.audience, "Equipo: Equipo M7");
      assert.deepEqual([teamPreview.recipientCount, teamPreview.amountCents, teamPreview.totalCents], [2, 25050, 50100]);
      assert.equal((await action("previewOneOffCharge", { ...teamCharge, teamId: teamB1.id }, admin))[0], 422);
      const confirmTeamCharge = () => action("createOneOffCharge", { ...teamCharge, previewVersion: teamPreview.version }, admin);
      await tx.update(schema.students).set({ status: "active" }).where(eq(schema.students.id, inactiveTeammate.id));
      assert.equal((await confirmTeamCharge())[0], 422);
      await tx.update(schema.students).set({ status: "inactive" }).where(eq(schema.students.id, inactiveTeammate.id));
      assert.equal((await confirmTeamCharge())[0], 200);
      const teamBills = await tx.query.charges.findMany({ where: (r, o) =>
        o.and(o.eq(r.schoolId, schoolId), o.eq(r.description, teamCharge.name)),
      });
      assert.deepEqual(teamBills.map((r) => r.studentId).sort(), [pupil, teammate.id].sort());

      const [, payments] = await view("pagos", admin, "?q=Cargo%20sint%C3%A9tico%20M7");
      const bill = payments.rows[0].id;
      assert.equal((await action("markChargePaid", { id: bill }, admin))[0], 200);
      assert.equal((await view("pagos", admin, "?status=paid&q=Cargo%20sint%C3%A9tico%20M7"))[1].rows.length, 1);
      const [, finances] = await view("finanzas", owner, `?period=${period}`);
      const { financeSummary } = await import("@/lib/finance");
      const { tenantDb } = await import("@/lib/tenant-db");
      const tdb = tenantDb(schoolId);
      const expected = financeSummary(await tdb.charges.findMany(), await tdb.expenses.findMany(), period);
      assert.equal(finances.rows.find(r => r.id === "ingresos").amountCents, expected.incomeCents);
      assert.equal(finances.rows.find(r => r.id === "egresos").amountCents, expected.expensesCents);
      assert.equal(finances.rows.find(r => r.id === "utilidad").amountCents, expected.profitCents);
      const [, report] = await exportCsv(owner, "?q=Cargo%20sint%C3%A9tico%20M7");
      assert.match(report.csv, /Cargo sintético M7.*250\.00/);
      assert.doesNotMatch(report.csv, /Pago sintético de torneo/);
      assert.equal((await action("undoManualPayment", { id: bill }, admin))[0], 200);
      assert.equal((await view("pagos", admin, "?status=pending&q=Cargo%20sint%C3%A9tico%20M7"))[1].rows.length, 1);
      assert.equal((await action("cancelCharge", { id: bill }, admin))[0], 403);
      assert.equal((await action("cancelCharge", { id: bill }))[0], 200);
      assert.equal((await action("markChargePending", { id: bill }))[0], 200);

      assert.equal((await action("createPlan", { name: "Mensual M7", kind: "monthly", amount: "800" }))[0], 200);
      assert.equal((await action("setPaymentSchedule", { generationDay: "1", dueDay: "15" }))[0], 200);
      assert.equal((await action("createDiscount", { name: "Beca M7", kind: "percent", value: "25" }))[0], 200);
      const [, scholarships] = await view("becas");
      const discountId = scholarships.rows.find((r) => r.title.includes("Beca M7")).id;
      assert.equal((await action("assignDiscount", { discountId, studentIds: [pupil] }))[0], 200);
      assert.equal((await action("setScholarshipPaymentDay", { studentId: pupil, scholarshipPaymentDay: "20" }))[0], 200);
      const month = new Date(`${period}-01T12:00:00Z`);
      month.setUTCMonth(month.getUTCMonth() + 1);
      const nextPeriod = month.toISOString().slice(0, 7);
      assert.equal((await action("generateCharges", { period: nextPeriod }, guardian))[0], 403);
      assert.equal((await action("generateCharges", { period: nextPeriod }, admin))[0], 200);
      assert.equal((await action("generateCharges", { period: nextPeriod }))[0], 200);
      const monthlyCharges = await tx.query.charges.findMany({ where: (r, o) =>
        o.and(o.eq(r.studentId, pupil), o.eq(r.periodMonth, nextPeriod), o.eq(r.kind, "monthly")),
      });
      assert.equal(monthlyCharges.length, 1);
      const [monthly] = monthlyCharges;
      assert.equal(monthly.amountCents, 60000);
      assert.equal(monthly.dueDate, `${nextPeriod}-20`);
      const priorYear = Number(period.slice(0, 4)) - 1;
      const enrolledOn = `${priorYear}-01-01`;
      assert.equal((await action("updateStudent", { id: pupil, firstName: "Alumno", lastName: "Nuevo M7",
        enrolledOn, teamId: team.id }, admin))[0], 200);
      assert.equal((await action("createPlan", { name: "Inscripción anual M7", kind: "enrollment",
        amount: "350", annualRenewal: "on" }))[0], 200);
      const { generateAnnualRenewals } = await import("@/lib/recurring-billing");
      const renewalDate = `${priorYear + 2}-01-01`;
      assert.ok(await generateAnnualRenewals(schoolId, renewalDate) >= 1);
      assert.equal(await generateAnnualRenewals(schoolId, renewalDate), 0);
      const anniversary = await tx.query.charges.findFirst({ where: (r, o) =>
        o.and(o.eq(r.schoolId, schoolId), o.eq(r.studentId, pupil), o.eq(r.renewalYear, priorYear + 2)),
      });
      assert.equal(anniversary.amountCents, 35000);
      assert.equal(anniversary.dueDate, renewalDate);

      const [, audit] = await view("historial");
      assert.ok(audit.rows.some((r) => r.title.includes("Registrar pago")));
      assert.equal((await view("historial", admin))[0], 403);

      for (const [status, expires, label, enabled] of [
        ["not_started", null, "Pendiente de activación", false],
        ["trialing", new Date(Date.now() + 86400000), "Periodo de prueba", true],
        ["active", null, "Activa", true],
        ["trialing", new Date(Date.now() - 86400000), "Inactiva", false],
        [null, null, "Organización existente", true],
      ]) {
        await tx.update(schema.schools).set({ institutionSubscriptionStatus: status, trialExpiresAt: expires }).where(eq(schema.schools.id, schoolId));
        assert.equal((await view("suscripcion"))[1].rows[0].title, label);
        assert.equal((await view("finanzas"))[0], enabled ? 200 : 403);
        assert.equal((await exportCsv(owner))[0], enabled ? 200 : 403);
      }

      const tourney = (await tx.insert(schema.tournaments).values({ schoolId, name: "Torneo sintético I" }).returning())[0];
      const [game] = await tx.insert(schema.matches).values({ schoolId, teamId: teamA1.id, tournamentId: tourney.id,
        opponentName: "Rival sintético I", kickoffAt: new Date(), scorekeeperUserId: tutor.id }).returning();
      const live = (method, session, body, eventId) => invoke(
        `matches/[matchId]/events${eventId ? "/[eventId]" : ""}`, method,
        `/matches/${game.id}/events${eventId ? `/${eventId}` : ""}`, session, { matchId: game.id, eventId }, body,
      );
      assert.equal((await live("GET", outsider))[0], 404);
      assert.equal((await live("GET", coach))[0], 200);
      const goal = { type: "goal", studentId: sibling1.id, minute: 11, eventId: uid() };
      assert.equal((await live("POST", guardian, { ...goal, studentId: alienStudent.id }))[0], 422);
      assert.equal((await live("POST", guardian, goal))[1].ownScore, 1);
      assert.equal((await live("POST", guardian, goal))[1].events.length, 1);
      assert.equal((await live("DELETE", guardian, undefined, goal.eventId))[1].ownScore, 0);
      assert.equal((await action("designateScorekeeper", { matchId: game.id, scorekeeperUserId: bareParentUser.id }, admin))[0], 200);
      assert.equal((await live("POST", guardian, { type: "goal" }))[0], 404);
      assert.equal((await live("POST", other, { ...goal, eventId: uid() }))[1].ownScore, 1);
      const [, final] = await live("POST", admin, { type: "full_time", eventId: uid() });
      assert.equal(final.finished, true);
      const [, replay] = await live("POST", owner, { type: "full_time", eventId: uid() });
      assert.equal(replay.events.filter((event) => event.type === "full_time").length, 1);
      assert.equal((await live("POST", admin, { type: "goal" }))[0], 409);
      const finalNotices = await tx.query.notifications.findMany({ where: (n, o) =>
        o.and(o.eq(n.title, "Final del partido"), o.eq(n.userId, tutor.id)),
      });
      assert.equal(finalNotices.length, 1);
      const result = await tx.query.matches.findFirst({ where: eq(schema.matches.id, game.id), with: { playerStats: true } });
      assert.equal(result.status, "played");
      assert.equal(result.ourScore, 1);
      assert.equal(result.playerStats[0].goals, 1);
      const standings = await tx.query.tournamentStandings.findMany({ where: eq(schema.tournamentStandings.tournamentId, tourney.id) });
      assert.equal(standings.length, 1);
      assert.equal(standings[0].won, 1);

      const leagueId = leagueL.id;
      const leagueBase = `/schools/${leagueId}/league`;
      await tx.insert(schema.memberships).values({ userId: dualUser.id, schoolId: leagueId, role: "admin" });
      const leagueView = (section, id, session = owner, school = leagueId) => invoke(
        "schools/[schoolId]/league/sections/[section]", "GET",
        `/schools/${school}/league/sections/${section}${id ? `?id=${id}` : ""}`,
        session, { schoolId: school, section },
      );
      const leagueAction = (action, values, session = owner) => invoke(
        "schools/[schoolId]/league/actions/[action]", "POST", `${leagueBase}/actions/${action}`,
        session, { schoolId: leagueId, action }, { values },
      );
      assert.equal((await leagueView("inicio", undefined, outsider))[0], 403);
      assert.equal((await leagueView("inicio", undefined, owner, schoolId))[0], 403);
      assert.equal((await leagueView("alumnos"))[0], 404);
      assert.equal((await action("createLeagueTeam", { name: "Liga en academia" }))[0], 404);
      assert.equal((await leagueAction("createStudent", { firstName: "Alumno en liga" }))[0], 404);
      for (const name of ["Norte", "Sur", "Sin inscribir"]) {
        assert.equal((await leagueAction("createLeagueTeam", { name }, admin))[0], 200);
      }
      const [, leagueTeams] = await leagueView("equipos-liga");
      const ids = Object.fromEntries(leagueTeams.rows.map((row) => [row.title, row.id]));
      assert.equal((await leagueAction("deleteLeagueTeam", { id: ids.Norte }, admin))[0], 403);
      assert.equal((await leagueAction("addRosterPlayer", { teamId: ids.Norte, name: "Jugador Norte", number: "00" }))[0], 200);
      assert.equal((await leagueAction("addRosterPlayer", { teamId: ids["Sin inscribir"], name: "Jugador externo" }))[0], 200);
      const [, north] = await leagueView("equipo-liga", ids.Norte);
      const [, external] = await leagueView("equipo-liga", ids["Sin inscribir"]);
      const playerId = north.rows[0].id;
      assert.match(north.rows[0].subtitle, /00/);
      const { getPublicSeasonData } = await import("@/lib/league-public");

      for (const [sport, score, stats, field, standing] of [
        ["futbol", ["1", "1"], { goals: "1" }, "goals", "1 pts"],
        ["basquetbol", ["72", "60"], { points: "29", rebounds: "5" }, "points", "100 % de victorias"],
      ]) {
        await tx.update(schema.schools).set({ sport }).where(eq(schema.schools.id, leagueId));
        assert.equal((await leagueAction("createSeason", { name: `Temporada ${sport}`, status: "active" }))[0], 200);
        const [, seasonList] = await leagueView("temporadas");
        const seasonId = seasonList.rows.find((row) => row.title === `Temporada ${sport}`).id;
        for (const teamId of [ids.Norte, ids.Sur, ids.Norte]) {
          assert.equal((await leagueAction("registerTeam", { teamId, seasonId }, admin))[0], 200);
        }
        for (let attempt = 0; attempt < 2; attempt++) {
          assert.equal((await leagueAction("generateSchedule", { seasonId }, admin))[0], 200);
        }
        const [seasonStatus, leagueSeason] = await leagueView("temporada", seasonId);
        assert.equal(seasonStatus, 200, JSON.stringify(leagueSeason));
        const games = leagueSeason.rows.filter((row) => row.destination === "partido-liga");
        assert.equal(games.length, 1);
        const matchId = games[0].id;
        const [, matchView] = await leagueView("partido-liga", matchId);
        assert.ok(matchView.forms.saveLeaguePlayerStats.fields.some((definition) => definition.name === field));
        const result = { matchId, seasonId, homeScore: score[0], awayScore: score[1] };
        assert.equal((await leagueAction("saveLeagueResult", { ...result, homeScore: "1.5" }))[0], 422);
        assert.equal((await leagueAction("saveLeagueResult", result, admin))[0], 200);
        assert.equal((await leagueAction("saveLeaguePlayerStats", { matchId, id: external.rows[0].id, ...stats }))[0], 422);
        assert.equal((await leagueAction("saveLeaguePlayerStats", { matchId, id: playerId, ...stats }, admin))[0], 200);
        const [, positions] = await leagueView("posiciones-liga", seasonId);
        assert.equal(positions.rows[0].subtitle, standing);
        const publicSeason = await getPublicSeasonData(leagueId, seasonId);
        assert.equal(publicSeason.matches[0].homeScore, Number(score[0]));
        assert.equal(publicSeason.stats[0].stats[field], Number(stats[field]));

        assert.equal((await leagueAction("setRegistrationFee", { seasonId, fee: "300" }, admin))[0], 403);
        assert.equal((await leagueAction("setRegistrationFee", { seasonId, fee: "300" }))[0], 200);
        assert.equal((await leagueAction("generateRegistration", { seasonId }))[0], 200);
        assert.equal((await leagueAction("generateRegistration", { seasonId }))[0], 200);
        const [, fees] = await leagueView("inscripciones-liga", seasonId);
        assert.equal(fees.rows.length, 2);
        assert.equal(fees.rows[0].amountCents, 30000);
        const id = fees.rows[0].id;
        assert.equal((await leagueAction("markRegistrationPaid", { id, seasonId }, admin))[0], 200);
        assert.equal((await leagueAction("cancelRegistrationCharge", { id, seasonId }))[0], 200);
        const charge = await tx.query.leagueCharges.findFirst({ where: eq(schema.leagueCharges.id, id) });
        assert.equal(charge.status, "paid");
        assert.equal(await tx.query.charges.findFirst({ where: eq(schema.charges.id, id) }), undefined);
      }

      const originalModules = process.env.MOBILE_DISABLED_MODULES;
      try {
        process.env.MOBILE_DISABLED_MODULES = JSON.stringify({ [leagueId]: ["league"], [schoolId]: ["admin", "family-payments"] });
        assert.equal((await view("inicio"))[1].code, "MODULE_DISABLED");
        assert.equal((await leagueView("inicio"))[1].code, "MODULE_DISABLED");
        assert.equal((await checkout(guardian))[1].code, "MODULE_DISABLED");
        assert.equal((await chargeStatus(guardian))[0], 200);
        const [, profile] = await invoke("me", "GET", "/me", owner);
        assert.equal(profile.schools.some((entry) => entry.id === schoolId || entry.id === leagueId), false);
        const [, family] = await invoke("family/charges", "GET", `/family/charges?schoolId=${schoolId}`, guardian);
        assert.equal(family.schools[0].onlinePayments, false);
      } finally {
        if (originalModules === undefined) delete process.env.MOBILE_DISABLED_MODULES;
        else process.env.MOBILE_DISABLED_MODULES = originalModules;
      }
      assert.equal((await leagueView("inicio"))[0], 200);

      const [departing] = await tx.insert(schema.users).values({
        email: `baja-${uid()}@example.invalid`, name: "Cuenta QA", passwordHash,
      }).returning();
      const [academy] = await tx.insert(schema.schools).values({ name: "Academia QA de baja", slug: uid() }).returning();
      const [replacement] = await tx.insert(schema.memberships).values([
        { schoolId: academy.id, userId: dualUser.id, role: "admin" },
        { schoolId: academy.id, userId: departing.id, role: "owner" },
      ]).returning();
      await tx.insert(schema.guardianships).values({ userId: departing.id, studentId: sibling1.id });
      const [auditEntry] = await tx.insert(schema.activityLog).values({
        schoolId: academy.id, actorId: departing.id, actorName: "Cuenta QA", actorRole: "owner",
        action: "Operación histórica", details: {},
      }).returning();
      const mobile = await issueMobileSession(departing.id, departing.sessionVersion);
      const otherDevice = await issueMobileSession(departing.id, departing.sessionVersion);
      const removeAccount = (accessToken, values) => invoke(
        "me/deletion-requests", "POST", "/me/deletion-requests", accessToken, {}, values,
      );
      const removalInput = { password: secretPassword, confirm: true };
      assert.equal((await removeAccount("invalid-token", removalInput))[0], 401);
      assert.equal((await removeAccount(mobile.accessToken, { ...removalInput, userId: tutor.id }))[0], 422);
      assert.equal((await removeAccount(mobile.accessToken, { ...removalInput, password: "incorrecta" }))[1].code, "VERIFY_ACCOUNT");
      assert.equal((await removeAccount(mobile.accessToken, removalInput))[1].code, "OWNERSHIP_REQUIRED");
      const { verifyAccountChange, transferVerifiedOwnership } = await import("@/lib/account-management");
      const verified = await verifyAccountChange(departing.id, secretPassword);
      await assert.rejects(transferVerifiedOwnership(verified, leagueId, replacement.id), { code: "TRANSFER_UNAVAILABLE" });
      await transferVerifiedOwnership(verified, academy.id, replacement.id);
      assert.equal((await tx.query.memberships.findFirst({ where: eq(schema.memberships.id, replacement.id) })).role, "owner");
      assert.deepEqual(await removeAccount(mobile.accessToken, removalInput), [200, { deleted: true }]);
      assert.equal((await invoke("me", "GET", "/me", otherDevice.accessToken))[0], 401);
      const refresh = await import("@/app/api/mobile/v1/auth/refresh/route");
      const invalidRefresh = await refresh.POST(jsonReq(`${api}/auth/refresh`, "POST", { refreshToken: otherDevice.refreshToken }));
      assert.equal(invalidRefresh.status, 401);
      assert.equal(await tx.query.users.findFirst({ where: eq(schema.users.id, departing.id) }), undefined);
      assert.equal(await tx.query.guardianships.findFirst({ where: eq(schema.guardianships.userId, departing.id) }), undefined);
      const retained = await tx.query.activityLog.findFirst({ where: eq(schema.activityLog.id, auditEntry.id) });
      assert.equal(retained.actorName, null);
      assert.equal((await tx.query.charges.findFirst({ where: eq(schema.charges.id, charge.id) })).status, "paid");
    }

    console.log(
      "API móvil v1 (M1 a M9): sesiones, familia, entrenadores, Stripe simulado, administración, ligas, baja de cuenta y apagado de módulos verificados en PostgreSQL local con rollback."
    );
    throw rollbackSignal;
  });
} catch (error) {
  if (error !== rollbackSignal) {
    throw error;
  }
} finally {
  delete globalThis.mobileTestDb;
  delete globalThis.revalidatedPaths;
  await client.end();
}
