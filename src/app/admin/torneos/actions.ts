"use server";

import { requireInstitutionRole } from "@/lib/tenant";
import * as operations from "./operations";
import { redirect } from "next/navigation";
import type { FormState } from "./operations";
export type { FormState } from "./operations";

export async function createTournament(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.createTournament(requireInstitutionRole, _prev, formData);
}

export async function deleteTournament(formData: FormData) {
  const result = await operations.deleteTournament(requireInstitutionRole, formData);
  if (result?.ok) redirect("/admin/torneos");
}

export async function uploadResultsImage(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.uploadResultsImage(requireInstitutionRole, _prev, formData);
}

export async function removeResultsImage(formData: FormData) {
  return operations.removeResultsImage(requireInstitutionRole, formData);
}

export async function addStanding(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.addStanding(requireInstitutionRole, _prev, formData);
}

export async function updateStanding(formData: FormData) {
  return operations.updateStanding(requireInstitutionRole, formData);
}

export async function deleteStanding(formData: FormData) {
  return operations.deleteStanding(requireInstitutionRole, formData);
}
