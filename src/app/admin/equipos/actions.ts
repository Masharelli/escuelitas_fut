"use server";

import { requireInstitutionRole } from "@/lib/tenant";
import * as operations from "./operations";
import type { FormState } from "./operations";
export type { FormState } from "./operations";

export async function createCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.createCategory(requireInstitutionRole, _prev, formData);
}

export async function createTeam(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.createTeam(requireInstitutionRole, _prev, formData);
}

export async function deleteCategory(formData: FormData) {
  return operations.deleteCategory(requireInstitutionRole, formData);
}

export async function deleteTeam(formData: FormData) {
  return operations.deleteTeam(requireInstitutionRole, formData);
}

export async function inviteCoach(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.inviteCoach(requireInstitutionRole, _prev, formData);
}

export async function revokeCoachInvitation(formData: FormData) {
  return operations.revokeCoachInvitation(requireInstitutionRole, formData);
}

export async function unassignCoach(formData: FormData) {
  return operations.unassignCoach(requireInstitutionRole, formData);
}
