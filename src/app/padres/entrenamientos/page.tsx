import { redirect } from "next/navigation";

export default function PadresEntrenamientosPage() {
  redirect("/padres/agenda?tipo=entrenamientos");
}
