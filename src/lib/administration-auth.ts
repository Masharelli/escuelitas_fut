import type { getMyMemberships, Role } from "@/lib/tenant";

export type AdministrationMembership = Awaited<ReturnType<typeof getMyMemberships>>[number];

/** El adaptador web o móvil resuelve la membresía y comprueba los roles antes de escribir. */
export type AuthorizeAdministration = (roles: Role[]) => Promise<{
  membership: AdministrationMembership;
  session: { user: { id: string; name?: string | null } };
}>;
