import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { visibleStoreWhere } from "./billing";
import { MAX_MONEY_CENTS } from "./format";
import { acceptingNow } from "./order-pause";
import { hashOrderToken, phoneField, tokenMatches } from "./orders";
import {
  acceptsQuotes,
  OPEN_QUOTE_STATUS,
  QUOTE_ANSWER_MAX,
  QUOTE_PHOTOS_MAX,
  QUOTE_REASON_MAX,
  QUOTE_TERM_MAX,
  QUOTE_TEXT_MAX,
  QUOTE_TEXT_MIN,
  QUOTE_WISH_MAX,
  type BoardQuote,
  type QuoteSnapshot,
  type QuoteStatus,
} from "./quote";
import { rateLimit, waitText } from "./rate-limit";
import { worksAtDesk } from "./staff";
import { prepareImage, sniffImageType, UploadError } from "./storage";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_BIG } from "./upload-limits";
import { storeKindOf } from "./verticals";

/** Pedido de orçamento (regras e textos em quote.ts; avisos em quote-notify.ts). */

/** erro cuja mensagem pode ir para a tela */
export class QuoteError extends Error {}

/** Outra pessoa da loja respondeu antes; `answeredAt` é o da resposta que está valendo */
export class QuoteConflict extends QuoteError {
  constructor(readonly answeredAt: string | null) {
    super("Alguém da loja já respondeu este orçamento. Confira a resposta antes de mandar a sua.");
  }
}

const line = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max));

export const quoteInputSchema = z.object({
  storeId: z.string().min(1).max(40),
  idemKey: z.string().min(16).max(64).regex(/^[\w-]+$/),
  text: z
    .string()
    .trim()
    .min(QUOTE_TEXT_MIN, "Conte o que você precisa.")
    .max(QUOTE_TEXT_MAX, `Resuma em até ${QUOTE_TEXT_MAX} letras.`),
  wishDate: line(QUOTE_WISH_MAX).default(""),
  name: z.string().trim().min(2, "Informe seu nome.").max(80),
  phone: phoneField,
});
export type QuoteInput = z.infer<typeof quoteInputSchema>;

const cents = z.number().int().min(1, "Informe um valor maior que zero.").max(MAX_MONEY_CENTS, "Valor alto demais.").nullable();
export const quoteAnswerSchema = z
  .object({ priceMin: cents, priceMax: cents, term: line(QUOTE_TERM_MAX), answer: z.string().trim().max(QUOTE_ANSWER_MAX, `Use até ${QUOTE_ANSWER_MAX} letras no recado.`) })
  .refine((a) => a.priceMin != null || a.priceMax == null, { path: ["priceMin"], message: "Informe o preço inicial da faixa." })
  .refine((a) => a.priceMin == null || a.priceMax == null || a.priceMax >= a.priceMin, { path: ["priceMax"], message: "O segundo preço precisa ser maior que o primeiro." })
  .refine((a) => a.priceMin != null || a.answer.length >= 2, { path: ["priceMin"], message: "Informe o preço ou escreva um recado." });
export type QuoteAnswer = z.infer<typeof quoteAnswerSchema>;

/** Segredo do link do cliente, como em orderToken, com prefixo próprio (a mesma chave não abre um pedido) */
export const quoteToken = (idemKey: string) =>
  createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`quote-link:${idemKey}`).digest("base64url").slice(0, 24);

const DAY = 86_400;
/** por hora, por pessoa (conta ou IP). Sem IP confiável todos dividem a mesma chave: teto maior */
const PER_PERSON = 10;
const PER_PERSON_SHARED = 60;
/** por hora, por IP, só para quem tem conta: criar contas novas não multiplica o limite. Internet móvel divide o IP */
const PER_IP = 30;
const PER_PHONE_DAY = 5;
const PER_STORE_DAY = 100;
const PHOTOS_STORE_DAY = 150;
const PHOTOS_DAY = 1000;
/** respostas, correções e recusas por hora: cada uma avisa o cliente */
const ANSWERS_PER_QUOTE = 10;
const ANSWERS_PER_STORE = 200;

async function limit(key: string, max: number, windowSec: number, weight = 1) {
  const r = await rateLimit(key, max, windowSec, weight);
  if (!r.ok) throw new QuoteError(`Muitos pedidos de orçamento seguidos. Tente de novo ${waitText(r.retryAfterSec)} ou chame a loja no WhatsApp.`);
}

