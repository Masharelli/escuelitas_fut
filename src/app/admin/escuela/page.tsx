import { requireInstitutionRole, OWNER_ROLES } from "@/lib/tenant";
import { EscuelaForm } from "./escuela-form";

export default async function EscuelaPage() {
  const { membership } = await requireInstitutionRole(OWNER_ROLES);
  const { school } = membership;
  const { name, logoUrl, description, phone, email, address, city, primaryColor } = school;
  return (
    <EscuelaForm
      key={school.id}
      school={{ name, logoUrl, description, phone, email, address, city, primaryColor }}
    />
  );
}
