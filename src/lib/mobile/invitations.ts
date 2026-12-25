import { z } from "zod";

import { MobileApiError, parseJsonBody } from "@/lib/mobile/http";
import {
  consumeRateLimit,
  extractClientIp,
  INVITATION_IP_POLICY,
} from "@/lib/mobile/rate-limit";

const bodySchema = z.object({ token: z.string().trim().min(1).max(200) }).strict();

/** Token de invitación desde el cuerpo: nunca viaja en la URL de la API. */
export async function readInvitationToken(request: Request): Promise<string> {
  await consumeRateLimit(INVITATION_IP_POLICY, extractClientIp(request));
  const parsed = bodySchema.safeParse(await parseJsonBody(request));
  if (!parsed.success) {
    throw new MobileApiError(422, "INVALID_INVITATION", "Pega el enlace completo de tu invitación.");
  }
  return parsed.data.token;
}

export function invitationUnavailable() {
  return new MobileApiError(
    404,
    "INVITATION_UNAVAILABLE",
    "Esta invitación ya no está disponible. Pídele a la escuela un enlace nuevo."
  );
}
