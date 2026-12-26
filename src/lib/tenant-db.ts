import { and, eq, inArray, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { attendanceVersion, AttendanceConflict } from "@/lib/attendance-version";
import { emailNotifications, guardiansOfStudents, insertNotifications } from "@/lib/notifications";
import { assertStudentRoster } from "@/lib/roster";
import {
  categories,
  charges,
  discounts,
  studentDiscounts,
  matches,
  matchPlayerStats,
  plans,
  trainingSessions,
  attendance,
  expenses,
  students,
  teams,
  tournaments,
  tournamentStandings,
  seasons,
  leagueTeams,
  seasonTeams,
  rosterPlayers,
  leagueMatches,
  leagueCharges,
  leagueMatchStats,
} from "@/db/schema";

/**
 * Acceso a datos AISLADO POR ESCUELA (tenant). Es la forma canónica —y la
 * única que deberías usar— de leer/escribir las tablas con `schoolId`. El
 * `schoolId` se hornea dentro de cada operación, así que es imposible
 * "olvidarlo" y filtrar datos de otra escuela. Cualquier `where` que pases se
 * combina con AND sobre el filtro de escuela, de modo que tampoco puedes
 * escapar del scope pasando un filtro propio.
 *
 *   const tdb = tenantDb(membership.schoolId);
 *   await tdb.students.findMany({ with: { team: true } });   // filtrado a la escuela
 *   await tdb.students.findFirst({ where: eq(students.id, id), with: { team: true } });
 *   await tdb.students.findById(id);            // fila base, null si no es de la escuela
 *   await tdb.students.insert({ ...values });    // schoolId inyectado
 *
 * `findMany`/`findFirst` conservan la inferencia de Drizzle (with/columns/etc.).
 *
 * NOTA: para tablas no scopeadas así (schools por su propio id, guardianships
 * por userId, invitaciones por token) usa sus libs dedicadas; no van aquí.
 *
 * Guardia de producción pendiente: Postgres RLS como red de seguridad a nivel
 * de base de datos cuando se despliegue (este facade es a nivel de aplicación).
 */
export function tenantDb(schoolId: string) {
  return {
    students: {
      ...makeReads(db.query.students, students, schoolId),
      insert: (values: Omit<typeof students.$inferInsert, "schoolId">) =>
        db.insert(students).values({ ...values, schoolId }),
      updateById: (id: string, values: Partial<typeof students.$inferInsert>) =>
        db.update(students).set(values).where(rowIn(students, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(students).where(rowIn(students, id, schoolId)),
    },
    teams: {
      ...makeReads(db.query.teams, teams, schoolId),
      insert: (values: Omit<typeof teams.$inferInsert, "schoolId">) =>
        db.insert(teams).values({ ...values, schoolId }),
      updateById: (id: string, values: Partial<typeof teams.$inferInsert>) =>
        db.update(teams).set(values).where(rowIn(teams, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(teams).where(rowIn(teams, id, schoolId)),
    },
    categories: {
      ...makeReads(db.query.categories, categories, schoolId),
      insert: (values: Omit<typeof categories.$inferInsert, "schoolId">) =>
        db.insert(categories).values({ ...values, schoolId }),
      updateById: (
        id: string,
        values: Partial<typeof categories.$inferInsert>
      ) =>
        db.update(categories).set(values).where(rowIn(categories, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(categories).where(rowIn(categories, id, schoolId)),
    },
    plans: {
      ...makeReads(db.query.plans, plans, schoolId),
      insert: (values: Omit<typeof plans.$inferInsert, "schoolId">) =>
        db.insert(plans).values({ ...values, schoolId }),
      updateById: (id: string, values: Partial<typeof plans.$inferInsert>) =>
        db.update(plans).set(values).where(rowIn(plans, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(plans).where(rowIn(plans, id, schoolId)),
    },
    charges: {
      ...makeReads(db.query.charges, charges, schoolId),
      insert: (values: Omit<typeof charges.$inferInsert, "schoolId">) =>
        db.insert(charges).values({ ...values, schoolId }),
      updateById: (id: string, values: Partial<typeof charges.$inferInsert>) =>
        db.update(charges).set(values).where(rowIn(charges, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(charges).where(rowIn(charges, id, schoolId)),
      /**
       * Inserta varios cargos inyectando el schoolId; ignora los que choquen
       * con el índice único (mismo alumno/plan/periodo) — idempotente para
       * "generar cargos del mes". Devuelve SOLO los cargos realmente creados
       * (los duplicados se omiten), útil para notificar únicamente lo nuevo.
       */
      insertManyIgnoringDuplicates: async (
        rows: Omit<typeof charges.$inferInsert, "schoolId">[]
      ): Promise<(typeof charges.$inferSelect)[]> =>
        rows.length
          ? db
              .insert(charges)
              .values(rows.map((r) => ({ ...r, schoolId })))
              .onConflictDoNothing()
              .returning()
          : [],
    },
    discounts: {
      ...makeReads(db.query.discounts, discounts, schoolId),
      insert: (values: Omit<typeof discounts.$inferInsert, "schoolId">) =>
        db.insert(discounts).values({ ...values, schoolId }),
      updateById: (id: string, values: Partial<typeof discounts.$inferInsert>) =>
        db.update(discounts).set(values).where(rowIn(discounts, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(discounts).where(rowIn(discounts, id, schoolId)),
    },
    studentDiscounts: {
      ...makeReads(db.query.studentDiscounts, studentDiscounts, schoolId),
      /** Asigna alumnos a una promoción ignorando duplicados. */
      insertManyIgnoringDuplicates: (
        rows: Omit<typeof studentDiscounts.$inferInsert, "schoolId">[]
      ) =>
        rows.length
          ? db
              .insert(studentDiscounts)
              .values(rows.map((r) => ({ ...r, schoolId })))
              .onConflictDoNothing()
          : Promise.resolve(),
      deleteById: (id: string) =>
        db
          .delete(studentDiscounts)
          .where(rowIn(studentDiscounts, id, schoolId)),
    },
    tournaments: {
      ...makeReads(db.query.tournaments, tournaments, schoolId),
      insert: (values: Omit<typeof tournaments.$inferInsert, "schoolId">) =>
        db.insert(tournaments).values({ ...values, schoolId }),
      updateById: (
        id: string,
        values: Partial<typeof tournaments.$inferInsert>
      ) =>
        db
          .update(tournaments)
          .set(values)
          .where(rowIn(tournaments, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(tournaments).where(rowIn(tournaments, id, schoolId)),
    },
    matches: {
      ...makeReads(db.query.matches, matches, schoolId),
      insert: (values: Omit<typeof matches.$inferInsert, "schoolId">) =>
        db.insert(matches).values({ ...values, schoolId }),
      updateById: (id: string, values: Partial<typeof matches.$inferInsert>) =>
        db.update(matches).set(values).where(rowIn(matches, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(matches).where(rowIn(matches, id, schoolId)),
    },
    tournamentStandings: {
      ...makeReads(db.query.tournamentStandings, tournamentStandings, schoolId),
      insert: (
        values: Omit<typeof tournamentStandings.$inferInsert, "schoolId">
      ) => db.insert(tournamentStandings).values({ ...values, schoolId }),
      updateById: (
        id: string,
        values: Partial<typeof tournamentStandings.$inferInsert>
      ) =>
        db
          .update(tournamentStandings)
          .set(values)
          .where(rowIn(tournamentStandings, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(tournamentStandings).where(rowIn(tournamentStandings, id, schoolId)),
    },
    seasons: {
      ...makeReads(db.query.seasons, seasons, schoolId),
      insert: (values: Omit<typeof seasons.$inferInsert, "schoolId">) =>
        db.insert(seasons).values({ ...values, schoolId }),
      updateById: (id: string, values: Partial<typeof seasons.$inferInsert>) =>
        db.update(seasons).set(values).where(rowIn(seasons, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(seasons).where(rowIn(seasons, id, schoolId)),
    },
    leagueTeams: {
      ...makeReads(db.query.leagueTeams, leagueTeams, schoolId),
      insert: (values: Omit<typeof leagueTeams.$inferInsert, "schoolId">) =>
        db.insert(leagueTeams).values({ ...values, schoolId }),
      updateById: (
        id: string,
        values: Partial<typeof leagueTeams.$inferInsert>
      ) =>
        db.update(leagueTeams).set(values).where(rowIn(leagueTeams, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(leagueTeams).where(rowIn(leagueTeams, id, schoolId)),
    },
    rosterPlayers: {
      ...makeReads(db.query.rosterPlayers, rosterPlayers, schoolId),
      insert: (values: Omit<typeof rosterPlayers.$inferInsert, "schoolId">) =>
        db.insert(rosterPlayers).values({ ...values, schoolId }),
      updateById: (
        id: string,
        values: Partial<typeof rosterPlayers.$inferInsert>
      ) =>
        db
          .update(rosterPlayers)
          .set(values)
          .where(rowIn(rosterPlayers, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(rosterPlayers).where(rowIn(rosterPlayers, id, schoolId)),
    },
    seasonTeams: {
      ...makeReads(db.query.seasonTeams, seasonTeams, schoolId),
      insert: (values: Omit<typeof seasonTeams.$inferInsert, "schoolId">) =>
        db.insert(seasonTeams).values({ ...values, schoolId }),
      deleteById: (id: string) =>
        db.delete(seasonTeams).where(rowIn(seasonTeams, id, schoolId)),
    },
    leagueMatches: {
      ...makeReads(db.query.leagueMatches, leagueMatches, schoolId),
      insert: (values: Omit<typeof leagueMatches.$inferInsert, "schoolId">) =>
        db.insert(leagueMatches).values({ ...values, schoolId }),
      /** Inserta el calendario completo (varios partidos) inyectando schoolId. */
      insertMany: (
        rows: Omit<typeof leagueMatches.$inferInsert, "schoolId">[]
      ) =>
        rows.length
          ? db
              .insert(leagueMatches)
              .values(rows.map((r) => ({ ...r, schoolId })))
          : Promise.resolve(),
      updateById: (
        id: string,
        values: Partial<typeof leagueMatches.$inferInsert>
      ) =>
        db
          .update(leagueMatches)
          .set(values)
          .where(rowIn(leagueMatches, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(leagueMatches).where(rowIn(leagueMatches, id, schoolId)),
      /** Borra todo el calendario de una temporada (para regenerarlo). */
      deleteBySeason: (seasonId: string) =>
        db
          .delete(leagueMatches)
          .where(
            and(
              eq(leagueMatches.seasonId, seasonId),
              eq(leagueMatches.schoolId, schoolId)
            )
          ),
    },
    leagueMatchStats: {
      ...makeReads(db.query.leagueMatchStats, leagueMatchStats, schoolId),
      /** Reemplaza las estadísticas de un partido (borra y reinserta). */
      replaceForMatch: async (
        matchId: string,
        rows: Omit<
          typeof leagueMatchStats.$inferInsert,
          "schoolId" | "matchId"
        >[]
      ) => {
        await db.transaction(async (tx) => {
          const [event] = await tx.select({ homeTeamId: leagueMatches.homeTeamId, awayTeamId: leagueMatches.awayTeamId })
            .from(leagueMatches).where(rowIn(leagueMatches, matchId, schoolId)).for("update");
          if (!event) throw new Error("Partido no encontrado");
          if (rows.length) {
            const players = await tx.query.rosterPlayers.findMany({
              where: and(eq(rosterPlayers.schoolId, schoolId), inArray(rosterPlayers.teamId, [event.homeTeamId, event.awayTeamId]), inArray(rosterPlayers.id, rows.map((r) => r.playerId))),
              columns: { id: true, teamId: true },
            });
            if (new Set(rows.map((r) => r.playerId)).size !== rows.length || rows.some((r) => !players.some((p) => p.id === r.playerId && p.teamId === r.teamId))) {
              throw new Error("La lista contiene jugadores inválidos para este partido");
            }
          }
          await tx
            .delete(leagueMatchStats)
            .where(
              and(
                eq(leagueMatchStats.matchId, matchId),
                eq(leagueMatchStats.schoolId, schoolId)
              )
            );
          if (rows.length) {
            await tx
              .insert(leagueMatchStats)
              .values(rows.map((r) => ({ ...r, schoolId, matchId })));
          }
        });
      },
    },
    leagueCharges: {
      ...makeReads(db.query.leagueCharges, leagueCharges, schoolId),
      updateById: (
        id: string,
        values: Partial<typeof leagueCharges.$inferInsert>
      ) =>
        db
          .update(leagueCharges)
          .set(values)
          .where(rowIn(leagueCharges, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(leagueCharges).where(rowIn(leagueCharges, id, schoolId)),
      /** Crea cargos de inscripción ignorando duplicados (idempotente). */
      insertManyIgnoringDuplicates: async (
        rows: Omit<typeof leagueCharges.$inferInsert, "schoolId">[]
      ): Promise<(typeof leagueCharges.$inferSelect)[]> =>
        rows.length
          ? db
              .insert(leagueCharges)
              .values(rows.map((r) => ({ ...r, schoolId })))
              .onConflictDoNothing()
              .returning()
          : [],
    },
    matchPlayerStats: {
      ...makeReads(db.query.matchPlayerStats, matchPlayerStats, schoolId),
      /** Reemplaza las estadísticas de un partido (borra y reinserta). */
      replaceForMatch: async (
        matchId: string,
        rows: Omit<
          typeof matchPlayerStats.$inferInsert,
          "schoolId" | "matchId"
        >[],
        score?: { ourScore: number; opponentScore: number },
      ) => {
        return db.transaction(async (tx) => {
          const [event] = await tx.select().from(matches).where(rowIn(matches, matchId, schoolId)).for("update");
          if (!event) throw new Error("Evento no encontrado");
          await assertStudentRoster(schoolId, event.teamId, rows.map((r) => r.studentId), tx);
          await tx
            .delete(matchPlayerStats)
            .where(
              and(
                eq(matchPlayerStats.matchId, matchId),
                eq(matchPlayerStats.schoolId, schoolId)
              )
            );
          if (rows.length) {
            await tx
              .insert(matchPlayerStats)
              .values(rows.map((r) => ({ ...r, schoolId, matchId })));
          }
          if (score) {
            await tx.update(matches).set({ ...score, status: "played" }).where(rowIn(matches, matchId, schoolId));
          }
          return event;
        });
      },
    },
    sessions: {
      ...makeReads(db.query.trainingSessions, trainingSessions, schoolId),
      insert: (values: Omit<typeof trainingSessions.$inferInsert, "schoolId">) =>
        db.insert(trainingSessions).values({ ...values, schoolId }),
      updateById: (
        id: string,
        values: Partial<typeof trainingSessions.$inferInsert>
      ) =>
        db
          .update(trainingSessions)
          .set(values)
          .where(rowIn(trainingSessions, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(trainingSessions).where(rowIn(trainingSessions, id, schoolId)),
    },
    attendance: {
      ...makeReads(db.query.attendance, attendance, schoolId),
      /** Reemplaza la lista completa y sus avisos internos en una sola transacción. */
      replaceForSession: async (
        sessionId: string,
        rows: Omit<typeof attendance.$inferInsert, "schoolId" | "sessionId">[],
        version: string,
      ) => {
        const notice = await db.transaction(async (tx) => {
          const [event] = await tx.select().from(trainingSessions)
            .where(rowIn(trainingSessions, sessionId, schoolId)).for("update");
          if (!event) throw new Error("Evento no encontrado");

          const roster = await tx.select({ id: students.id }).from(students).where(and(
            eq(students.schoolId, schoolId), eq(students.teamId, event.teamId), eq(students.status, "active"),
          )).for("share");
          const scope = and(eq(attendance.sessionId, sessionId), eq(attendance.schoolId, schoolId));
          const previous = await tx.query.attendance.findMany({ where: scope });
          const byStudent = new Map(previous.map((row) => [row.studentId, row]));
          const ids = new Set(rows.map((row) => row.studentId));
          const isComplete = ids.size === rows.length && ids.size === roster.length &&
            roster.every((player) => ids.has(player.id));

          // Una respuesta perdida no debe repetir avisos ni reemplazar una lista idéntica.
          if (isComplete && rows.length === previous.length && rows.every((row) => {
            const old = byStudent.get(row.studentId);
            return old?.status === (row.status ?? "present") && (old?.note ?? null) === (row.note ?? null);
          })) return null;

          if (version !== attendanceVersion(sessionId, roster, previous)) throw new AttendanceConflict();
          if (!isComplete) throw new Error("La lista contiene alumnos inválidos o falta parte del plantel.");

          await tx.delete(attendance).where(scope);
          if (rows.length) {
            await tx.insert(attendance).values(rows.map((row) => ({ ...row, schoolId, sessionId })));
          }

          const absent = rows.filter((row) => row.status === "absent" && byStudent.get(row.studentId)?.status !== "absent");
          if (!absent.length) return null;
          const guardians = await guardiansOfStudents(absent.map((row) => row.studentId), tx);
          const recipients = [...new Map([...guardians.values()].flat().map((r) => [r.userId, r])).values()];
          const team = await tx.query.teams.findFirst({ where: rowIn(teams, event.teamId, schoolId) });
          const payload = {
            schoolId,
            type: "general" as const,
            title: "Falta registrada",
            body: `Tu hijo(a) no asistió a "${event.title}"${team ? ` (${team.name})` : ""}.`,
            link: "/padres",
          };
          await insertNotifications(recipients, payload, tx);
          return { recipients, payload };
        });
        if (notice) await emailNotifications(notice.recipients, notice.payload);
      },
    },
    expenses: {
      ...makeReads(db.query.expenses, expenses, schoolId),
      insert: (values: Omit<typeof expenses.$inferInsert, "schoolId">) =>
        db.insert(expenses).values({ ...values, schoolId }),
      updateById: (id: string, values: Partial<typeof expenses.$inferInsert>) =>
        db.update(expenses).set(values).where(rowIn(expenses, id, schoolId)),
      deleteById: (id: string) =>
        db.delete(expenses).where(rowIn(expenses, id, schoolId)),
    },
  };
}

type TenantTable =
  | typeof students
  | typeof teams
  | typeof categories
  | typeof plans
  | typeof charges
  | typeof discounts
  | typeof studentDiscounts
  | typeof tournaments
  | typeof matches
  | typeof matchPlayerStats
  | typeof trainingSessions
  | typeof attendance
  | typeof expenses
  | typeof tournamentStandings
  | typeof seasons
  | typeof leagueTeams
  | typeof seasonTeams
  | typeof rosterPlayers
  | typeof leagueMatches
  | typeof leagueCharges
  | typeof leagueMatchStats;

/** `id` + escuela: para localizar/escribir una fila concreta sin fuga. */
function rowIn(table: TenantTable, id: string, schoolId: string) {
  return and(eq(table.id, id), eq(table.schoolId, schoolId));
}

/** Combina el filtro de escuela con un `where` extra del llamador (AND). */
function scopedWhere(schoolScope: SQL, extra?: SQL): SQL | undefined {
  return extra ? and(schoolScope, extra) : schoolScope;
}

/** Builder relacional de Drizzle (db.query.X) acotado a lo que usamos. */
type RelationalQuery = {
  findMany: (config?: { where?: SQL }) => unknown;
  findFirst: (config?: { where?: SQL }) => unknown;
};

/**
 * Métodos de LECTURA scopeados a la escuela. `findMany`/`findFirst` se exponen
 * con la MISMA firma que el builder de Drizzle (`as Q["..."]`), conservando su
 * inferencia de tipos; sólo inyectamos el filtro de escuela en runtime.
 */
function makeReads<Q extends RelationalQuery, TTable extends TenantTable>(
  query: Q,
  table: TTable,
  schoolId: string
) {
  const bySchool = eq(table.schoolId, schoolId);

  return {
    /** Lista (filtrada a la escuela). Acepta with/orderBy/columns/limit/where. */
    findMany: ((config?: { where?: SQL }) =>
      query.findMany({
        ...config,
        where: scopedWhere(bySchool, config?.where),
      })) as Q["findMany"],

    /** Primera coincidencia dentro de la escuela. */
    findFirst: ((config?: { where?: SQL }) =>
      query.findFirst({
        ...config,
        where: scopedWhere(bySchool, config?.where),
      })) as Q["findFirst"],

    /**
     * Una fila base por su id, sólo si pertenece a esta escuela (null si no).
     * Para incluir relaciones usa `findFirst({ where: eq(t.id, id), with })`.
     */
    findById: (id: string): Promise<TTable["$inferSelect"] | undefined> =>
      query.findFirst({ where: rowIn(table, id, schoolId) }) as Promise<
        TTable["$inferSelect"] | undefined
      >,

    /** Filtro de escuela para queries de bajo nivel (p. ej. db.select count). */
    scope: (extra?: SQL) => scopedWhere(bySchool, extra),
  };
}
