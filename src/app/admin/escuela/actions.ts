"use server";

import { requireInstitutionRole } from "@/lib/tenant";
import * as operations from "./operations";
import type { FormState } from "./operations";
export type { FormState } from "./operations";

export async function updateSchool(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.updateSchool(requireInstitutionRole, _prev, formData);
}
