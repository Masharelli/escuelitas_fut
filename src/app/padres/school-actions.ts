"use server";

import { redirect } from "next/navigation";

import { ALL_FAMILY_SCHOOLS, getFamilyPortal, setFamilySchool } from "@/lib/guardians";

export async function switchFamilySchool(formData: FormData) {
  const { schools } = await getFamilyPortal();
  const schoolId = formData.get("schoolId");
  if (typeof schoolId === "string" && (schoolId === ALL_FAMILY_SCHOOLS || schools.some((school) => school.id === schoolId))) {
    await setFamilySchool(schoolId);
  }

  const next = formData.get("next");
  // La ficha abierta podría quedar fuera de la escuela seleccionada.
  if (typeof next === "string" && next.startsWith("/padres/hijos/")) redirect("/padres/hijos");
  if (typeof next === "string" && /^\/padres(?:\/[a-z-]+)?$/.test(next)) redirect(next);
  redirect("/padres");
}
