import { listMobileFamilyAgenda } from "@/lib/mobile/family-agenda";
import { mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { requireMobileActor } from "@/lib/mobile/sessions";

export async function GET(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    const actor = await requireMobileActor(request);
    const { searchParams } = new URL(request.url);
    const agenda = await listMobileFamilyAgenda(actor.userId, searchParams);
    return mobileJson(agenda, 200);
  });
}
