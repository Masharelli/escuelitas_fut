import { ALL_FAMILY_SCHOOLS, getFamilyPortal } from "@/lib/guardians";
import { getUnreadCount } from "@/lib/notifications";
import { PortalShell, type NavItem } from "@/components/portal-shell";
import { switchFamilySchool } from "./school-actions";

const BOTTOM_NAV: NavItem[] = [
  { href: "/padres", label: "Inicio", icon: "home" },
  { href: "/padres/hijos", label: "Mis hijos", icon: "kids" },
  { href: "/padres/agenda", label: "Agenda", icon: "calendar" },
  { href: "/padres/pagos", label: "Pagos", icon: "payments" },
];

export default async function PadresLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session, school, schools, schoolIds } = await getFamilyPortal();
  const unread = await getUnreadCount(session.user.id, schoolIds);
  const allSchools = { id: ALL_FAMILY_SCHOOLS, name: "Todas las escuelas" };

  return (
    <PortalShell
      schoolName={school?.name ?? (schools.length === 1 ? schools[0].name : allSchools.name)}
      portalLabel="Portal de padres"
      userName={session.user.name}
      nav={BOTTOM_NAV}
      bottomNav={BOTTOM_NAV}
      schools={schools.length > 1 ? [allSchools, ...schools] : schools}
      activeSchoolId={school?.id ?? ALL_FAMILY_SCHOOLS}
      schoolSwitchAction={switchFamilySchool}
      notifications={{ href: "/padres/avisos", unread }}
    >
      {children}
    </PortalShell>
  );
}
