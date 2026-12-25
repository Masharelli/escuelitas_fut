import {
  strictCredentialsInputSchema,
  verifyPasswordCredentials,
} from "@/lib/credentials";
import {
  MobileApiError,
  mobileJson,
  parseJsonBody,
  withMobileRoute,
} from "@/lib/mobile/http";
import {
  clearRateLimit,
  consumeRateLimit,
  extractClientIp,
  LOGIN_ACCOUNT_POLICY,
  LOGIN_IP_POLICY,
} from "@/lib/mobile/rate-limit";
import { issueMobileSession } from "@/lib/mobile/sessions";

export async function POST(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    const ip = extractClientIp(request);
    await consumeRateLimit(LOGIN_IP_POLICY, ip);

    const rawBody = await parseJsonBody(request);
    const parsed = strictCredentialsInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new MobileApiError(
        422,
        "INVALID_CREDENTIALS_PAYLOAD",
        "Escribe un correo válido y tu contraseña."
      );
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    await consumeRateLimit(LOGIN_ACCOUNT_POLICY, normalizedEmail);

    const verified = await verifyPasswordCredentials(
      normalizedEmail,
      parsed.data.password
    );
    if (!verified) {
      throw new MobileApiError(
        401,
        "INVALID_CREDENTIALS",
        "Correo o contraseña incorrectos."
      );
    }

    const session = await issueMobileSession(
      verified.id,
      verified.sessionVersion
    );
    if (!session) {
      throw new MobileApiError(
        401,
        "INVALID_CREDENTIALS",
        "Correo o contraseña incorrectos."
      );
    }

    await clearRateLimit(LOGIN_ACCOUNT_POLICY, normalizedEmail);
    return mobileJson(session, 200);
  });
}
