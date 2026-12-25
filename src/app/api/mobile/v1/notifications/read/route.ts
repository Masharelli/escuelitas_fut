import { z } from "zod";

import { requireFamilyScope } from "@/lib/mobile/family-scope";
import {
  MobileApiError,
  mobileNoContent,
  parseJsonBody,
  withMobileRoute,
} from "@/lib/mobile/http";
import { requireMobileActor } from "@/lib/mobile/sessions";
import { markAllNotificationsRead } from "@/lib/notifications";

const bodySchema = z.object({ schoolId: z.string().trim().min(1) }).strict();

export async function POST(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    const { userId } = await requireMobileActor(request);
    const parsed = bodySchema.safeParse(await parseJsonBody(request));
    if (!parsed.success) {
      throw new MobileApiError(422, "INVALID_BODY", "Indica la escuela o all.");
    }
    const { targetSchoolIds } = await requireFamilyScope(userId, parsed.data.schoolId);
    await markAllNotificationsRead(userId, targetSchoolIds);
    return mobileNoContent();
  });
}
