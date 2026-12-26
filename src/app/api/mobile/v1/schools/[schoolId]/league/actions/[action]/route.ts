import { runAdminAction } from "@/lib/mobile/admin-actions";
import { requireMobileAdministration } from "@/lib/mobile/admin-scope";
import { mobileJson, withMobileRoute } from "@/lib/mobile/http";

export async function POST(request: Request, { params }: { params: Promise<{ schoolId: string; action: string }> }) {
  return withMobileRoute(async () => {
    const { schoolId, action } = await params;
    const { membership, authorize } = await requireMobileAdministration(request, schoolId, "league");
    return mobileJson(await runAdminAction(action, authorize, request, membership.school.sport));
  });
}
