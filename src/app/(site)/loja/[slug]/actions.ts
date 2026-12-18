"use server";

import { revalidatePath } from "@/lib/public-cache";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { visibleStoreWhere } from "@/lib/billing";
import { trackEvent } from "@/lib/analytics";
import { parseSource } from "@/lib/queries/public";
import { clientIp, rateLimit, waitText } from "@/lib/rate-limit";
import { hasBoughtAt, recalcStoreRating } from "@/lib/ratings";
import { OrderError, checkoutSchema, createAppOrder } from "@/lib/orders";
import { rememberOrderAddress } from "@/lib/saved-addresses";
import { notifyNewOrder } from "@/lib/push";

async function findVisibleStore(storeId: string) {
  const visible = await visibleStoreWhere();
  return db.store.findFirst({ where: { AND: [visible, { id: storeId }] }, select: { id: true, slug: true, ownerId: true } });
}

export type FavoriteResult = { ok: boolean; favorited?: boolean; needLogin?: boolean; message?: string };

/** Liga/desliga o favorito. Com `want: true` só garante que fica favoritado (volta do login). */
export async function toggleFavorite(storeId: string, source?: string, want?: boolean): Promise<FavoriteResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, needLogin: true };
  if (typeof storeId !== "string" || storeId.length > 40) return { ok: false, message: "Loja inválida." };
  const store = await findVisibleStore(storeId);
  if (!store) return { ok: false, message: "Loja não encontrada." };

  const burst = await rateLimit(`fav:${user.id}`, 60, 10 * 60);
  if (!burst.ok) return { ok: false, message: `Muitos cliques seguidos. Tente de novo ${waitText(burst.retryAfterSec)}.` };

  const key = { userId_storeId: { userId: user.id, storeId } };
  const existing = await db.favorite.findUnique({ where: key });
  if (existing && want === true) return { ok: true, favorited: true };
  if (existing) {
    await db.favorite.deleteMany({ where: { userId: user.id, storeId } });
  } else {
    // createMany + skipDuplicates: dois toques ao mesmo tempo não viram erro
    await db.favorite.createMany({ data: [{ userId: user.id, storeId }], skipDuplicates: true });
    // tirar e pôr de novo não infla a métrica: conta 1x por pessoa por dia
    if ((await rateLimit(`fav:event:${user.id}:${storeId}`, 1, 24 * 60 * 60)).ok)
      await trackEvent(storeId, "FAVORITE", parseSource(source));
  }
  revalidatePath("/favoritos");
  revalidatePath(`/loja/${store.slug}`);
  return { ok: true, favorited: !existing };
}

export type ReviewState = { ok: boolean; message?: string; errors?: Record<string, string[]> } | null;

const reviewSchema = z.object({
  storeId: z.string().min(8).max(40),
  rating: z.coerce.number().int().min(1, "Escolha de 1 a 5 estrelas").max(5, "Escolha de 1 a 5 estrelas"),
  comment: z.string().trim().max(600, "Máximo de 600 caracteres").default(""),
});

export async function submitReview(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Entre na sua conta para avaliar." };

  const parsed = reviewSchema.safeParse({
    storeId: formData.get("storeId"),
    rating: formData.get("rating") ?? 0,
    comment: formData.get("comment") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, message: "Confira a avaliação.", errors: z.flattenError(parsed.error).fieldErrors };
  }
  const { storeId, rating, comment } = parsed.data;
  const store = await findVisibleStore(storeId);
  if (!store) return { ok: false, message: "Loja não encontrada." };
  if (store.ownerId === user.id) return { ok: false, message: "Você não pode avaliar a sua própria loja." };

  const limit = await rateLimit(`review:${user.id}`, 10, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas avaliações seguidas. Tente de novo ${waitText(limit.retryAfterSec)}.` };

  const notBuyer = "Só quem já comprou nesta loja pelo Vitraa pode avaliar. Quando seu pedido for entregue, a avaliação fica liberada.";
  const outcome = await db.$transaction(async (tx) => {
    const prev = await tx.review.findUnique({ where: { storeId_userId: { storeId, userId: user.id } } });
    // avaliação nova exige compra concluída; quem já avaliou pode só atualizar a sua
    if (!prev && !(await hasBoughtAt(user.id, storeId, tx))) return "not-buyer" as const;
    // avaliação tirada do ar pela moderação não volta editando
    if (prev?.hiddenAt) return "hidden" as const;
    if (!prev) {
      await tx.review.createMany({ data: [{ storeId, userId: user.id, rating, comment }], skipDuplicates: true });
    } else if (prev.rating !== rating || prev.comment !== comment) {
      // mudou a avaliação: a resposta da loja era sobre o texto antigo, então sai
      await tx.review.update({ where: { id: prev.id }, data: { rating, comment, editedAt: new Date(), reply: null } });
    }
    await recalcStoreRating(tx, storeId);
    return "ok" as const;
  });
  if (outcome === "not-buyer") return { ok: false, message: notBuyer };
  if (outcome === "hidden") return { ok: false, message: "Sua avaliação desta loja foi removida por não seguir as regras do Vitraa." };

  revalidatePath(`/loja/${store.slug}`);
  return { ok: true, message: "Avaliação publicada. Obrigado por ajudar o comércio da Região!" };
}

/* --------------------------------- pedidos -------------------------------- */

export type PlaceOrderResult =
  | { ok: true; orderId: string; number: number; token: string; total: number; changed?: boolean }
  | { ok: false; message: string };

/**
 * Faz o pedido pelo app (com ou sem conta). Ele cai no painel da loja na hora e o
 * cliente recebe o link de acompanhamento. Preços e cupom são recalculados aqui.
 */
export async function placeOrder(raw: unknown): Promise<PlaceOrderResult> {
  const parsed = checkoutSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const known = first && typeof first.message === "string" && !first.message.startsWith("Invalid") && !first.message.startsWith("Too");
    return { ok: false, message: known ? first.message : "Confira os dados do pedido." };
  }
  const user = await getCurrentUser();
  const who = user ? `u:${user.id}` : `ip:${await clientIp()}`;
  const limit = await rateLimit(`order:${who}`, user ? 30 : 12, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitos pedidos seguidos. Tente de novo ${waitText(limit.retryAfterSec)}.` };

  try {
    const order = await createAppOrder(parsed.data, user?.id ?? null);
    revalidatePath("/pedidos");
    // avisa o celular do lojista depois de responder ao cliente (não atrasa o pedido)
    if (order.status === "NEW") after(() => notifyNewOrder(order.id));
    // entrega com conta: o endereço fica guardado na conta (endereços salvos)
    const parts = parsed.data.addressParts;
    if (user && parsed.data.mode === "DELIVERY" && parts)
      after(() => rememberOrderAddress(user.id, parsed.data.storeId, parsed.data.customer.address, parts));
    return { ok: true, orderId: order.id, number: order.number, token: order.token, total: order.total, ...(order.changed ? { changed: true } : {}) };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    console.error("placeOrder", e);
    return { ok: false, message: "Não conseguimos enviar o pedido agora. Confira a internet e tente de novo." };
  }
}
