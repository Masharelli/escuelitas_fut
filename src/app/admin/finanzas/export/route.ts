import { requireRole, OWNER_ROLES } from "@/lib/tenant";
import { hasInstitutionAccess } from "@/lib/plan";
import { exportChargesCsv } from "@/lib/finance-export";

export async function GET(req: Request) {
  const { membership } = await requireRole(OWNER_ROLES);
  if (!hasInstitutionAccess(membership.school)) {
    return new Response("Activa la suscripción institucional para exportar.", { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const csv = await exportChargesCsv(membership.schoolId, {
    mes: searchParams.get("mes") ?? undefined,
    estado: searchParams.get("estado") ?? undefined,
    tipo: searchParams.get("tipo") ?? undefined,
  });
  return new Response(csv, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="cargos.csv"',
    },
  });
}