/** A loja recebe pedido de orçamento agora? Conferido no banco: a página pode estar aberta há horas */
async function openStore(storeId: string) {
  const s = await db.store.findFirst({
    where: { AND: [await visibleStoreWhere(), { id: storeId }] },
    select: {
      id: true,
      offersServices: true,
      serviceKind: true,
      trade: true,
      name: true,
      categoryOther: true,
      extraCategoryId: true,
      catalogOnRequest: true,
      sellsVehicles: true,
      acceptingOrders: true,
      pausedUntil: true,
      category: { select: { slug: true } },
      products: { where: { available: true }, select: { priceType: true } },
      _count: { select: { products: true } },
    },
  });
  if (!s) throw new QuoteError("Esta loja não está disponível agora.");
  const extra = s.extraCategoryId ? await db.category.findUnique({ where: { id: s.extraCategoryId }, select: { slug: true } }) : null;
  const ok = acceptsQuotes({
    trade: s.trade,
    name: s.name,
    categoryOther: s.categoryOther,
    kind: storeKindOf({ categorySlug: s.category.slug, offersServices: s.offersServices }),
    categorySlug: s.category.slug,
    extraCategorySlug: extra?.slug ?? null,
    serviceKind: s.serviceKind,
    catalogOnRequest: s.catalogOnRequest,
    sellsVehicles: s.sellsVehicles,
    priceTypes: s.products.map((p) => p.priceType),
    hasProducts: s._count.products > 0,
  });
  if (!ok) throw new QuoteError("Esta loja não recebe pedido de orçamento pelo app. Atualize a página.");
  if (!acceptingNow(s)) throw new QuoteError("A loja pausou os pedidos pelo app por enquanto.");
}

async function readPhotos(files: File[]) {
  const out: { type: string; size: number; data: Uint8Array<ArrayBuffer>; sortOrder: number }[] = [];
  // uma por vez: três fotos grandes abertas juntas pesam na memória
  for (const [sortOrder, f] of files.entries()) {
    const raw = new Uint8Array(await f.arrayBuffer());
    if (sniffImageType(raw) === "image/gif") throw new QuoteError("Envie a foto em JPG, PNG ou WEBP.");
    try {
      const { bytes, type } = await prepareImage(raw);
      out.push({ type, size: bytes.length, data: new Uint8Array(bytes), sortOrder });
    } catch (e) {
      if (e instanceof UploadError) throw new QuoteError(e.message);
      throw e;
    }
  }
  return out;
}

/** linked: o orçamento gravado está ligado a uma conta */
export type CreatedQuote = { id: string; token: string; created: boolean; linked: boolean };

/** `who`: conta ("u:<id>") ou aparelho ("ip:<ip>") para o limite de envios; `ip`: conta junto quando há login */
export async function createQuote(input: QuoteInput, files: File[], userId: string | null, who: string, ip?: string): Promise<CreatedQuote> {
  const token = quoteToken(input.idemKey);
  const before = async (): Promise<CreatedQuote | null> => {
    const q = await db.quote.findUnique({ where: { idemKey: input.idemKey }, select: { id: true, userId: true, storeId: true } });
    if (!q) return null;
    // a chave nasce no aparelho: de outra conta ou de outra loja não é o mesmo envio
    if (q.storeId !== input.storeId || (q.userId !== null && q.userId !== userId)) throw new QuoteError("Pedido inválido. Atualize a página e tente de novo.");
    // enviou sem conta, entrou e enviou de novo: o orçamento passa a ser da conta
    if (userId && q.userId === null) {
      const r = await db.quote.updateMany({ where: { id: q.id, userId: null }, data: { userId } });
      // outra conta ligou no mesmo instante: confere de novo
      if (!r.count) return before();
    }
    return { id: q.id, token, created: false, linked: q.userId !== null || userId !== null };
  };
  // reenvio por internet ruim: devolve o mesmo, sem gastar o limite
  const same = await before();
  if (same) return same;

  if (files.length > QUOTE_PHOTOS_MAX) throw new QuoteError(`Envie até ${QUOTE_PHOTOS_MAX} fotos.`);
  if (files.some((f) => f.size > MAX_UPLOAD_BYTES)) throw new QuoteError(UPLOAD_TOO_BIG);
  await openStore(input.storeId);
  await limit(`quote:${who}`, who === "ip:local" ? PER_PERSON_SHARED : PER_PERSON, 3600);
  if (userId && ip) await limit(`quote:net:${ip}`, ip === "local" ? PER_PERSON_SHARED : PER_IP, 3600);
  // as fotos são conferidas antes dos limites que valem para todos: envio inválido não fecha a loja para os outros
  const photos = await readPhotos(files);
  await limit(`quote:phone:${input.storeId}:${input.phone}`, PER_PHONE_DAY, DAY);
  await limit(`quote:store:${input.storeId}`, PER_STORE_DAY, DAY);
  if (
    files.length &&
    !((await rateLimit(`quote-photo:store:${input.storeId}`, PHOTOS_STORE_DAY, DAY, files.length)).ok && (await rateLimit("quote-photo:day", PHOTOS_DAY, DAY, files.length)).ok)
  )
    throw new QuoteError("Não estamos recebendo fotos agora. Envie sem foto e mostre pelo WhatsApp.");

  try {
    const q = await db.quote.create({
      data: {
        storeId: input.storeId,
        userId,
        text: input.text,
        wishDate: input.wishDate,
        customerName: input.name,
        customerPhone: input.phone,
        tokenHash: hashOrderToken(token),
        idemKey: input.idemKey,
        photos: { create: photos },
      },
      select: { id: true },
    });
    return { id: q.id, token, created: true, linked: userId !== null };
  } catch (e) {
    // dois envios juntos com a mesma chave: o segundo devolve o primeiro
    const first = (e as { code?: unknown })?.code === "P2002" ? await before() : null;
    if (first) return first;
    throw e;
  }
}

