import { mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { invitationUnavailable, readInvitationToken } from "@/lib/mobile/invitations";
import { requireMobileActor } from "@/lib/mobile/sessions";
import { redeemStaffInvitation } from "@/lib/staff-invitations";

export async function POST(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    const { userId } = await requireMobileActor(request);
    const invitation = await redeemStaffInvitation(await readInvitationToken(request), userId);
    if (!invitation) throw invitationUnavailable();
    return mobileJson(invitation);
  });
}
