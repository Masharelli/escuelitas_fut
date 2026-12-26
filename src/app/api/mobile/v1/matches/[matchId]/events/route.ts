import { mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { mobileLiveMatch } from "@/lib/mobile/live-match";
import { requireMobileActor } from "@/lib/mobile/sessions";

type Context = { params: Promise<{ matchId: string }> };

export async function GET(request: Request, { params }: Context) {
  return withMobileRoute(async () => mobileJson(await mobileLiveMatch(
    await requireMobileActor(request), (await params).matchId,
  )));
}

export async function POST(request: Request, { params }: Context) {
  return withMobileRoute(async () => mobileJson(await mobileLiveMatch(
    await requireMobileActor(request), (await params).matchId, request,
  )));
}
