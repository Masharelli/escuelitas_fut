import {
  MobileApiError,
  mobileJson,
  parseJsonBody,
  withMobileRoute,
} from "@/lib/mobile/http";
import {
  consumeRateLimit,
  extractClientIp,
  REFRESH_IP_POLICY,
} from "@/lib/mobile/rate-limit";
import {
  refreshBodySchema,
  rotateMobileSession,
} from "@/lib/mobile/sessions";

export async function POST(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    const ip = extractClientIp(request);
    await consumeRateLimit(REFRESH_IP_POLICY, ip);

    const rawBody = await parseJsonBody(request);
    const parsed = refreshBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new MobileApiError(
        422,
        "INVALID_REFRESH_PAYLOAD",
        "Falta el token de renovación."
      );
    }

    const rotated = await rotateMobileSession(parsed.data.refreshToken);
    if (!rotated) {
      throw new MobileApiError(
        401,
        "INVALID_REFRESH_TOKEN",
        "La sesión expiró o fue revocada. Inicia sesión nuevamente."
      );
    }

    return mobileJson(rotated, 200);
  });
}
