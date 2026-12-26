"use server";

import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/tenant";
import { matchEventType } from "@/db/schema";
import { runLiveMatchAction } from "@/lib/live-match-actions";
import { getMatchForScorekeeper, MatchCaptureError, type MatchEventType } from "@/lib/match-events";

export async function addEventAction(formData: FormData) {
  const { user } = await requireAuth();
  const matchId = String(formData.get("matchId") ?? "");
  const type = String(formData.get("type") ?? "") as MatchEventType;
  if (!matchId || !matchEventType.enumValues.includes(type)) redirect("/");
  const match = await getMatchForScorekeeper(matchId, user.id);
  if (!match) redirect("/");
  const minute = Number(formData.get("minute"));
  const studentId = String(formData.get("studentId") ?? "").trim() || null;
  try {
    await runLiveMatchAction(match, user, { type, minute: Number.isInteger(minute) && minute > 0 && minute <= 300 ? minute : null, studentId });
  } catch (error) {
    if (!(error instanceof MatchCaptureError)) throw error;
    redirect(error.reason === "unauthorized" ? "/" : `/estadistico/${matchId}`);
  }
}

export async function deleteEventAction(formData: FormData) {
  const { user } = await requireAuth();
  const matchId = String(formData.get("matchId") ?? "");
  const eventId = String(formData.get("eventId") ?? "");
  if (!matchId || !eventId) redirect("/");
  const match = await getMatchForScorekeeper(matchId, user.id);
  if (!match) redirect("/");
  try {
    await runLiveMatchAction(match, user, { eventId });
  } catch (error) {
    if (error instanceof MatchCaptureError && error.reason === "unauthorized") redirect("/");
    throw error;
  }
}
