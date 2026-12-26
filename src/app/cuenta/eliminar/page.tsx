import Link from "next/link";
import { eq } from "drizzle-orm";

import { auth } from "@/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { accountDeletionConfirmation, isRecentGoogleLogin, ownedOrganizations } from "@/lib/account-management";
import { confirmGoogleAccount } from "./actions";
import { AccountChangeForm } from "./account-change-form";

export const metadata = { title: "Eliminar cuenta | Escuelitas Fut", robots: { index: false } };

export default async function DeleteAccountPage({ searchParams }: {
  searchParams: Promise<{ resultado?: string }>;
}) {
  const [{ resultado }, session] = await Promise.all([searchParams, auth()]);
  const userId = session?.user.id;
  const [account, owned] = userId ? await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, userId), columns: { email: true, passwordHash: true } }),
    ownedOrganizations(userId),
  ]) : [null, []];
  const canConfirm = !!account?.passwordHash || isRecentGoogleLogin(session?.accountVerification);

  return (
    <main className="mx-auto grid max-w-2xl gap-6 px-5 py-12 sm:px-8">
      <Link href="/" className="w-fit text-sm font-bold text-pitch">Escuelitas Fut</Link>
      <h1 className="font-display text-4xl font-extrabold">Eliminar cuenta</h1>
      {resultado === accountDeletionConfirmation && !account ? (
        <p role="status" className="rounded-2xl bg-primary-container p-5 text-on-primary-container">
          Tu cuenta se eliminó y cerramos tus sesiones.
        </p>
      ) : (
        <p className="text-ink-soft">
          Al eliminar tu cuenta pierdes el acceso a las escuelas y ligas vinculadas. Las fichas escolares,
          los comprobantes y los registros de operación siguen bajo resguardo de la organización.
        </p>
      )}
      {!account && resultado !== accountDeletionConfirmation && (
        <Link href="/login?next=%2Fcuenta%2Feliminar" className="w-fit rounded-xl bg-pitch px-4 py-3 font-bold text-white">
          Iniciar sesión para eliminar mi cuenta
        </Link>
      )}
      {account && <p className="text-sm font-semibold">Cuenta activa · {account.email}</p>}
      {account && !canConfirm && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && (
        <form action={confirmGoogleAccount}>
          <button className="rounded-xl border border-pitch px-4 py-2 font-bold text-pitch">
            Volver a identificarme con Google
          </button>
        </form>
      )}
      {account && !canConfirm && (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) && (
        <p className="text-sm">Contacta a soporte para verificar el acceso con el que creaste tu cuenta.</p>
      )}
      {account && canConfirm && (
        owned.length ? owned.map((school) => (
          <section key={school.id} className="grid gap-4 rounded-2xl border border-outline-variant bg-surface p-5">
            <h2 className="font-display text-xl font-extrabold">{school.name}</h2>
            <p className="text-sm text-ink-soft">Transfiere la dirección para que alguien pueda administrar la organización tras tu baja.</p>
            {school.candidates.length ? (
              <AccountChangeForm requiresPassword={!!account.passwordHash} transfer={{ schoolId: school.id, candidates: school.candidates }} />
            ) : (
              <p className="text-sm">Invita primero a una persona como administradora desde el portal de la organización.</p>
            )}
          </section>
        )) : (
          <section className="rounded-2xl border border-outline-variant bg-surface p-5">
            <AccountChangeForm requiresPassword={!!account.passwordHash} />
          </section>
        )
      )}
      <nav aria-label="Ayuda con tu cuenta" className="flex flex-wrap gap-5 text-sm font-bold text-pitch">
        <Link href="/recuperar-contrasena">Recuperar contraseña</Link>
        <Link href="/privacidad">Privacidad</Link>
        <Link href="/soporte">Soporte</Link>
      </nav>
    </main>
  );
}
