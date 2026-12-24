import { redirect } from "next/navigation";

export default function PadresPartidosPage() {
  redirect("/padres/agenda?tipo=partidos");
}
