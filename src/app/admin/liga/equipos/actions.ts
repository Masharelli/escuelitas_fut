"use server";

import { redirect } from "next/navigation";
import { requireInstitutionRole, type Role } from "@/lib/tenant";
import * as operations from "./operations";
import type { FormState } from "./operations";

export type { FormState } from "./operations";

async function authorizeLeague(roles: Role[]) {
  const access = await requireInstitutionRole(roles);
  if (access.membership.school.kind !== "league") redirect("/admin");
  return access;
}

export async function createLeagueTeam(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.createLeagueTeam(authorizeLeague, _prev, formData);
}

export async function deleteLeagueTeam(formData: FormData) {
  return operations.deleteLeagueTeam(authorizeLeague, formData);
}

export async function addRosterPlayer(_prev: FormState, formData: FormData): Promise<FormState> {
  return operations.addRosterPlayer(authorizeLeague, _prev, formData);
}

export async function removeRosterPlayer(formData: FormData) {
  return operations.removeRosterPlayer(authorizeLeague, formData);
}
