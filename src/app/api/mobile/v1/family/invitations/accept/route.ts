import { getMyChild } from "@/lib/guardians";
import { acceptInvitation } from "@/lib/invitations";
import { mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { invitationUnavailable, readInvitationToken } from "@/lib/mobile/invitations";
import { requireMobileActor } from "@/lib/mobile/sessions";

export async function POST(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    const { userId } = await requireMobileActor(request);
    const studentId = await acceptInvitation(await readInvitationToken(request), userId);
    const child = studentId ? await getMyChild(userId, studentId) : null;
    if (!child) throw invitationUnavailable();
    return mobileJson({ studentId: child.id, schoolId: child.schoolId });
  });
}
