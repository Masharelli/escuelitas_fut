import { after } from "next/server";
import { z } from "zod";

import { emailEnabled } from "@/lib/email";
import {
  MobileApiError,
  mobileNoContent,
  parseJsonBody,
  withMobileRoute,
} from "@/lib/mobile/http";
import {
  consumeRateLimit,
  extractClientIp,
  PASSWORD_FORGOT_IP_POLICY,
} from "@/lib/mobile/rate-limit";
import { getPasswordResetOrigin, requestPasswordReset } from "@/lib/password-reset";

const bodySchema = z
  .object({ email: z.string().trim().toLowerCase().pipe(z.email()) })
  .strict();

/** Responde igual exista o no la cuenta. El enlace del correo abre la página web. */
export async function POST(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    await consumeRateLimit(PASSWORD_FORGOT_IP_POLICY, extractClientIp(request));
    const parsed = bodySchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new MobileApiError(422, "INVALID_EMAIL", "Escribe un correo válido.");
    }
    const origin = getPasswordResetOrigin();
    if (!origin || !emailEnabled()) {
      throw new MobileApiError(
        503,
        "RECOVERY_UNAVAILABLE",
        "La recuperación por correo no está disponible en este momento."
      );
    }
    after(() => requestPasswordReset(parsed.data.email, origin));
    return mobileNoContent();
  });
}
