import { mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { invitationUnavailable, readInvitationToken } from "@/lib/mobile/invitations";
import { requireMobileActor } from "@/lib/mobile/sessions";
import { getStaffInvitationByToken } from "@/lib/staff-invitations";

export async function POST(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    const { email } = await requireMobileActor(request);
    const invitation = await getStaffInvitationByToken(await readInvitationToken(request));
    if (invitation?.email?.trim().toLowerCase() !== email.trim().toLowerCase()) {
      throw invitationUnavailable();
    }
    return mobileJson({
      schoolName: invitation.school.name,
      teamName: invitation.team?.name ?? null,
      role: invitation.role,
    });
  });
}
