import { createEvent, listEvents } from "@/lib/mobile/coach";

export const GET = listEvents("match");
export const POST = createEvent("match");
