import { mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { mobileLiveMatch } from "@/lib/mobile/live-match";
import { requireMobileActor } from "@/lib/mobile/sessions";

export async function DELETE(request: Request, { params }: { params: Promise<{ matchId: string; eventId: string }> }) {
  return withMobileRoute(async () => {
    const actor = await requireMobileActor(request);
    const { matchId, eventId } = await params;
    return mobileJson(await mobileLiveMatch(actor, matchId, { eventId }));
  });
}
