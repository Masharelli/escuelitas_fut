import { getMobileNotifications } from "@/lib/mobile/family-portal";
import { readSchoolIdParam } from "@/lib/mobile/family-scope";
import { mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { requireMobileActor } from "@/lib/mobile/sessions";

export async function GET(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    const { userId } = await requireMobileActor(request);
    return mobileJson(await getMobileNotifications(userId, readSchoolIdParam(request)));
  });
}
