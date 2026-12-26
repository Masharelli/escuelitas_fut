import type { AuthorizeAdministration } from "@/lib/administration-auth";
import { recordActivity } from "@/lib/activity";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { students, schools, studentDiscounts } from "@/db/schema";
import { ADMIN_ROLES } from "@/lib/tenant";
import { tenantDb } from "@/lib/tenant-db";
import {
  notifyChargesCreated,
  markManualChargePaid,
  cancelPendingCharge,
  pesosToCents,
} from "@/lib/billing";
import { billingDate, isBillingPeriod } from "@/lib/billing-rules";
import { generateMonthlyCharges } from "@/lib/recurring-billing";

export type FormState = { error?: string; ok?: boolean; period?: string } | undefined;

async function refreshScholarships(schoolId: string, studentId?: string) {
  const today = billingDate();
  await generateMonthlyCharges(schoolId, today.slice(0, 7), today, studentId, false);
  revalidatePath("/admin/becas");
  revalidatePath("/admin/alumnos");
  revalidatePath("/admin/alumnos/[id]", "page");
  revalidatePath("/admin/finanzas");
  revalidatePath("/admin/finanzas/[studentId]", "page");
  revalidatePath("/admin/pagos");
  revalidatePath("/padres/pagos");
}


const KINDS = ["monthly", "enrollment", "event", "product"] as const;

const planSchema = z.object({
  name: z.string().min(1, "Escribe el nombre del plan"),
  kind: z.enum(KINDS),
  amount: z.string().min(1, "Escribe el monto"),
  categoryId: z.string().nullish(),
  description: z.string().max(500).nullish(),
});

export async function createPlan(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Guardar precio autorizado", formData, async () => {
  const parsed = planSchema.safeParse({
    name: formData.get("name"),
    kind: formData.get("kind"),
    amount: formData.get("amount"),
    categoryId: formData.get("categoryId"),
    description: formData.get("description"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const amountCents = pesosToCents(parsed.data.amount);
  if (amountCents === null || amountCents === 0) {
    return { error: "Monto inválido" };
  }

  const tdb = tenantDb(membership.schoolId);
  let categoryId: string | null = null;
  if (parsed.data.categoryId) {
    const cat = await tdb.categories.findById(parsed.data.categoryId);
    if (!cat) return { error: "Categoría inválida" };
    categoryId = cat.id;
  }

  const id = String(formData.get("id") ?? "");
  const existing = id ? await tdb.plans.findById(id) : null;
  if (id && !existing) return { error: "Registro no encontrado" };
  const annualRenewal = formData.get("annualRenewal") === "on";
  if (annualRenewal && parsed.data.kind !== "enrollment") {
    return { error: "La renovación anual se aplica a los planes de inscripción." };
  }
  const values = {
    name: parsed.data.name,
    kind: parsed.data.kind,
    amountCents,
    categoryId,
    description: parsed.data.description || null,
    annualRenewalStartsOn: annualRenewal ? existing?.annualRenewalStartsOn ?? billingDate() : null,
  };
  if (id) {
    await tdb.plans.updateById(id, values);
  } else {
    await tdb.plans.insert(values);
  }

  revalidatePath("/admin/cuotas");
  return { ok: true };
  });
}

export async function setPaymentSchedule(authorize: AuthorizeAdministration, _prev: FormState, formData: FormData): Promise<FormState> {
  const { membership, session } = await authorize(ADMIN_ROLES);
  if (membership.role !== "owner") redirect("/admin/pagos");
  return recordActivity(membership, session.user.name, "Configurar calendario de cuotas", formData, async () => {
    const generationDay = Number(formData.get("generationDay"));
    const rawDueDay = String(formData.get("dueDay") ?? "").trim();
    const dueDay = rawDueDay === "" ? null : Number(rawDueDay);
    if (!Number.isInteger(generationDay) || generationDay < 1 || generationDay > 28) {
      return { error: "El día de generación debe estar entre 1 y 28." };
    }
    if (dueDay !== null && (!Number.isInteger(dueDay) || dueDay < generationDay || dueDay > 28)) {
      return { error: "El vencimiento debe ser igual o posterior al día de generación y hasta el día 28." };
    }

    await db.update(schools)
      .set({ paymentGenerationDay: generationDay, paymentDueDay: dueDay })
      .where(eq(schools.id, membership.schoolId));
    await refreshScholarships(membership.schoolId);
    revalidatePath("/admin/cuotas");
    return { ok: true };
  });
}

export async function deletePlan(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Eliminar plan de cobro", formData, async () => {
  const id = String(formData.get("id") ?? "");
  if (id) {
    await tenantDb(membership.schoolId).plans.deleteById(id);
  }
  revalidatePath("/admin/cuotas");
  });
}

