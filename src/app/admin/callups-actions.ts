"use server";

import { requireInstitutionRole } from "@/lib/tenant";
import * as operations from "./callups-operations";
import type { FormState } from "./callups-operations";
export type { FormState } from "./callups-operations";

export async function saveCallups(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.saveCallups(requireInstitutionRole, _prev, formData);
}
