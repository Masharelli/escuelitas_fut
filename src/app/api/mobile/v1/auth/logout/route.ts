import {
  MobileApiError,
  mobileNoContent,
  parseJsonBody,
  withMobileRoute,
} from "@/lib/mobile/http";
import {
  consumeRateLimit,
  extractClientIp,
  LOGOUT_IP_POLICY,
} from "@/lib/mobile/rate-limit";
import {
  refreshBodySchema,
  revokeMobileSessionByRefresh,
} from "@/lib/mobile/sessions";

export async function POST(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    const ip = extractClientIp(request);
    await consumeRateLimit(LOGOUT_IP_POLICY, ip);

    const rawBody = await parseJsonBody(request);
    const parsed = refreshBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new MobileApiError(
        422,
        "INVALID_REFRESH_PAYLOAD",
        "Falta el token de renovación."
      );
    }

    await revokeMobileSessionByRefresh(parsed.data.refreshToken);
    return mobileNoContent();
  });
}
