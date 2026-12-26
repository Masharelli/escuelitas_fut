import Link from "next/link";
import { z } from "zod";

export const metadata = { title: "Soporte | Escuelitas Fut" };
export const dynamic = "force-dynamic";

export default function SupportPage() {
  const email = z.email().safeParse(process.env.SUPPORT_EMAIL?.trim());
  return (
    <main className="mx-auto grid max-w-2xl gap-6 px-5 py-12 sm:px-8">
      <Link href="/" className="w-fit text-sm font-bold text-pitch">Escuelitas Fut</Link>
      <h1 className="font-display text-4xl font-extrabold">Soporte</h1>
      <section className="grid gap-2">
        <h2 className="font-display text-xl font-extrabold">Acceso y cuenta</h2>
        <div className="flex flex-wrap gap-5 text-sm font-bold text-pitch">
          <Link href="/recuperar-contrasena">Recuperar contraseña</Link>
          <Link href="/cuenta/eliminar">Eliminar mi cuenta</Link>
        </div>
        {email.success && <a className="w-fit font-bold text-pitch underline" href={`mailto:${email.data}`}>Escribir a {email.data}</a>}
      </section>
      <section className="grid gap-2">
        <h2 className="font-display text-xl font-extrabold">Invitaciones, fichas y pagos</h2>
        <p>Solicita ayuda al personal de tu escuela o liga para vincularte, corregir datos o consultar una cuota.</p>
      </section>
      <Link href="/privacidad" className="w-fit text-sm font-bold text-pitch">Privacidad</Link>
    </main>
  );
}
