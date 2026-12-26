import { getFamilyAgenda } from "@/app/padres/agenda/data";
import { getFamilyHomeAgenda } from "@/app/padres/home-data";
import { db } from "@/db";
import { autopay } from "@/db/schema";
import { inArray } from "drizzle-orm";
import { acceptsFamilyPayments, summarizeAutopay } from "@/lib/family-payments";
import { mobileModuleEnabled } from "@/lib/mobile/module-access";
import {
  activeDiscountsByStudent,
  getMyChildrenCharges,
  isOverdue,
  periodLabel,
  scholarshipLabel,
} from "@/lib/billing";
import { billingDate } from "@/lib/billing-rules";
import { schoolNow } from "@/lib/calendar";
import {
  rankTournamentStandings,
  TOURNAMENT_FORMAT_LABELS,
} from "@/lib/competition";
import { getMyChild } from "@/lib/guardians";
import { formatStartsAtLocal, SCHOOL_TIME_ZONE } from "@/lib/mobile/family-agenda";
import { requireFamilyScope } from "@/lib/mobile/family-scope";
import { MobileApiError } from "@/lib/mobile/http";
import { getMyNotifications, getUnreadCount } from "@/lib/notifications";
import { getStudentStats } from "@/lib/stats";

type Child = Awaited<ReturnType<typeof requireFamilyScope>>["children"][number];
type Charge = Awaited<ReturnType<typeof getMyChildrenCharges>>[number];

// ponytail: historial acotado a los 100 pagos más recientes; paginar por cursor si una familia lo rebasa.
const CHARGE_HISTORY_LIMIT = 100;

function childSummary(child: Child) {
  return {
    id: child.id,
    schoolId: child.schoolId,
    schoolName: child.tenant.name,
    firstName: child.firstName,
    lastName: child.lastName,
    categoryName: child.category?.name ?? null,
    teamName: child.team?.name ?? null,
    // Solo Storage privado: las rutas locales de desarrollo no pasan por autorización.
    photoFilename: child.photoUrl?.match(/^\/api\/images\/([\w.-]+)$/)?.[1] ?? null,
  };
}

function chargeEntry(charge: Charge, schoolNames: Map<string, string>) {
  return {
    id: charge.id,
    studentId: charge.studentId,
    childName: `${charge.student.firstName} ${charge.student.lastName}`,
    schoolId: charge.schoolId,
    schoolName: schoolNames.get(charge.schoolId) ?? "",
    description: charge.description,
    period: charge.periodMonth ? periodLabel(charge.periodMonth) : null,
    amountCents: charge.amountCents,
    currency: charge.currency,
    dueDate: charge.dueDate,
    status: charge.status,
    overdue: isOverdue(charge),
    checkoutStarted: charge.status === "pending" && !!(charge.stripeCheckoutId || charge.stripePaymentIntentId),
    paidOn:
      charge.status === "paid" && charge.paidAt ? billingDate(charge.paidAt) : null,
  };
}

const schoolNamesOf = (children: Child[]) =>
  new Map(children.map((child) => [child.schoolId, child.tenant.name]));

export async function getMobileFamilyHome(userId: string, schoolId: string) {
  const { children, targetSchoolIds } = await requireFamilyScope(userId, schoolId);
  const [charges, agenda, unreadNotifications] = await Promise.all([
    getMyChildrenCharges(userId, {
      nextPending: true,
      schoolId: schoolId === "all" ? undefined : schoolId,
    }),
    getFamilyHomeAgenda(children, schoolNow()),
    getUnreadCount(userId, targetSchoolIds),
  ]);
  const childrenById = new Map(children.map((child) => [child.id, child]));
  const callupChild = agenda.callup && childrenById.get(agenda.callup.studentId);

  return {
    children: children.map(childSummary),
    nextCharge: charges[0] ? chargeEntry(charges[0], schoolNamesOf(children)) : null,
    pendingCallup:
      agenda.callup && callupChild
        ? {
            callupId: agenda.callup.id,
            matchId: agenda.callup.matchId,
            schoolId: agenda.callup.schoolId,
            childName: callupChild.firstName,
            teamName: callupChild.team?.name ?? null,
            opponentName: agenda.callup.opponent,
            startsAtLocal: formatStartsAtLocal(agenda.callup.kickoff),
            timeZone: SCHOOL_TIME_ZONE,
          }
        : null,
    upcoming: agenda.events.map((event) => {
      const participants = children.filter((child) => child.teamId === event.teamId);
      return {
        id: event.id,
        kindLabel: event.kind,
        title: event.title,
        startsAtLocal: formatStartsAtLocal(event.date),
        timeZone: SCHOOL_TIME_ZONE,
        location: event.location ?? null,
        teamName: participants[0]?.team?.name ?? null,
        childNames: participants.map((child) => child.firstName),
      };
    }),
    unreadNotifications,
  };
}