/* ------------------------------ cliente ------------------------------ */

const snapshotSelect = {
  status: true,
  priceMin: true,
  priceMax: true,
  term: true,
  answer: true,
  reason: true,
  answeredAt: true,
  decidedAt: true,
  updatedAt: true,
} satisfies Prisma.QuoteSelect;

const photoIds = { orderBy: { sortOrder: "asc" }, select: { id: true } } satisfies Prisma.Quote$photosArgs;

export function quoteSnapshot(q: Prisma.QuoteGetPayload<{ select: typeof snapshotSelect }>): QuoteSnapshot {
  return {
    status: q.status,
    priceMin: q.priceMin,
    priceMax: q.priceMax,
    term: q.term,
    answer: q.answer,
    reason: q.reason,
    answeredAt: q.answeredAt?.toISOString() ?? null,
    decidedAt: q.decidedAt?.toISOString() ?? null,
    updatedAt: q.updatedAt.toISOString(),
  };
}

const validId = (id: unknown): id is string => typeof id === "string" && /^[\w-]{1,40}$/.test(id);

type Access = { userId: string | null; tokenHash: string };
const isCustomer = (q: Access, token: string | null | undefined, viewerId: string | null) =>
  (!!viewerId && q.userId === viewerId) || tokenMatches(q.tokenHash, token);

/** Orçamento para quem pediu (conta ou link com segredo). Não depende da loja estar no ar. Nunca devolve o segredo. */
export async function getTrackedQuote(id: string, token: string | null | undefined, viewerId: string | null) {
  if (!validId(id)) return null;
  const q = await db.quote.findUnique({
    where: { id },
    select: {
      ...snapshotSelect,
      id: true,
      userId: true,
      tokenHash: true,
      text: true,
      wishDate: true,
      customerName: true,
      createdAt: true,
      photos: photoIds,
      store: { select: { slug: true, name: true, logoUrl: true, brandColor: true, state: true, whatsapp: true, phone: true, deletedAt: true } },
    },
  });
  if (!q || !isCustomer(q, token, viewerId)) return null;
  const { tokenHash: _t, userId, store, ...rest } = q;
  void _t;
  const { deletedAt, ...shop } = store;
  return { ...rest, hasAccount: userId !== null, store: shop, storeGone: deletedAt !== null };
}
export type TrackedQuote = NonNullable<Awaited<ReturnType<typeof getTrackedQuote>>>;

/** Orçamentos da conta, do mais novo para o mais antigo */
export const listMyQuotes = (userId: string) =>
  db.quote.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, status: true, text: true, priceMin: true, priceMax: true, createdAt: true, store: { select: { name: true, logoUrl: true, brandColor: true, state: true } } },
  });

async function customerQuote(id: string, token: string | null, viewerId: string | null) {
  const q = validId(id) ? await db.quote.findUnique({ where: { id }, select: { id: true, userId: true, tokenHash: true, status: true } }) : null;
  if (!q || !isCustomer(q, token, viewerId)) throw new QuoteError("Orçamento não encontrado.");
  return q;
}

