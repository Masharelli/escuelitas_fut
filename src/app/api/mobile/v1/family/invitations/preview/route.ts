import { getInvitationByToken } from "@/lib/invitations";
import { mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { invitationUnavailable, readInvitationToken } from "@/lib/mobile/invitations";

/** Sin sesión, igual que la web: el token es la credencial y permite decidir antes de registrarse. */
export async function POST(request: Request): Promise<Response> {
  return withMobileRoute(async () => {
    const invitation = await getInvitationByToken(await readInvitationToken(request));
    if (!invitation) throw invitationUnavailable();
    const { student } = invitation;
    return mobileJson({
      childName: `${student.firstName} ${student.lastName}`,
      schoolName: student.tenant.name,
      categoryName: student.category?.name ?? null,
      teamName: student.team?.name ?? null,
    });
  });
}