/**
 * Ficha del hijo. Omite a propósito CURP, domicilio y notas internas: la web los
 * muestra, pero no hacen falta en el teléfono.
 */
export async function getMobileChild(userId: string, studentId: string) {
  const child = await getMyChild(userId, studentId);
  if (!child) throw new MobileApiError(404, "NOT_FOUND", "Recurso no disponible.");

  const [stats, discounts] = await Promise.all([
    getStudentStats(child.schoolId, child.id),
    activeDiscountsByStudent(child.schoolId, child.id),
  ]);
  return {
    ...childSummary(child),
    birthDate: child.birthDate,
    enrolledOn: child.enrolledOn,
    position: child.position,
    dominantFoot: child.dominantFoot,
    jerseySize: child.jerseySize,
    bloodType: child.bloodType,
    allergies: child.allergies,
    emergencyName: child.emergencyName,
    emergencyPhone: child.emergencyPhone,
    scholarships: (discounts.get(child.id) ?? []).map(scholarshipLabel),
    stats,
  };
}

export async function getMobileCharges(userId: string, schoolId: string) {
  const { children } = await requireFamilyScope(userId, schoolId);
  const [charges, setups] = await Promise.all([
    getMyChildrenCharges(userId, {
      schoolId: schoolId === "all" ? undefined : schoolId,
    }),
    db.query.autopay.findMany({
      where: inArray(autopay.studentId, children.map((child) => child.id)),
      columns: { studentId: true, schoolId: true, userId: true, status: true },
    }),
  ]);
  const names = schoolNamesOf(children);
  const outstanding = (charge: Charge) =>
    charge.status === "pending" && charge.amountCents > 0;

  const pending = charges
    .filter(outstanding)
    .sort(
      (a, b) =>
        (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
        a.createdAt.getTime() - b.createdAt.getTime() ||
        a.id.localeCompare(b.id)
    );
  const totals = new Map<string, number>();
  for (const charge of pending) {
    totals.set(charge.currency, (totals.get(charge.currency) ?? 0) + charge.amountCents);
  }
  const schools = new Map(children.map((child) => [child.schoolId, child.tenant]));

  return {
    pending: pending.map((charge) => chargeEntry(charge, names)),
    history: charges
      .filter((charge) => !outstanding(charge))
      .slice(0, CHARGE_HISTORY_LIMIT)
      .map((charge) => chargeEntry(charge, names)),
    totals: [...totals].map(([currency, amountCents]) => ({ currency, amountCents })),
    schools: [...schools].map(([id, school]) => ({
      id,
      name: school.name,
      phone: school.phone?.trim() || null,
      email: school.email?.trim() || null,
      onlinePayments: mobileModuleEnabled("family-payments", id) && acceptsFamilyPayments(school),
    })),
    autopay: children.flatMap((child) => {
      const setup = setups.find((item) => item.studentId === child.id && item.schoolId === child.schoolId);
      const summary = summarizeAutopay(userId, child, child.tenant, setup);
      const onlinePayments = mobileModuleEnabled("family-payments", child.schoolId) && summary.onlinePayments;
      if (!onlinePayments && summary.status === "off") return [];
      return [{ ...summary, onlinePayments, childName: `${child.firstName} ${child.lastName}`, active: summary.status === "active" }];
    }),
  };
}

export async function getMobileStandings(userId: string, schoolId: string) {
  const { children, targetSchoolIds } = await requireFamilyScope(userId, schoolId);
  const { competitions } = await getFamilyAgenda(children, "partidos", {
    schoolIds: targetSchoolIds,
  });
  return {
    competitions: competitions
      .filter((competition) => competition.standings.length > 0)
      .map((competition) => ({
        id: competition.id,
        name: competition.name,
        formatLabel: TOURNAMENT_FORMAT_LABELS[competition.format] ?? competition.format,
        rows: rankTournamentStandings(competition.standings).map((row) => ({
          teamName: row.teamName,
          isOurs: row.isOurs,
          won: row.won,
          drawn: row.drawn,
          lost: row.lost,
          goalDifference: row.gd,
          points: row.pts,
        })),
      })),
  };
}

export async function getMobileNotifications(userId: string, schoolId: string) {
  const { targetSchoolIds } = await requireFamilyScope(userId, schoolId);
  return getMobileNoticeScope(userId, targetSchoolIds);
}

export async function getMobileNoticeScope(userId: string, targetSchoolIds: string[]) {
  // ponytail: los 40 avisos recientes, igual que la web; paginar cuando la web lo haga.
  const [items, unreadCount] = await Promise.all([
    getMyNotifications(userId, 40, targetSchoolIds),
    getUnreadCount(userId, targetSchoolIds),
  ]);
  return {
    unreadCount,
    items: items.map((item) => ({
      id: item.id,
      schoolId: item.schoolId,
      type: item.type,
      title: item.title,
      body: item.body,
      link: item.link,
      createdAt: item.createdAt.toISOString(),
      read: item.readAt !== null,
    })),
  };
}
