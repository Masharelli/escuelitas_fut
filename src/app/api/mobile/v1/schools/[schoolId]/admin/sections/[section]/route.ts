import { getAdminView } from "@/lib/mobile/admin-views";
import { requireMobileAdministration } from "@/lib/mobile/admin-scope";
import { mobileJson, withMobileRoute } from "@/lib/mobile/http";

export async function GET(request: Request, { params }: { params: Promise<{ schoolId: string; section: string }> }) {
  return withMobileRoute(async () => {
    const { schoolId, section } = await params;
    const scope = await requireMobileAdministration(request, schoolId);
    return mobileJson(await getAdminView(scope, section, new URL(request.url).searchParams));
  });
}
