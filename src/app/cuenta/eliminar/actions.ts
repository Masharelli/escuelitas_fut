"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { auth, signIn, signOut } from "@/auth";
import {
  AccountChangeError, accountDeletionConfirmation, accountPassword,
  deleteVerifiedAccount, transferVerifiedOwnership, verifyAccountChange,
} from "@/lib/account-management";
import { MobileApiError } from "@/lib/mobile/http";

type ActionState = { error?: string; message?: string };
const intent = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("delete") }),
  z.object({ operation: z.literal("transfer"), schoolId: z.string().min(1).max(160), recipient: z.string().min(1).max(160) }),
]);

export async function confirmGoogleAccount() {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) return;
  await signIn("google", { redirectTo: "/cuenta/eliminar" }, { prompt: "select_account", max_age: "0" });
}

export async function confirmAccountChange(_state: ActionState, formData: FormData): Promise<ActionState> {
  const session = await auth();
  if (!session?.user.id) return { error: "Inicia sesión para continuar." };
  if (formData.get("confirm") !== "on") return { error: "Confirma la operación." };
  const operation = intent.safeParse({
    operation: formData.get("operation"),
    schoolId: formData.get("schoolId"),
    recipient: formData.get("recipient"),
  });
  if (!operation.success) return { error: "Revisa la operación y vuelve a intentarlo." };
  const password = accountPassword.safeParse(formData.get("password"));

  try {
    const account = await verifyAccountChange(session.user.id, password.success ? password.data : undefined, session.accountVerification);
    if (operation.data.operation === "transfer") {
      await transferVerifiedOwnership(account, operation.data.schoolId, operation.data.recipient);
      revalidatePath("/cuenta/eliminar");
      return { message: "Transferiste la dirección de la organización." };
    }
    await deleteVerifiedAccount(account);
  } catch (error) {
    if (error instanceof AccountChangeError || error instanceof MobileApiError) return { error: error.message };
    throw error;
  }

  await signOut({ redirectTo: `/cuenta/eliminar?resultado=${accountDeletionConfirmation}` });
  return {};
}
