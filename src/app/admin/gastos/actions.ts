"use server";

import { requireInstitutionRole } from "@/lib/tenant";
import * as operations from "./operations";
import type { FormState } from "./operations";
export type { FormState } from "./operations";

export async function createExpense(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.createExpense(requireInstitutionRole, _prev, formData);
}

export async function deleteExpense(formData: FormData) {
  return operations.deleteExpense(requireInstitutionRole, formData);
}