export async function generateCharges(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Generar cuotas mensuales", formData, async () => {
  const period = String(formData.get("period") ?? "");
  if (!isBillingPeriod(period)) {
    return { error: "Elige un mes válido" };
  }

  await generateMonthlyCharges(membership.schoolId, period);
  revalidatePath("/admin/pagos");
  revalidatePath("/admin/finanzas");
  return { ok: true, period };
  });
}

const oneOffSchema = z.object({
  kind: z.enum(["enrollment", "event", "product"]),
  name: z.string().trim().min(1, "Escribe el concepto del cobro"),
  amount: z.string().min(1, "Escribe el monto"),
  target: z.enum(["school", "category", "team", "student", "students"]),
  categoryId: z.string().nullish(),
  teamId: z.string().nullish(),
  studentId: z.string().nullish(),
  studentIds: z.array(z.string().min(1).max(160)).max(300, "Selecciona hasta 300 alumnos por cobro."),
});

export type OneOffChargePreview = {
  version: string;
  concept: string;
  audience: string;
  recipientCount: number;
  amountCents: number;
  totalCents: number;
  studentNames: string[];
};

async function resolveOneOffCharge(schoolId: string, formData: FormData) {
  const parsed = oneOffSchema.safeParse({
    kind: formData.get("kind"),
    name: formData.get("name"),
    amount: formData.get("amount"),
    target: formData.get("target"),
    categoryId: formData.get("categoryId"),
    teamId: formData.get("teamId"),
    studentId: formData.get("studentId"),
    studentIds: formData.getAll("studentIds"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const amountCents = pesosToCents(parsed.data.amount);
  if (amountCents === null || amountCents === 0) {
    return { error: "Monto inválido" };
  }

  const { target, categoryId, teamId, studentId, studentIds, name, kind } = parsed.data;
  const tdb = tenantDb(schoolId);
  const selected = target === "students" ? [...new Set(studentIds)] :
    target === "student" ? (studentId ? [studentId] : []) : null;
  if (selected?.length === 0) return { error: "Elige al menos un alumno." };
  if (target === "category" && !categoryId) return { error: "Elige una categoría." };
  if (target === "team" && !teamId) return { error: "Elige un equipo." };

  const category = target === "category" && categoryId ? await tdb.categories.findById(categoryId) : undefined;
  if (target === "category" && !category) return { error: "Categoría inválida." };
  const team = target === "team" && teamId ? await tdb.teams.findById(teamId) : undefined;
  if (target === "team" && !team) return { error: "Equipo inválido." };

  const targets = await tdb.students.findMany({
    where: and(eq(students.status, "active"),
      category ? eq(students.categoryId, category.id) : undefined,
      team ? eq(students.teamId, team.id) : undefined,
      selected ? inArray(students.id, selected) : undefined),
    columns: { id: true, firstName: true, lastName: true },
    orderBy: [asc(students.lastName), asc(students.firstName), asc(students.id)],
  });
  if (selected && targets.length !== selected.length) {
    return { error: "La selección incluye alumnos que ya no están activos o disponibles en esta escuela." };
  }
  if (targets.length === 0) {
    return { error: "No hay alumnos activos para ese destino" };
  }

  const targetIds = targets.map(({ id }) => id);
  const preview: OneOffChargePreview = {
    version: createHash("sha256").update(JSON.stringify([
      schoolId, kind, name, amountCents, target, team?.id ?? category?.id ?? null, [...targetIds].sort(),
    ])).digest("hex"),
    concept: name,
    audience: team ? `Equipo: ${team.name}` : category ? category.name : selected ? "Selección de alumnos" : "Todos los alumnos activos",
    recipientCount: targetIds.length,
    amountCents,
    totalCents: amountCents * targetIds.length,
    studentNames: selected || team ? targets.map(({ firstName, lastName }) => `${firstName} ${lastName}`) : [],
  };
  return { targetIds, kind, preview };
}

export async function previewOneOffCharge(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership } = await authorize(ADMIN_ROLES);
  const draft = await resolveOneOffCharge(membership.schoolId, formData);
  if (!draft.preview) return { error: draft.error };
  return { preview: draft.preview };
}

/** Crea un cobro único (inscripción/evento/producto) a un grupo de alumnos. */
export async function createOneOffCharge(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Crear cargo autorizado", formData, async () => {
    const draft = await resolveOneOffCharge(membership.schoolId, formData);
    if (!draft.preview) return { error: draft.error };
    const { version, concept, amountCents } = draft.preview;
    const confirmedVersion = formData.get("previewVersion");
    if (confirmedVersion !== null && version !== confirmedVersion) {
      return { error: "La vista previa ya no coincide con el cobro. Revisa los datos y vuelve a confirmarlo." };
    }

    const tdb = tenantDb(membership.schoolId);
    const created = await tdb.charges.insertManyIgnoringDuplicates(draft.targetIds.map((studentId) => ({
      studentId, planId: null, kind: draft.kind, description: concept, amountCents, periodMonth: null,
    })));
    await notifyChargesCreated(membership.schoolId, created);
    revalidatePath("/admin/pagos");
    revalidatePath("/admin/finanzas");
    return { ok: true };
  });
}

