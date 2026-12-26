"use server";

import { requireInstitutionRole } from "@/lib/tenant";
import * as operations from "./operations";

export async function undoManualPayment(formData: FormData) {
  await operations.undoManualPayment(requireInstitutionRole, formData);
}

export async function markChargePaid(formData: FormData) {
  await operations.markChargePaid(requireInstitutionRole, formData);
}

export async function cancelCharge(formData: FormData) {
  await operations.cancelCharge(requireInstitutionRole, formData);
}

export async function markChargePending(formData: FormData) {
  await operations.markChargePending(requireInstitutionRole, formData);
}
