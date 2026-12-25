import { getMobileChild } from "@/lib/mobile/family-portal";
import { mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { requireMobileActor } from "@/lib/mobile/sessions";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ studentId: string }> }
): Promise<Response> {
  return withMobileRoute(async () => {
    const { userId } = await requireMobileActor(request);
    return mobileJson(await getMobileChild(userId, (await params).studentId));
  });
}
