import Link from "next/link";

export const metadata = { title: "Privacidad | Escuelitas Fut" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto grid max-w-2xl gap-6 px-5 py-12 sm:px-8">
      <Link href="/" className="w-fit text-sm font-bold text-pitch">Escuelitas Fut</Link>
      <h1 className="font-display text-4xl font-extrabold">Privacidad</h1>
      <section className="grid gap-2">
        <h2 className="font-display text-xl font-extrabold">Tu cuenta y tu escuela</h2>
        <p>Usamos tu nombre, correo y credenciales para gestionar tu cuenta y los accesos que te asigna tu organización.</p>
      </section>
      <section className="grid gap-2">
        <h2 className="font-display text-xl font-extrabold">Información de alumnos</h2>
        <p>La escuela usa las fichas, fotos, asistencias y pagos para operar su actividad. El acceso depende del vínculo familiar o del permiso que asigna la escuela.</p>
        <p>Para corregir una ficha de un menor o revisar los datos que la escuela conserva, comunícate con su personal.</p>
      </section>
      <section className="grid gap-2">
        <h2 className="font-display text-xl font-extrabold">Control de tu cuenta</h2>
        <p>Puedes eliminar tu perfil, tus accesos y tus sesiones desde la app o desde esta web. La organización conserva las fichas de alumnos y los registros de operación y pagos.</p>
      </section>
      <nav aria-label="Opciones de privacidad" className="flex flex-wrap gap-5 text-sm font-bold text-pitch">
        <Link href="/cuenta/eliminar">Eliminar mi cuenta</Link>
        <Link href="/soporte">Soporte</Link>
      </nav>
    </main>
  );
}
