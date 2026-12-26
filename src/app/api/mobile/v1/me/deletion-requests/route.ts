import { z } from "zod";

import { AccountChangeError, accountPassword, deleteVerifiedAccount, verifyAccountChange } from "@/lib/account-management";
import { MobileApiError, mobileJson, parseJsonBody, withMobileRoute } from "@/lib/mobile/http";
import { requireMobileActor } from "@/lib/mobile/sessions";

const deletionRequest = z.object({ password: accountPassword, confirm: z.literal(true) }).strict();

export async function POST(request: Request) {
  return withMobileRoute(async () => {
    const actor = await requireMobileActor(request);
    const input = deletionRequest.safeParse(await parseJsonBody(request));
    if (!input.success) throw new MobileApiError(422, "INVALID_DELETION_REQUEST", "Escribe tu contraseña y confirma la eliminación.");

    try {
      const verified = await verifyAccountChange(actor.userId, input.data.password);
      if (verified.sessionVersion !== actor.sessionVersion) {
        throw new MobileApiError(401, "UNAUTHORIZED", "Inicia sesión de nuevo.");
      }
      await deleteVerifiedAccount(verified);
      return mobileJson({ deleted: true });
    } catch (error) {
      if (error instanceof AccountChangeError) {
        throw new MobileApiError(error.code === "OWNERSHIP_REQUIRED" ? 409 : 422, error.code, error.message);
      }
      throw error;
    }
  });
}
