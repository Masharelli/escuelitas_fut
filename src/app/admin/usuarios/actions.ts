"use server";

import { requireInstitutionRole } from "@/lib/tenant";
import * as operations from "./operations";
import type { UserState } from "./operations";
export type { UserState } from "./operations";

export async function inviteStaff(_prev: UserState, formData: FormData): Promise<UserState> {
  return operations.inviteStaff(requireInstitutionRole, _prev, formData);
}

export async function revokeUserInvitation(formData: FormData) {
  return operations.revokeUserInvitation(requireInstitutionRole, formData);
}

export async function grantStaffAdministration(formData: FormData) {
  return operations.grantStaffAdministration(requireInstitutionRole, formData);
}

export async function removeStaffAccess(formData: FormData) {
  return operations.removeStaffAccess(requireInstitutionRole, formData);
}
