import "server-only";
import { storeZone, type StoreZone } from "./store-zone";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { claimOrder } from "./claim-order";
import { tokenMatches } from "./orders";

/**
 * Recalcula nota média e total da loja (sem as avaliações ocultas pela moderação).
 *
 * Primeiro trava a linha da loja (comando separado) e só depois faz a conta: em READ COMMITTED
 * cada comando enxerga o que já foi confirmado quando ele começa. Se a conta viesse no mesmo
 * UPDATE que espera a trava, ela usaria a foto de antes da espera e perderia a avaliação que
 * outra pessoa acabou de gravar (duas avaliações juntas = total 1 em vez de 2).
 * FOR NO KEY UPDATE (e não FOR UPDATE) porque quem grava uma avaliação já segura a trava fraca
 * da chave estrangeira na loja; FOR UPDATE esbarraria nela e travaria as duas.
 */
export async function recalcStoreRating(client: Prisma.TransactionClient | typeof db, storeId: string): Promise<void> {
  // fora de transação a trava não duraria até o UPDATE: abre uma
  if ("$transaction" in client) return client.$transaction((tx) => recalcStoreRating(tx, storeId));
  await client.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR NO KEY UPDATE`;
  await client.$executeRaw`
    UPDATE "Store" s SET
      "ratingAvg" = COALESCE((SELECT ROUND(AVG(r."rating")::numeric, 1) FROM "Review" r WHERE r."storeId" = ${storeId} AND r."hiddenAt" IS NULL), 0),
      "ratingCount" = (SELECT COUNT(*) FROM "Review" r WHERE r."storeId" = ${storeId} AND r."hiddenAt" IS NULL)
    WHERE s."id" = ${storeId}`;
}

type Client = Prisma.TransactionClient | typeof db;

const doneOrder = { channel: "APP", status: "COMPLETED" } satisfies Prisma.OrderWhereInput;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Esta avaliação sem pedido já vale para o pedido? A antiga (de antes de ser por pedido) vale para tudo
 * que veio antes dela. A do QR code do balcão só para o pedido que estava sendo retirado: feita no
 * último dia antes de a loja concluir (quem escaneou antes de o lojista tocar em "Concluir").
 */
export function coversOrder(
  r: { orderId: string | null; visitKey: string | null; createdAt: Date },
  order: { createdAt: Date; completedAt: Date | null },
): boolean {
  if (r.orderId) return false;
  const doneAt = order.completedAt ?? order.createdAt;
  if (!r.visitKey) return r.createdAt >= doneAt;
  return r.createdAt >= order.createdAt && r.createdAt <= doneAt && doneAt.getTime() - r.createdAt.getTime() <= DAY_MS;
}

const coverSelect = { orderId: true, visitKey: true, createdAt: true } satisfies Prisma.ReviewSelect;

/**
 * Só avalia quem comprou: pedido pelo app que chegou até o fim (COMPLETED) ou, sem pedido, quem leu o
 * QR code do balcão (visit-review.ts). Pedido cancelado, em
 * andamento ou só um clique no WhatsApp não contam — assim a nota da loja vem de clientes de
 * verdade, não de concorrente ou de conta criada para inflar.
 *
 * Pedido que esta pessoa pode avaliar agora nesta loja (cada pedido concluído vale uma avaliação).
 * Sem `orderId`, olha só o último pedido concluído: compra antiga sem nota não fica cobrando.
 * Avaliação sem pedido (feita antes de ser por pedido) cobre o que a pessoa já tinha comprado até ali.
 */
export async function reviewableOrder(
  userId: string,
  storeId: string,
  orderId: string | null = null,
  client: Client = db,
): Promise<{ id: string; number: number | null; doneAt: Date; tz: StoreZone } | null> {
  const [order, old] = await Promise.all([
    client.order.findFirst({
      where: { userId, storeId, ...doneOrder, ...(orderId ? { id: orderId } : {}) },
      orderBy: { createdAt: "desc" },
      select: { id: true, number: true, createdAt: true, completedAt: true, review: { select: { id: true } }, store: { select: { state: true } } },
    }),
    client.review.findMany({ where: { userId, storeId, orderId: null }, select: coverSelect }),
  ]);
  if (!order || order.review || old.some((r) => coversOrder(r, order))) return null;
  return { id: order.id, number: order.number, doneAt: order.completedAt ?? order.createdAt, tz: storeZone(order.store.state) };
}

/** Quem trabalha na loja não avalia a própria loja (igual ao dono) */
export const isStaffOf = async (userId: string, storeId: string) => (await db.storeStaff.count({ where: { userId, storeId, removedAt: null } })) > 0;

/**
 * "Como foi?" na tela do pedido: só pede avaliação se a loja está ativa, a pessoa não é a dona
 * e o pedido ainda não foi avaliado. Sem login (`userId` null) pede: a pessoa entra ao tocar na estrela.
 */
export async function canAskReview(storeId: string, orderId: string, userId: string | null): Promise<boolean> {
  const [store, order] = await Promise.all([
    db.store.findUnique({ where: { id: storeId }, select: { status: true, deletedAt: true, ownerId: true } }),
    db.order.findUnique({ where: { id: orderId }, select: { createdAt: true, completedAt: true, review: { select: { id: true } }, store: { select: { state: true } } } }),
  ]);
  if (!store || store.status !== "ACTIVE" || store.deletedAt || store.ownerId === userId) return false;
  if (!order || order.review) return false;
  if (!userId) return true;
  if (await isStaffOf(userId, storeId)) return false;
  const old = await db.review.findMany({ where: { storeId, userId, orderId: null }, select: coverSelect });
  return !old.some((r) => coversOrder(r, order));
}

/**
 * O que o formulário da página da loja mostra: avaliar um pedido, mudar uma avaliação (a do pedido, a
 * escolhida em "Mudar" ou a última) ou nada (null: ainda não comprou aqui)
 */
export type ReviewTarget =
  | { kind: "new"; orderId: string; number: number | null; doneAt: Date; tz: StoreZone }
  | { kind: "edit"; reviewId: string; number: number | null; rating: number; comment: string; photoUrl: string | null; photoStatus: string | null };

export async function reviewFormTarget(
  userId: string,
  storeId: string,
  orderId: string | null,
  reviewId: string | null = null,
): Promise<ReviewTarget | null> {
  if (await isStaffOf(userId, storeId)) return null;
  const select = {
    id: true,
    rating: true,
    comment: true,
    photoUrl: true,
    photoStatus: true,
    order: { select: { number: true } },
  } satisfies Prisma.ReviewSelect;
  const mine = { userId, storeId, hiddenAt: null };
  const edit = (r: Prisma.ReviewGetPayload<{ select: typeof select }>): ReviewTarget => {
    const { id, order, ...rest } = r;
    return { kind: "edit", reviewId: id, number: order?.number ?? null, ...rest };
  };
  // veio de um pedido: é dele que se trata, já avaliado ou não
  if (reviewId) {
    const chosen = await db.review.findFirst({ where: { ...mine, id: reviewId }, select });
    if (chosen) return edit(chosen);
  }
  if (orderId) {
    const done = await db.review.findFirst({ where: { ...mine, orderId }, select });
    if (done) return edit(done);
  }
  const order = (orderId ? await reviewableOrder(userId, storeId, orderId) : null) ?? (await reviewableOrder(userId, storeId));
  if (order) return { kind: "new", orderId: order.id, number: order.number, doneAt: order.doneAt, tz: order.tz };
  const last = await db.review.findFirst({ where: mine, orderBy: { createdAt: "desc" }, select });
  return last ? edit(last) : null;
}

type ReviewOrder = {
  id: string;
  storeId: string;
  userId: string | null;
  tokenHash: string | null;
  status: string;
  channel: string;
  store: { slug: string; name: string; status: string; deletedAt: Date | null; ownerId: string };
};

async function loadReviewOrder(orderId: string): Promise<ReviewOrder | null> {
  if (typeof orderId !== "string" || orderId.length > 40) return null;
  return db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      storeId: true,
      userId: true,
      tokenHash: true,
      status: true,
      channel: true,
      store: { select: { slug: true, name: true, status: true, deletedAt: true, ownerId: true } },
    },
  });
}

/** O pedido abre a avaliação para esta conta? "owned" = já é dela; "claimable" = sem conta e o código confere */
function judge(o: ReviewOrder | null, token: string | null, userId: string): "owned" | "claimable" | "no" {
  if (!o || o.channel !== "APP" || o.status !== "COMPLETED") return "no";
  if (o.store.status !== "ACTIVE" || o.store.deletedAt || o.store.ownerId === userId) return "no";
  if (o.userId === userId) return "owned";
  if (o.userId === null && tokenMatches(o.tokenHash, token)) return "claimable";
  return "no";
}

/**
 * Estrela tocada na tela do pedido, sem mudar nada: o pedido já é da conta (abre a avaliação), pode
 * ser ligado a ela (a pessoa confirma antes: o link pode ter vindo de outra pessoa) ou não serve.
 */
export async function reviewCheck(
  orderId: string,
  token: string | null,
  userId: string,
): Promise<{ kind: "owned"; slug: string } | { kind: "claimable"; slug: string; storeName: string } | { kind: "no" }> {
  const o = await loadReviewOrder(orderId);
  const kind = judge(o, token, userId);
  if (!o || kind === "no" || (await isStaffOf(userId, o.storeId))) return { kind: "no" };
  return kind === "owned" ? { kind, slug: o.store.slug } : { kind, slug: o.store.slug, storeName: o.store.name };
}

/**
 * Confirmação da estrela: confere que o pedido terminou e é de quem está logado. Pedido feito sem
 * conta passa a ser da conta quando o código do acompanhamento confere (é a mesma prova que abre a
 * tela do pedido), e assim a avaliação fica liberada. Pedido de outra conta nunca muda.
 * Só roda pelo botão da confirmação (POST), nunca ao abrir um link.
 */
export async function reviewTarget(orderId: string, token: string | null, userId: string): Promise<{ ok: true; slug: string } | { ok: false }> {
  const o = await loadReviewOrder(orderId);
  const kind = judge(o, token, userId);
  if (!o || kind === "no" || (await isStaffOf(userId, o.storeId))) return { ok: false };
  if (kind === "owned") return { ok: true, slug: o.store.slug };
  // só liga se continuar sem dono (duas contas com o mesmo link: a primeira fica) e dá o selo do cartão
  return claimOrder(o.id, token, userId);
}
