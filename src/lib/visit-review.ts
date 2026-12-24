import "server-only";
import { randomInt } from "node:crypto";
import { db } from "./db";
import { acceptsOpenReviews, openReviewKey } from "./open-review";
import { isStaffOf, reviewableOrder, reviewFormTarget, type ReviewTarget } from "./ratings";

/**
 * Avaliação pelo QR code do balcão, para quem comprou na loja sem passar pelo app.
 *
 * O QR leva um código secreto da loja: sem ele ninguém avalia de longe. Vale uma avaliação por conta
 * em cada loja (escanear de novo muda a mesma), ela aparece marcada como "Avaliou na loja" e não dá
 * selo do cartão. Se o código vazar, o lojista troca e os cartazes antigos param de valer.
 */

// sem 0/o, 1/l/i: se um dia alguém precisar ditar o código, não confunde
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const newReviewCode = () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

/** avaliações novas pelo QR por loja e por internet em 24 h: folga para o Wi-Fi do balcão, trava para quem cria contas em série */
export const VISIT_REVIEWS_PER_IP = 15;

/** o mesmo para a avaliação sem QR nas lojas de serviço: menor, porque não há código que prove a visita */
export const OPEN_REVIEWS_PER_IP = 5;

export const visitKey = (storeId: string, userId: string) => `${storeId}:${userId}`;

/** Código da loja (cria na primeira vez; duas telas abertas juntas ficam com o mesmo) */
export async function ensureReviewCode(storeId: string): Promise<string> {
  await db.store.updateMany({ where: { id: storeId, reviewCode: null }, data: { reviewCode: newReviewCode() } });
  return (await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { reviewCode: true } })).reviewCode!;
}

export async function rotateReviewCode(storeId: string): Promise<string> {
  const reviewCode = newReviewCode();
  await db.store.update({ where: { id: storeId }, data: { reviewCode } });
  return reviewCode;
}

const isCode = (code: unknown): code is string => typeof code === "string" && /^[a-z0-9]{10}$/.test(code);

/** Loja dona do código, para o endereço curto do cartaz (/a/<código>); null se o código foi trocado */
export async function storeSlugByReviewCode(code: unknown): Promise<string | null> {
  if (!isCode(code)) return null;
  return (await db.store.findUnique({ where: { reviewCode: code }, select: { slug: true } }))?.slug ?? null;
}

/** O código lido no QR é o da loja agora? */
export async function reviewCodeOk(storeId: string, code: unknown): Promise<boolean> {
  if (!isCode(code)) return false;
  return (await db.store.count({ where: { id: storeId, reviewCode: code } })) > 0;
}

export type VisitTarget = ReviewTarget | { kind: "visit"; code: string } | { kind: "blocked"; why: "code" | "staff" | "removed" };

const RECENT_MS = 24 * 60 * 60 * 1000;

/**
 * A conta pode gravar uma avaliação NOVA pelo QR? Quem teve avaliação desta loja tirada do ar não volta
 * por aqui, e a compra que acabou de ser avaliada pelo pedido não ganha uma segunda nota.
 */
export async function newVisitBlock(userId: string, storeId: string): Promise<"removed" | "recent" | null> {
  if (await db.review.count({ where: { userId, storeId, hiddenAt: { not: null } } })) return "removed";
  const since = new Date(Date.now() - RECENT_MS);
  return (await db.review.count({ where: { userId, storeId, visitKey: null, createdAt: { gte: since } } })) ? "recent" : null;
}

/**
 * O que esta conta faz ao escanear o QR: avaliar a visita, avaliar o pedido do app que acabou de
 * retirar (é a mesma compra), mudar o que já avaliou ou nada.
 */
export async function visitReviewTarget(userId: string, storeId: string, code: string): Promise<VisitTarget> {
  if (!(await reviewCodeOk(storeId, code))) return { kind: "blocked", why: "code" };
  const store = await db.store.findUnique({ where: { id: storeId }, select: { ownerId: true } });
  if (store?.ownerId === userId || (await isStaffOf(userId, storeId))) return { kind: "blocked", why: "staff" };

  const since = new Date(Date.now() - RECENT_MS);
  const [order, recent, visit] = await Promise.all([
    reviewableOrder(userId, storeId),
    db.review.findFirst({ where: { userId, storeId, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, select: { id: true, hiddenAt: true } }),
    db.review.findFirst({ where: { visitKey: { in: [visitKey(storeId, userId), openReviewKey(storeId, userId)] } }, select: { id: true, hiddenAt: true } }),
  ]);
  if (order && order.doneAt >= since) return { kind: "new", orderId: order.id, number: order.number, doneAt: order.doneAt, tz: order.tz };
  // já avaliou hoje (pelo pedido ou pelo QR) ou já tinha avaliado pelo QR: muda a mesma
  const mine = recent ?? visit;
  if (!mine) return (await newVisitBlock(userId, storeId)) === "removed" ? { kind: "blocked", why: "removed" } : { kind: "visit", code };
  if (mine.hiddenAt) return { kind: "blocked", why: "removed" };
  return (await reviewFormTarget(userId, storeId, null, mine.id)) ?? { kind: "blocked", why: "removed" };
}

/**
 * Loja de serviço (barbearia, salão...): quem tem conta avalia direto na página da loja, sem pedido.
 * Só a primeira nota; depois a pessoa muda a que já deu. Null: outro tipo de loja, dono, equipe ou
 * quem já avaliou (mesmo que a nota tenha sido tirada do ar).
 */
export async function openReviewTarget(
  userId: string,
  store: { id: string; ownerId: string; offersServices: boolean; category: { slug: string } | null },
): Promise<{ kind: "open" } | null> {
  if (!acceptsOpenReviews(store) || store.ownerId === userId) return null;
  const [staff, reviewed] = await Promise.all([isStaffOf(userId, store.id), db.review.count({ where: { userId, storeId: store.id } })]);
  return staff || reviewed ? null : { kind: "open" };
}
