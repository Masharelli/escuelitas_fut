import { createPasswordUser, registerInputSchema } from "@/lib/credentials";
import {
  MobileApiError,
  mobileJson,
  parseJsonBody,
  withMobileRoute,
} from "@/lib/mobile/http";
import {
  consumeRateLimit,
  extractClientIp,
  REGISTER_IP_POLICY,
} from "@/lib/mobile/rate-limit";
import { issueMobileSession } from "@/lib/mobile/sessions";

const bodySchema = registerInputSchema.strict();

export async function POST(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    await consumeRateLimit(REGISTER_IP_POLICY, extractClientIp(request));
    const parsed = bodySchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new MobileApiError(
        422,
        "INVALID_REGISTRATION",
        parsed.error.issues[0]?.message ?? "Datos inválidos."
      );
    }
    const user = await createPasswordUser(parsed.data);
    const session = user && (await issueMobileSession(user.id, user.sessionVersion));
    if (!session) {
      throw new MobileApiError(409, "EMAIL_TAKEN", "Ya existe una cuenta con este correo.");
    }
    return mobileJson(session, 201);
  });
}
