import { requireMobileAdministration } from "@/lib/mobile/admin-scope";
import { mobileJson, withMobileRoute } from "@/lib/mobile/http";
import { getLeagueView } from "@/lib/mobile/league-views";

export async function GET(request: Request, { params }: { params: Promise<{ schoolId: string; section: string }> }) {
  return withMobileRoute(async () => {
    const { schoolId, section } = await params;
    const scope = await requireMobileAdministration(request, schoolId, "league");
    return mobileJson(await getLeagueView(scope, section, new URL(request.url).searchParams));
  });
}
