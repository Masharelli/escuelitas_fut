import Link from "next/link";

export const metadata = { title: "Volver a Escuelitas Fut" };

export default function CheckoutReturnPage() {
  return (
    <main className="mx-auto max-w-lg px-6 py-16">
      <h1 className="font-display text-3xl font-bold text-ink">Vuelve a Escuelitas Fut</h1>
      <p className="mt-4 text-ink-soft">Abre Pagos en la app para consultar el estado. La confirmación puede tardar unos segundos.</p>
      <Link href="/padres/pagos" className="mt-6 inline-block font-semibold text-pitch underline">Consultar pagos en la web</Link>
    </main>
  );
}
