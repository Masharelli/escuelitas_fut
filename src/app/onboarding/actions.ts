"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { schools, memberships, users } from "@/db/schema";
import { ACTIVE_SCHOOL_COOKIE, requireAuth } from "@/lib/tenant";
import { slugify } from "@/lib/slug";

export type ActionState = { error?: string } | undefined;

const schoolSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre"),
  kind: z.literal("academy", { error: "El registro es para escuelas de fútbol." }).default("academy"),
  sport: z.literal("futbol", { error: "El registro es para escuelas de fútbol." }).default("futbol"),
});

export async function createSchool(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const session = await requireAuth();

  const parsed = schoolSchema.safeParse({
    name: formData.get("name"),
    kind: formData.get("kind") ?? "academy",
    sport: formData.get("sport") ?? "futbol",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const { name, kind, sport } = parsed.data;
  const schoolId = await db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, session.user.id)).for("update");
    const [pending] = await tx.select({ id: schools.id }).from(schools)
      .innerJoin(memberships, eq(memberships.schoolId, schools.id))
      .where(and(
        eq(memberships.userId, session.user.id),
        eq(memberships.role, "owner"),
        eq(schools.name, name),
        eq(schools.kind, kind),
        eq(schools.sport, sport),
        eq(schools.institutionSubscriptionStatus, "not_started"),
      )).limit(1);
    if (pending) return pending.id;

    const root = slugify(name) || "escuela";
    for (let suffix = 1; ; suffix += 1) {
      const slug = suffix === 1 ? root : `${root}-${suffix}`;
      const [school] = await tx.insert(schools).values({
        name,
        slug,
        kind,
        sport,
        plan: "basic",
        institutionSubscriptionStatus: "not_started",
      }).onConflictDoNothing({ target: schools.slug }).returning({ id: schools.id });
      if (!school) continue;
      await tx.insert(memberships).values({ userId: session.user.id, schoolId: school.id, role: "owner" });
      return school.id;
    }
  });
  const store = await cookies();
  store.set(ACTIVE_SCHOOL_COOKIE, schoolId, { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  redirect("/onboarding/pago");
}
