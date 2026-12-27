import "server-only";
import type { CourierDay, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { dueAt } from "./rules";
import { parseDealTerms } from "./terms";
import type { Result, Side } from "./types";

/** Três perguntas de sim ou não por combinado, e o histórico que elas formam. */

/** `reviewed` e `again` ficam em 0 até 3 combinados avaliados ("Novo na rede") */
export type CourierRecord = { days: number; stores: number; reviewed: number; again: number; noShows: number };
/** "Pagamentos confirmados: 11 de 12" = paid de toPay; "Desmarcou em cima da hora: 1 vez" = lateCancels */
export type StoreRecord = { days: number; paid: number; toPay: number; reviewed: number; again: number; lateCancels: number };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** por quanto tempo cada lado pode responder, contado de `reviewWindow` */
export const REVIEW_DAYS = 7;
const REVIEW_MIN = 3;
/** a falta só conta se ele não respondeu neste prazo, e por 12 meses */
export const NO_SHOW_ANSWER_H = 48;
const RECORD_MS = 365 * DAY;
/** desmarcar com menos de 3 horas é "em cima da hora" */
export const LATE_CANCEL_H = 3;

export async function saveReview(dealId: string, by: Side, i: { asAgreed: boolean; goodWork: boolean; again: boolean }, now: Date): Promise<Result> {
  const deal = await db.courierDeal.findUnique({
    where: { id: dealId },
    select: { status: true, terms: true, days: { where: { cancelledAt: null }, select: REVIEW_DAY }, reviews: { where: { by } } },
  });
  if (!deal) return { ok: false, message: "Combinado não encontrado.", code: "NOT_FOUND" };
  if (!["ACCEPTED", "DONE"].includes(deal.status) || !deal.days.length) return { ok: false, message: "Este combinado não tem o que avaliar.", code: "NOT_ALLOWED" };
  const answer = { asAgreed: i.asAgreed === true, goodWork: i.goodWork === true, again: i.again === true };
  const same = (r: typeof answer) => r.asAgreed === answer.asAgreed && r.goodWork === answer.goodWork && r.again === answer.again;
  // o mesmo toque repetido não é erro
  const saved = deal.reviews[0];
  if (saved) return same(saved) ? { ok: true } : { ok: false, message: "Você já respondeu.", code: "NOT_ALLOWED" };
  const { from, until } = reviewWindow(deal.days, deal.terms, by);
  if (now.getTime() < lastEnd(deal.days)) return { ok: false, message: "Responda depois do último dia combinado.", code: "NOT_ALLOWED" };
  if (now.getTime() < from) return { ok: false, message: "Responda depois de receber, ou quando passar o prazo do pagamento.", code: "NOT_ALLOWED" };
  if (now.getTime() > until) return { ok: false, message: `O prazo de ${REVIEW_DAYS} dias para responder acabou.`, code: "EXPIRED" };
  const { count } = await db.courierReview.createMany({ data: { dealId, by, ...answer, createdAt: now }, skipDuplicates: true });
  if (count) return { ok: true, message: "Obrigado. Sua resposta foi guardada." };
  // dois toques ao mesmo tempo: vale o que entrou primeiro
  const first = await db.courierReview.findUnique({ where: { dealId_by: { dealId, by } } });
  return first && same(first) ? { ok: true } : { ok: false, message: "Você já respondeu.", code: "NOT_ALLOWED" };
}

const lastEnd = (days: { endsAt: Date }[]) => Math.max(...days.map((d) => d.endsAt.getTime()));

const REVIEW_DAY = { endsAt: true, doorOkAt: true, dueAt: true, receivedAt: true, agreedAt: true, totalCents: true, inssCents: true } as const;
export type ReviewDay = Pick<CourierDay, keyof typeof REVIEW_DAY>;
/**
 * Quando cada lado pode responder, com os dias que não foram desmarcados: a loja, por 7 dias depois do último dia. Do
 * motoboy se pergunta "Pagou o combinado?": os 7 dias dele começam quando recebe ou quando o prazo do pagamento passa.
 */
export function reviewWindow(days: ReviewDay[], terms: Prisma.JsonValue, by: Side): { from: number; until: number } {
  const paid = (d: ReviewDay): number => {
    const nothing = !d.doorOkAt || (d.agreedAt !== null && (d.totalCents ?? 0) <= (d.inssCents ?? 0));
    if (nothing) return 0;
    const due = d.dueAt ?? fallbackDue(d.endsAt, terms);
    return Math.min(due.getTime(), d.receivedAt?.getTime() ?? Infinity);
  };
  const from = Math.max(lastEnd(days), ...(by === "COURIER" ? days.map(paid) : []));
  return { from, until: from + REVIEW_DAYS * DAY };
}
/** o dia que ninguém encerrou ainda não tem prazo gravado */
function fallbackDue(end: Date, terms: Prisma.JsonValue): Date {
  try {
    const t = parseDealTerms(terms);
    return dueAt(end, t.payWhen, t.tz);
  } catch {
    return end;
  }
}

type Reviewed = { terms: Prisma.JsonValue; days: ({ id: string } & ReviewDay)[]; reviews: { by: Side; again: boolean }[] };
const REVIEWED = {
  terms: true,
  days: { where: { cancelledAt: null }, select: { id: true, ...REVIEW_DAY } },
  reviews: { select: { by: true, again: true } },
} as const;

/** Dias com denúncia aberta: o combinado deles não conta enquanto o caso não fecha */
async function daysWithOpenCase(deals: Reviewed[]): Promise<Set<string>> {
  const dayIds = deals.flatMap((d) => d.days.map((x) => x.id));
  if (!dayIds.length) return new Set();
  const open = await db.courierCase.findMany({ where: { dayId: { in: dayIds }, status: { not: "CLOSED" } }, select: { dayId: true } });
  return new Set(open.map((c) => c.dayId!));
}

/** O que `by` respondeu, já com as regras de quando aparece: os dois responderam, ou o outro não pode mais responder; e só a partir de 3 */
function countReviews(deals: Reviewed[], by: Side, blocked: Set<string>, now: Date): { reviewed: number; again: number } {
  const seen = deals.flatMap((d) => {
    const mine = d.reviews.find((r) => r.by === by);
    if (!mine || !d.days.length || d.days.some((x) => blocked.has(x.id))) return [];
    return d.reviews.length === 2 || now.getTime() > reviewWindow(d.days, d.terms, by === "STORE" ? "COURIER" : "STORE").until ? [mine] : [];
  });
  return seen.length < REVIEW_MIN ? { reviewed: 0, again: 0 } : { reviewed: seen.length, again: seen.filter((r) => r.again).length };
}

/** Um registro para cada id pedido */
export async function courierRecord(profileIds: string[], now: Date): Promise<Map<string, CourierRecord>> {
  const ids = [...new Set(profileIds)];
  if (!ids.length) return new Map();
  const [worked, missed, deals] = await Promise.all([
    db.courierDay.findMany({ where: { profileId: { in: ids }, doorOkAt: { not: null }, cancelledAt: null }, select: { profileId: true, deal: { select: { storeId: true } } } }),
    db.courierDay.findMany({
      where: {
        profileId: { in: ids }, doorOkAt: null, cancelledAt: null, noShowReply: null,
        noShowAt: { lte: new Date(now.getTime() - NO_SHOW_ANSWER_H * HOUR), gt: new Date(now.getTime() - RECORD_MS) },
      },
      select: { profileId: true },
    }),
    db.courierDeal.findMany({ where: { profileId: { in: ids }, reviews: { some: { by: "STORE" } } }, select: { profileId: true, ...REVIEWED } }),
  ]);
  const blocked = await daysWithOpenCase(deals);
  return new Map(
    ids.map((id) => {
      const mine = worked.filter((d) => d.profileId === id);
      return [
        id,
        {
          days: mine.length,
          stores: new Set(mine.map((d) => d.deal.storeId).filter(Boolean)).size,
          ...countReviews(deals.filter((d) => d.profileId === id), "STORE", blocked, now),
          noShows: missed.filter((d) => d.profileId === id).length,
        },
      ];
    }),
  );
}

export async function storeRecord(storeId: string, now: Date): Promise<StoreRecord> {
  const [days, deals] = await Promise.all([
    db.courierDay.findMany({
      where: { deal: { storeId }, OR: [{ doorOkAt: { not: null } }, { lateFeeCents: { not: null } }, { cancelledBy: "STORE", cancelKind: "LATE" }] },
      select: {
        startsAt: true, doorOkAt: true, cancelledAt: true, cancelledBy: true, cancelKind: true, agreedAt: true, totalCents: true, lateFeeCents: true, dueAt: true, receivedAt: true, unpaidAt: true, profileId: true,
      },
    }),
    db.courierDeal.findMany({ where: { storeId, reviews: { some: { by: "COURIER" } } }, select: REVIEWED }),
  ]);
  // só entra na conta o que já venceu, já foi recebido ou tem queixa
  const toPay = days.filter((d) => {
    if (d.receivedAt || d.unpaidAt) return true;
    // excluiu a conta sem dizer nada: ninguém mais pode confirmar, e a loja não fica devendo na ficha para sempre
    if (!d.profileId) return false;
    const owed = d.agreedAt !== null || d.lateFeeCents !== null;
    return owed && (d.totalCents ?? 0) > 0 && d.dueAt !== null && d.dueAt <= now;
  });
  const lateCancels = days.filter((d) => {
    if (d.cancelledBy !== "STORE" || d.cancelKind !== "LATE" || !d.cancelledAt || d.cancelledAt.getTime() < now.getTime() - RECORD_MS) return false;
    return d.startsAt.getTime() - d.cancelledAt.getTime() < LATE_CANCEL_H * HOUR;
  });
  return {
    days: days.filter((d) => d.doorOkAt && !d.cancelledAt).length,
    paid: toPay.filter((d) => d.receivedAt).length,
    toPay: toPay.length,
    ...countReviews(deals, "COURIER", await daysWithOpenCase(deals), now),
    lateCancels: lateCancels.length,
  };
}
