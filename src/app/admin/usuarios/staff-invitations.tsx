import { and, desc, eq, inArray } from "drizzle-orm";
import { headers } from "next/headers";

import { PortalIcon } from "@/components/portal/portal-icon";
import { Card, EmptyState } from "@/components/ui";
import { db } from "@/db";
import { staffInvitations } from "@/db/schema";
import { isPendingInvitation } from "@/lib/invitation-validity";
import { revokeUserInvitation } from "./actions";
import { InvitationLink } from "./invitation-link";

export async function StaffInvitations({ schoolId }: { schoolId: string }) {
  const [invitations, requestHeaders] = await Promise.all([
    db.query.staffInvitations.findMany({
      where: and(
        eq(staffInvitations.schoolId, schoolId),
        inArray(staffInvitations.role, ["admin", "coach"]),
        eq(staffInvitations.status, "pending"),
      ),
      columns: { id: true, role: true, email: true, token: true, status: true, createdAt: true },
      with: { team: { columns: { name: true } } },
      orderBy: [desc(staffInvitations.createdAt)],
    }),
    headers(),
  ]);
  const host = requestHeaders.get("host");
  const protocol = /^localhost(?::\d+)?$|^127\.0\.0\.1(?::\d+)?$|^\[::1\](?::\d+)?$/.test(host ?? "") ? "http" : "https";
  const origin = (process.env.APP_URL || (host ? `${protocol}://${host}` : "")).replace(/\/$/, "");

  if (!invitations.length) {
    return (
      <EmptyState
        icon={<PortalIcon icon="teams" />}
        title="Aún no hay invitaciones pendientes"
        description="Usa Invitar usuario para crear un enlace de acceso."
      />
    );
  }

  return (
    <Card>
      <section aria-labelledby="invitaciones-titulo">
        <h2 id="invitaciones-titulo" className="font-display text-xl font-extrabold sm:text-2xl">Invitaciones</h2>
        <p className="mt-1 text-sm text-ink-soft">Cada enlace caduca en siete días y sirve para una sola cuenta. Compártelo solo con la persona indicada.</p>
        <ul className="mt-4 divide-y divide-outline-variant">
          {invitations.map((invitation) => {
            const pending = isPendingInvitation(invitation);
            const email = invitation.email?.trim();
            return (
              <li key={invitation.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold wrap-anywhere">{email || "Sin correo asignado"}</h3>
                    <p className="mt-1 text-sm text-ink-soft wrap-anywhere">
                      {invitation.role === "coach" ? `Entrenador · ${invitation.team?.name ?? "Equipo eliminado"}` : "Administrador"}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${pending ? "bg-tertiary-container text-on-tertiary-container" : "bg-chalk-deep text-ink-soft"}`}>
                    {pending ? "Pendiente" : "Vencida"}
                  </span>
                </div>
                {pending && email && (
                  <InvitationLink key={invitation.token} url={`${origin}/invitacion-coach/${invitation.token}`} />
                )}
                {!pending && <p className="mt-2 text-sm text-ink-soft">Crea una nueva invitación para compartir otro enlace.</p>}
                <form action={revokeUserInvitation} className="mt-2">
                  <input type="hidden" name="id" value={invitation.id} />
                  <button
                    type="submit"
                    data-plain
                    aria-label={`Revocar invitación de ${email || "personal"}`}
                    className="min-h-11 rounded-lg px-2.5 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
                  >
                    Revocar invitación
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      </section>
    </Card>
  );
}
