"use server";

import { requireInstitutionRole } from "@/lib/tenant";
import * as operations from "./operations";
import { redirect } from "next/navigation";
import type { FormState } from "./operations";
export type { FormState } from "./operations";

export async function createSession(_prev: FormState, formData: FormData): Promise<FormState> {
  const result = await operations.createSession(requireInstitutionRole, _prev, formData);
  if (result?.webDestination) redirect(result.webDestination);
  return result;
}

export async function updateSession(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.updateSession(requireInstitutionRole, _prev, formData);
}

export async function saveAttendance(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.saveAttendance(requireInstitutionRole, _prev, formData);
}

export async function deleteSession(formData: FormData) {
  const result = await operations.deleteSession(requireInstitutionRole, formData);
  if (result?.webDestination) redirect(result.webDestination);
}
