"use server";

import { redirect } from "next/navigation";

import { requireAuth } from "@/lib/tenant";
import { acceptInvitation } from "@/lib/invitations";
import { getMyChild, setFamilySchool } from "@/lib/guardians";

/** Vincula al usuario actual con el alumno de la invitación. */
export async function acceptInvitationAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  if (!token) redirect("/");

  const session = await requireAuth();
  const studentId = await acceptInvitation(token, session.user.id);
  const child = studentId ? await getMyChild(session.user.id, studentId) : null;
  if (!child) redirect("/padres");

  await setFamilySchool(child.schoolId);
  redirect(`/padres/hijos/${child.id}`);
}