/** Aceita ou recusa a resposta que estava na tela (`seenAnsweredAt`): preço corrigido no meio do caminho pede de novo */
export async function decideQuote(
  id: string,
  token: string | null,
  viewerId: string | null,
  decision: "ACCEPTED" | "DECLINED",
  seenAnsweredAt: string,
): Promise<{ changed: boolean }> {
  const q = await customerQuote(id, token, viewerId);
  if (q.status === decision) return { changed: false };
  const seen = new Date(seenAnsweredAt);
  if (Number.isNaN(seen.getTime())) throw new QuoteError("Atualize a página e tente de novo.");
  const r = await db.quote.updateMany({ where: { id: q.id, status: "ANSWERED", answeredAt: seen }, data: { status: decision, decidedAt: new Date() } });
  if (r.count) return { changed: true };
  const now = await db.quote.findUnique({ where: { id: q.id }, select: { status: true } });
  if (now?.status === decision) return { changed: false };
  throw new QuoteError(now?.status === "ANSWERED" ? "A resposta da loja mudou. Confira o novo valor e escolha de novo." : "Este orçamento já foi encerrado.");
}

/** O cliente desiste antes de a loja responder */
export async function cancelQuote(id: string, token: string | null, viewerId: string | null): Promise<{ changed: boolean }> {
  const q = await customerQuote(id, token, viewerId);
  if (q.status === "CANCELLED") return { changed: false };
  const r = await db.quote.updateMany({ where: { id: q.id, status: "NEW" }, data: { status: "CANCELLED", decidedAt: new Date() } });
  if (!r.count) throw new QuoteError("A loja acabou de responder. Veja a resposta.");
  return { changed: true };
}

/** hasAccount: o orçamento é de uma conta (o aviso sai do aparelho quando ela sair; ver push-device.ts) */
export async function watchQuote(id: string, token: string | null, viewerId: string | null, sub: { endpoint: string; p256dh: string; auth: string }): Promise<{ hasAccount: boolean }> {
  const q = await customerQuote(id, token, viewerId);
  if (!OPEN_QUOTE_STATUS.includes(q.status)) throw new QuoteError("Este orçamento já foi encerrado.");
  await db.quoteWatch.upsert({
    where: { quoteId_endpoint: { quoteId: q.id, endpoint: sub.endpoint } },
    update: { p256dh: sub.p256dh, auth: sub.auth },
    create: { quoteId: q.id, ...sub },
  });
  const extra = await db.quoteWatch.findMany({ where: { quoteId: q.id }, orderBy: { createdAt: "desc" }, skip: 5, select: { id: true } });
  if (extra.length) await db.quoteWatch.deleteMany({ where: { id: { in: extra.map((e) => e.id) } } });
  return { hasAccount: q.userId !== null };
}
export const isWatchingQuote = (quoteId: string, endpoint: string) => db.quoteWatch.count({ where: { quoteId, endpoint } }).then((n) => n > 0);
export const unwatchQuote = (quoteId: string, endpoint: string) => db.quoteWatch.deleteMany({ where: { quoteId, endpoint } });

/** Bytes da foto, só para quem pediu e para quem atende na loja. O resto recebe null (404), sem dizer que existe */
export async function readQuotePhoto(quoteId: string, photoId: string, token: string | null, viewerId: string | null) {
  if (!validId(quoteId) || !validId(photoId)) return null;
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { userId: true, tokenHash: true, storeId: true } });
  if (!q || !(isCustomer(q, token, viewerId) || (viewerId && (await worksAtDesk(viewerId, q.storeId))))) return null;
  return db.quotePhoto.findFirst({ where: { id: photoId, quoteId }, select: { type: true, data: true } });
}

/* ------------------------------ loja ------------------------------ */

const boardSelect = { ...snapshotSelect, id: true, text: true, wishDate: true, customerName: true, customerPhone: true, createdAt: true, photos: photoIds } satisfies Prisma.QuoteSelect;

/** Orçamentos da loja: os que esperam resposta primeiro (o mais antigo na frente), depois os outros do mais novo ao mais antigo */
export async function getStoreQuotes(storeId: string): Promise<BoardQuote[]> {
  const latest = (status: QuoteStatus[], take: number) =>
    db.quote.findMany({ where: { storeId, status: { in: status } }, orderBy: { updatedAt: "desc" }, take, select: boardSelect });
  // cada grupo com o seu limite: muitos encerrados não empurram para fora da lista um que ainda está em andamento
  const [waiting, answered, accepted, closed] = await Promise.all([
    db.quote.findMany({ where: { storeId, status: "NEW" }, orderBy: { createdAt: "asc" }, take: 100, select: boardSelect }),
    latest(["ANSWERED"], 100),
    latest(["ACCEPTED"], 60),
    latest(["DECLINED", "REFUSED", "CANCELLED"], 40),
  ]);
  return [...waiting, ...answered, ...accepted, ...closed].map((q) => ({
    ...quoteSnapshot(q),
    id: q.id,
    text: q.text,
    wishDate: q.wishDate,
    customerName: q.customerName,
    customerPhone: q.customerPhone,
    createdAt: q.createdAt.toISOString(),
    photos: q.photos,
  }));
}

