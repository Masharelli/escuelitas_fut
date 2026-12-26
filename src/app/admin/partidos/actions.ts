"use server";

import { requireInstitutionRole } from "@/lib/tenant";
import * as operations from "./operations";
import { redirect } from "next/navigation";
import type { FormState } from "./operations";
export type { FormState } from "./operations";

export async function createMatch(_prev: FormState, formData: FormData): Promise<FormState> {
  const result = await operations.createMatch(requireInstitutionRole, _prev, formData);
  if (result?.webDestination) redirect(result.webDestination);
  return result;
}

export async function createMatchInAgenda(_prev: FormState, formData: FormData): Promise<FormState> {
  const result = await operations.createMatchInAgenda(requireInstitutionRole, _prev, formData);
  if (result?.webDestination) redirect(result.webDestination);
  return result;
}

export async function updateMatch(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.updateMatch(requireInstitutionRole, _prev, formData);
}

export async function saveResult(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.saveResult(requireInstitutionRole, _prev, formData);
}

export async function setMatchStatus(formData: FormData) {
  return operations.setMatchStatus(requireInstitutionRole, formData);
}

export async function deleteMatch(formData: FormData) {
  const result = await operations.deleteMatch(requireInstitutionRole, formData);
  if (result?.webDestination) redirect(result.webDestination);
}

export async function designateScorekeeper(formData: FormData) {
  const result = await operations.designateScorekeeper(requireInstitutionRole, formData);
  if (result?.webDestination) redirect(result.webDestination);
}
