import { getFamilyPortal } from "@/lib/guardians";
import { NotificationsView } from "@/components/notifications/notifications-view";

export default async function PadresAvisosPage() {
  const { session, schoolIds } = await getFamilyPortal();
  return <NotificationsView userId={session.user.id} schoolIds={schoolIds} />;
}