export const countNewQuotes = (storeId: string) => db.quote.count({ where: { storeId, status: "NEW" } });

const MOVED = "Este orçamento mudou enquanto você olhava. Atualize a página.";

/** Grava só se a resposta que está valendo ainda é a que estava na tela (`seen`; null = sem resposta) */
async function changeOpen(storeId: string, id: string, seen: string | null, data: Prisma.QuoteUpdateManyMutationInput) {
  const answeredAt = seen === null ? null : new Date(seen);
  if (answeredAt && Number.isNaN(answeredAt.getTime())) throw new QuoteError("Atualize a página e tente de novo.");
  for (const [key, max] of [[`quote-answer:${id}`, ANSWERS_PER_QUOTE], [`quote-answer:store:${storeId}`, ANSWERS_PER_STORE]] as const) {
    const l = await rateLimit(key, max, 3600);
    if (!l.ok) throw new QuoteError(`Muitas respostas seguidas. Tente de novo ${waitText(l.retryAfterSec)}.`);
  }
  const r = await db.quote.updateMany({ where: { id, storeId, status: { in: OPEN_QUOTE_STATUS }, answeredAt }, data });
  if (r.count) return;
  const now = await db.quote.findFirst({ where: { id, storeId, status: { in: OPEN_QUOTE_STATUS } }, select: { answeredAt: true } });
  throw now ? new QuoteConflict(now.answeredAt?.toISOString() ?? null) : new QuoteError(MOVED);
}

/** Responde, ou corrige a resposta enquanto o cliente não decidiu */
export async function answerQuote(storeId: string, id: string, a: QuoteAnswer, seen: string | null) {
  await changeOpen(storeId, id, seen, { ...a, priceMax: a.priceMax === a.priceMin ? null : a.priceMax, status: "ANSWERED", answeredAt: new Date() });
}

export async function refuseQuote(storeId: string, id: string, reason: string, seen: string | null) {
  await changeOpen(storeId, id, seen, { status: "REFUSED", reason: reason.trim().slice(0, QUOTE_REASON_MAX), decidedAt: new Date() });
}

/** Apaga um orçamento encerrado, com as fotos (teste, engano, foto imprópria). Aberto, a loja recusa antes: o cliente fica sabendo */
export async function deleteQuoteByStore(storeId: string, id: string) {
  const r = await db.quote.deleteMany({ where: { id, storeId, status: { notIn: OPEN_QUOTE_STATUS } } });
  if (!r.count) throw new QuoteError("Recuse o orçamento antes de apagar.");
}

/** Loja que saiu: encerra os abertos e devolve os ids, para avisar os clientes */
export async function closeOpenQuotes(storeId: string, reason: string): Promise<string[]> {
  const open = await db.quote.findMany({ where: { storeId, status: { in: OPEN_QUOTE_STATUS } }, select: { id: true } });
  const closed: string[] = [];
  for (const { id } of open) {
    const r = await db.quote.updateMany({ where: { id, status: { in: OPEN_QUOTE_STATUS } }, data: { status: "REFUSED", reason, decidedAt: new Date() } });
    if (r.count) closed.push(id);
  }
  return closed;
}

/* ------------------------------ prazo de guarda ------------------------------ */

export const QUOTE_KEEP_DAYS = 90;
/** aceito: combinado em andamento (obra, festa) pode levar meses */
export const QUOTE_ACCEPTED_KEEP_DAYS = 365;

/** Apaga os vencidos, com as fotos (em cascata). Prazo contado da última mudança */
export async function purgeQuotes(now = new Date()): Promise<number> {
  const ago = (days: number) => new Date(now.getTime() - days * DAY * 1000);
  const r = await db.quote.deleteMany({
    where: { OR: [{ status: { not: "ACCEPTED" }, updatedAt: { lt: ago(QUOTE_KEEP_DAYS) } }, { updatedAt: { lt: ago(QUOTE_ACCEPTED_KEEP_DAYS) } }] },
  });
  return r.count;
}
