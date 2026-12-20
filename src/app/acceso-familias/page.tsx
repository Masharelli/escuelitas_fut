import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth-shell";
import { LogoutButton } from "@/components/logout-button";
import { PrimaryLink } from "@/components/ui";
import { getMyMemberships, requireAuth } from "@/lib/tenant";

export default async function FamilyAccessPage() {
  const session = await requireAuth();
  if ((await getMyMemberships(session.user.id)).length > 0) redirect("/padres");

  return (
    <AuthShell title="Vincula tu cuenta con tu escuela" topLeft={<LogoutButton />}>
      <p className="mb-4 text-sm text-ink-soft">
        Abre la invitación que te envió tu escuela. Si todavía no la tienes, pídesela e indica el correo que usaste para crear tu cuenta.
      </p>
      <PrimaryLink href="/padres">Revisar mi acceso</PrimaryLink>
    </AuthShell>
  );
}
