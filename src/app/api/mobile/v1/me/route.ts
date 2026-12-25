import { getMobileAccount } from "@/lib/mobile/account";
import { mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { requireMobileActor } from "@/lib/mobile/sessions";

export async function GET(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    const actor = await requireMobileActor(request);
    const account = await getMobileAccount(actor.userId);
    return mobileJson(account, 200);
  });
}
