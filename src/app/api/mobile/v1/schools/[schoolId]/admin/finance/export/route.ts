import { exportChargesCsv } from "@/lib/finance-export";
import { isBillingPeriod } from "@/lib/billing-rules";
import { requireMobileAdministration } from "@/lib/mobile/admin-scope";
import { MobileApiError, mobileJson, withMobileRoute } from "@/lib/mobile/http";

export async function GET(request: Request, { params }: { params: Promise<{ schoolId: string }> }) {
  return withMobileRoute(async () => {
    const { schoolId } = await params;
    const scope = await requireMobileAdministration(request, schoolId);
    await scope.authorize(["owner"]);
    const { searchParams } = new URL(request.url);
    const mes = searchParams.get("period") || undefined;
    const q = searchParams.get("q")?.trim();
    if ((mes && !isBillingPeriod(mes)) || (q && q.length > 100)) {
      throw new MobileApiError(422, "INVALID_FILTER", "Revisa los filtros.");
    }
    const csv = await exportChargesCsv(schoolId, {
      mes, q, studentId: searchParams.get("id") || undefined,
      estado: searchParams.get("status") || undefined, tipo: searchParams.get("kind") || undefined,
    });
    return mobileJson({ filename: "cargos.csv", csv });
  });
}
