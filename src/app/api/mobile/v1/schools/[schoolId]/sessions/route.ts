import { createEvent, listEvents } from "@/lib/mobile/coach";

export const GET = listEvents("session");
export const POST = createEvent("session");
