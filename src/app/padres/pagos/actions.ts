"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAuth } from "@/lib/tenant";
import { disableFamilyAutopay, FamilyPaymentError, openAutopaySetup, openFamilyCheckout } from "@/lib/family-payments";

function paymentFailure(error: unknown): never {
  if (!(error instanceof FamilyPaymentError)) throw error;
  if (error.code === "missing") redirect("/padres/pagos");
  redirect(error.code === "unavailable" ? "/padres/pagos?nopay=1" : "/padres/pagos?paymentchange=1");
}

export async function enableAutopay(formData: FormData) {
  const studentId = String(formData.get("studentId") ?? "");
  if (!studentId) redirect("/padres/pagos");
  const { user } = await requireAuth();
  const url = await openAutopaySetup({ userId: user.id, email: user.email, name: user.name }, studentId, "web")
    .catch(paymentFailure);
  redirect(url);
}

export async function disableAutopay(formData: FormData) {
  const studentId = String(formData.get("studentId") ?? "");
  if (!studentId) redirect("/padres/pagos");
  const { user } = await requireAuth();
  await disableFamilyAutopay(user.id, studentId).catch(paymentFailure);
  revalidatePath("/padres/pagos");
}

export async function payCharge(formData: FormData) {
  const chargeId = String(formData.get("chargeId") ?? "");
  if (!chargeId) redirect("/padres/pagos");
  const { user } = await requireAuth();
  const url = await openFamilyCheckout(user.id, chargeId, "web").catch(paymentFailure);
  redirect(url);
}
