import { getMyChildren } from "@/lib/guardians";
import { MobileApiError } from "@/lib/mobile/http";

/**
 * Hijos vinculados y escuelas que puede consultar el tutor. `all` abarca solo
 * las escuelas de sus hijos; una escuela sin vínculo se rechaza.
 */
export async function requireFamilyScope(userId: string, schoolId: string) {
  const linkedChildren = await getMyChildren(userId);
  const authorizedSchoolIds = [
    ...new Set(linkedChildren.map((child) => child.schoolId)),
  ].sort();

  if (
    authorizedSchoolIds.length === 0 ||
    (schoolId !== "all" && !authorizedSchoolIds.includes(schoolId))
  ) {
    throw new MobileApiError(
      403,
      "FORBIDDEN",
      "No tienes acceso familiar autorizado en esta escuela."
    );
  }

  const targetSchoolIds = schoolId === "all" ? authorizedSchoolIds : [schoolId];
  return {
    linkedChildren,
    authorizedSchoolIds,
    targetSchoolIds,
    children: linkedChildren.filter((child) =>
      targetSchoolIds.includes(child.schoolId)
    ),
  };
}

/** `schoolId` obligatorio y único parámetro admitido en las lecturas familiares. */
export function readSchoolIdParam(request: Request): string {
  const { searchParams } = new URL(request.url);
  const schoolId = searchParams.get("schoolId")?.trim();
  if (!schoolId || [...searchParams.keys()].some((key) => key !== "schoolId")) {
    throw new MobileApiError(
      422,
      "INVALID_QUERY",
      "Indica schoolId con una escuela autorizada o all."
    );
  }
  return schoolId;
}
