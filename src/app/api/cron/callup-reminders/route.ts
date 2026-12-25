import { sendPendingCallupReminders } from "@/lib/callup-reminders";
import { isAuthorizedCron } from "@/lib/cron-auth";

export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return new Response("No autorizado", { status: 401 });
  }

  const reminders = await sendPendingCallupReminders();
  return Response.json({ reminders });
}
