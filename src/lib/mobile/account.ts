import { eq } from "drizzle-orm";

import { db } from "@/db";
import { guardianships, memberships, users } from "@/db/schema";
import { institutionAccess } from "@/lib/plan";
import { hasCoachAccess } from "@/lib/tenant";
import { MobileApiError } from "@/lib/mobile/http";
import { mobileModuleEnabled } from "@/lib/mobile/module-access";

export type MobilePortal = "family" | "coach" | "admin" | "owner";
export type MobileInstitutionAccess =
  | "pending"
  | "active"
  | "trial"
  | "inactive"
  | "existing";

export type MobileSchoolSummary = {
  id: string;
  name: string;
  kind: "academy" | "league";
  portals: MobilePortal[];
  institutionAccess?: MobileInstitutionAccess;
};

export type MobileAccountResponse = {
  userId: string;
  displayName: string | null;
  schools: MobileSchoolSummary[];
};

const PORTAL_ORDER: MobilePortal[] = ["family", "coach", "admin", "owner"];

/**
 * Calcula identidad y portales disponibles por escuela sin realizar mutaciones.
 * Valida vínculos reales en `guardianships` para el portal `family` aunque exista
 * una fila `role = 'parent'` en `memberships`.
 */
export async function getMobileAccount(
  userId: string,
  now = new Date()
): Promise<MobileAccountResponse> {
  const [user, userMemberships, userGuardianships] = await Promise.all([
    db.query.users.findFirst({
      columns: { id: true, name: true },
      where: eq(users.id, userId),
    }),
    db.query.memberships.findMany({
      where: eq(memberships.userId, userId),
      with: {
        school: {
          columns: {
            id: true,
            name: true,
            kind: true,
            trialExpiresAt: true,
            institutionSubscriptionStatus: true,
          },
        },
      },
    }),
    db.query.guardianships.findMany({
      where: eq(guardianships.userId, userId),
      columns: { studentId: true },
      with: {
        student: {
          columns: { id: true, schoolId: true },
          with: {
            tenant: {
              columns: {
                id: true,
                name: true,
                kind: true,
              },
            },
          },
        },
      },
    }),
  ]);

  if (!user) {
    throw new MobileApiError(
      401,
      "UNAUTHORIZED",
      "Sesión no válida o vencida."
    );
  }

  type SchoolEntry = {
    id: string;
    name: string;
    kind: "academy" | "league";
    portals: Set<MobilePortal>;
    institutionAccess?: MobileInstitutionAccess;
  };

  const bySchool = new Map<string, SchoolEntry>();

  const ensureEntry = (school: {
    id: string;
    name: string;
    kind: "academy" | "league";
  }): SchoolEntry => {
    let entry = bySchool.get(school.id);
    if (!entry) {
      entry = {
        id: school.id,
        name: school.name,
        kind: school.kind,
        portals: new Set<MobilePortal>(),
      };
      bySchool.set(school.id, entry);
    }
    return entry;
  };

  for (const link of userGuardianships) {
    const tenant = link.student?.tenant;
    if (!tenant) continue;
    const entry = ensureEntry(tenant);
    entry.portals.add("family");
  }

  for (const member of userMemberships) {
    const school = member.school;
    if (!school) continue;
    const entry = ensureEntry(school);

    if (school.kind === "academy" && hasCoachAccess(member) && mobileModuleEnabled("coach", school.id)) {
      entry.portals.add("coach");
    }
    if ((member.role === "admin" || member.role === "owner") &&
      mobileModuleEnabled(school.kind === "league" ? "league" : "admin", school.id)) {
      entry.portals.add("admin");
      entry.institutionAccess = institutionAccess(school, now);
      if (member.role === "owner") entry.portals.add("owner");
    }
  }

  const schools: MobileSchoolSummary[] = [];
  for (const entry of bySchool.values()) {
    const portals = PORTAL_ORDER.filter((portal) => entry.portals.has(portal));
    if (portals.length === 0) continue;

    const summary: MobileSchoolSummary = {
      id: entry.id,
      name: entry.name,
      kind: entry.kind,
      portals,
    };
    if (entry.institutionAccess !== undefined) {
      summary.institutionAccess = entry.institutionAccess;
    }
    schools.push(summary);
  }

  schools.sort(
    (a, b) =>
      a.name.localeCompare(b.name, "es-MX") || a.id.localeCompare(b.id)
  );

  return {
    userId: user.id,
    displayName: user.name ?? null,
    schools,
  };
}
