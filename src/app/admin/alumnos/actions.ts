"use server";

import { requireInstitutionRole } from "@/lib/tenant";
import * as operations from "./operations";
import { redirect } from "next/navigation";
import type { FormState } from "./operations";
export type { FormState } from "./operations";

export async function createStudent(_prev: FormState, formData: FormData): Promise<FormState> {
  const result = await operations.createStudent(requireInstitutionRole, _prev, formData);
  if (result?.ok) redirect("/admin/alumnos");
  return result;
}

export async function setScholarshipPaymentDay(formData: FormData) {
  return operations.setScholarshipPaymentDay(requireInstitutionRole, formData);
}

export async function updateStudent(_prev: FormState, formData: FormData): Promise<FormState> {
  const result = await operations.updateStudent(requireInstitutionRole, _prev, formData);
  if (result?.ok) redirect("/admin/alumnos");
  return result;
}

export async function inviteGuardian(formData: FormData) {
  return operations.inviteGuardian(requireInstitutionRole, formData);
}

export async function revokeGuardianInvitation(formData: FormData) {
  return operations.revokeGuardianInvitation(requireInstitutionRole, formData);
}

export async function setStudentStatus(formData: FormData) {
  return operations.setStudentStatus(requireInstitutionRole, formData);
}

export async function deleteStudent(formData: FormData) {
  await operations.deleteStudent(requireInstitutionRole, formData);
}