const discountSchema = z.object({
  name: z.string().min(1, "Escribe el nombre de la beca/promoción"),
  kind: z.enum(["percent", "fixed"]),
  value: z.string().min(1, "Escribe el descuento"),
});

/** Crea una beca o promoción (descuento % o monto fijo). */
export async function createDiscount(authorize: AuthorizeAdministration,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Guardar beca o promoción", formData, async () => {
  const parsed = discountSchema.safeParse({
    name: formData.get("name"),
    kind: formData.get("kind"),
    value: formData.get("value"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  let value: number | null;
  if (parsed.data.kind === "percent") {
    const n = Number(parsed.data.value);
    value = Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
    if (value === null) return { error: "El porcentaje debe ser de 1 a 100" };
  } else {
    value = pesosToCents(parsed.data.value);
    if (!value) return { error: "Monto inválido" };
  }

  const tdb = tenantDb(membership.schoolId);
  const id = String(formData.get("id") ?? "");
  const values = {
    name: parsed.data.name,
    kind: parsed.data.kind,
    value,
  };
  if (id) {
    if (!(await tdb.discounts.findById(id))) return { error: "Registro no encontrado" };
    await tdb.discounts.updateById(id, values);
    await refreshScholarships(membership.schoolId);
  } else {
    await tdb.discounts.insert(values);
    revalidatePath("/admin/becas");
  }
  return { ok: true };
  });
}

export async function deleteDiscount(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Eliminar beca o promoción", formData, async () => {
  const id = String(formData.get("id") ?? "");
  if (id) {
    await tenantDb(membership.schoolId).discounts.deleteById(id);
    await refreshScholarships(membership.schoolId);
  }
  });
}

/** Asigna una beca/promoción a uno o varios alumnos. */
export async function assignDiscount(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Otorgar beca o promoción", formData, async () => {
  const discountId = String(formData.get("discountId") ?? "");
  const studentIds = formData.getAll("studentIds").map(String).filter(Boolean);
  if (!discountId || studentIds.length === 0) return;

  const tdb = tenantDb(membership.schoolId);
  const discount = await tdb.discounts.findById(discountId);
  if (!discount?.active) return;

  // Solo alumnos de la escuela.
  const valid = await tdb.students.findMany({
    where: inArray(students.id, studentIds),
    columns: { id: true },
  });
  await tdb.studentDiscounts.insertManyIgnoringDuplicates(
    valid.map((s) => ({ discountId, studentId: s.id }))
  );
  if (valid.length) await refreshScholarships(membership.schoolId, valid.length === 1 ? valid[0].id : undefined);
  });
}

export async function unassignDiscount(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Retirar beca o promoción", formData, async () => {
  const id = String(formData.get("id") ?? "");
  if (id) {
    const [removed] = await db.delete(studentDiscounts)
      .where(and(eq(studentDiscounts.id, id), eq(studentDiscounts.schoolId, membership.schoolId)))
      .returning({ studentId: studentDiscounts.studentId });
    if (removed) await refreshScholarships(membership.schoolId, removed.studentId);
  }
  });
}

export async function markChargePaid(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(ADMIN_ROLES);
  return recordActivity(membership, session.user.name, "Registrar pago de alumno", formData, async () => {
  const id = String(formData.get("id") ?? "");
  if (id) await markManualChargePaid(membership.schoolId, id);
  revalidatePath("/admin/pagos");
  });
}

export async function cancelCharge(authorize: AuthorizeAdministration, formData: FormData) {
  const { membership, session } = await authorize(["owner"]);
  return recordActivity(membership, session.user.name, "Cancelar cargo de alumno", formData, async () => {
  const id = String(formData.get("id") ?? "");
  if (id) await cancelPendingCharge(membership.schoolId, id);
  revalidatePath("/admin/pagos");
  });
}
