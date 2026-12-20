import { redirect } from "next/navigation";

export default async function MovimientosPage({ searchParams }: { searchParams: Promise<{ antes?: string; id?: string }> }) {
  const { antes, id } = await searchParams;
  const query = new URLSearchParams();
  if (typeof antes === "string" && typeof id === "string") {
    query.set("antes", antes);
    query.set("id", id);
  }
  redirect(query.size ? `/admin/escuela/historial?${query}` : "/admin/escuela/historial");
}
