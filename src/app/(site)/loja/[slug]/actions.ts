"use server";

import { revalidatePath } from "@/lib/public-cache";
import { after } from "next/server";
import { z } from "zod";
import { multilineText } from "@/components/painel/schemas";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { visibleStoreWhere } from "@/lib/billing";
import { trackEvent } from "@/lib/analytics";
import { parseSource } from "@/lib/queries/public";
import { clientIp, giveBackRateLimit, memoryRateLimit, rateLimit, waitText } from "@/lib/rate-limit";
import { ORDER_TRIES, orderLimits, orderLimitText, PHONE_REFUSAL_WEIGHT } from "@/lib/order-limits";
import { isStaffOf, recalcStoreRating, reviewableOrder } from "@/lib/ratings";
import { newVisitBlock, OPEN_REVIEWS_PER_IP, openReviewTarget, reviewCodeOk, visitKey, VISIT_REVIEWS_PER_IP } from "@/lib/visit-review";
import { openReviewKey } from "@/lib/open-review";
import { awardReviewStamp } from "@/lib/loyalty-server";
import { inBackground, syncWalletCard } from "@/lib/google-wallet-sync";
import { reviewPhotoCheck } from "@/lib/review-photo/server";
import { deleteUpload, saveImageBytes, UploadError } from "@/lib/storage";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_BIG } from "@/lib/upload-limits";
import { OrderError, PhoneCouponError, checkoutSchema, createAppOrder, placedBefore } from "@/lib/orders";
import type { OrderStatus } from "@/lib/constants";
import { rememberOrderAddress } from "@/lib/saved-addresses";
import { notifyNewOrder } from "@/lib/push";
import { queueReminder } from "@/lib/scheduled-queue";
import { syncOrderToGoogle } from "@/lib/google-calendar-sync";

async function findVisibleStore(storeId: string) {
  const visible = await visibleStoreWhere();
  return db.store.findFirst({ where: { AND: [visible, { id: storeId }] }, select: { id: true, slug: true, ownerId: true, offersServices: true, category: { select: { slug: true } } } });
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
  /** pedido avaliado (avaliação nova) */
  orderId: z.string().max(40).default(""),
  /** avaliação que a pessoa está mudando */
  reviewId: z.string().max(40).default(""),
  /** código do QR code do balcão (avaliação sem pedido) */
  visit: z.string().max(40).default(""),
  /** loja de serviço: avaliação sem pedido e sem QR code */
  open: z.string().max(5).default(""),
  rating: z.coerce.number().int().min(1, "Escolha de 1 a 5 estrelas").max(5, "Escolha de 1 a 5 estrelas"),
  comment: multilineText(600).default(""),
});

const NOT_BUYER = "Só quem já comprou nesta loja pode avaliar. Quando seu pedido for entregue, a avaliação fica liberada.";
const OLD_CODE = "Este QR code de avaliação não vale mais. Peça o novo para a loja.";
const REMOVED = "Esta avaliação foi removida por não seguir as regras do Vitraa.";

export async function submitReview(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Entre na sua conta para avaliar." };

  const parsed = reviewSchema.safeParse({
    storeId: formData.get("storeId"),
    orderId: formData.get("orderId") ?? "",
    reviewId: formData.get("reviewId") ?? "",
    visit: formData.get("visit") ?? "",
    open: formData.get("open") ?? "",
    rating: formData.get("rating") ?? 0,
    comment: formData.get("comment") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, message: "Confira a avaliação.", errors: z.flattenError(parsed.error).fieldErrors };
  }
  const { storeId, rating, comment, visit, open } = parsed.data;
  const store = await findVisibleStore(storeId);
  if (!store) return { ok: false, message: "Loja não encontrada." };
  if (store.ownerId === user.id || (await isStaffOf(user.id, store.id))) return { ok: false, message: "Você não pode avaliar a loja em que trabalha." };

  const limit = await rateLimit(`review:${user.id}`, 10, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas avaliações seguidas. Tente de novo ${waitText(limit.retryAfterSec)}.` };

  const own = { userId: user.id, storeId };
  // avaliação a mudar: a informada ou, se o pedido já foi avaliado (envio repetido), a dele
  const which = parsed.data.reviewId
    ? { id: parsed.data.reviewId }
    : parsed.data.orderId
      ? { orderId: parsed.data.orderId }
      : visit
        ? { visitKey: { in: [visitKey(storeId, user.id), openReviewKey(storeId, user.id)] } }
        : open
          ? { visitKey: openReviewKey(storeId, user.id) }
          : null;
  const prev = which ? await db.review.findFirst({ where: { ...own, ...which } }) : null;
  // avaliação tirada do ar pela moderação não volta editando
  if (prev?.hiddenAt) return { ok: false, message: REMOVED };
  // avaliação nova exige um pedido concluído ainda sem nota ou o código do QR code do balcão
  const byVisit = !prev && !parsed.data.reviewId && !parsed.data.orderId && Boolean(visit);
  const byOpen = !prev && !parsed.data.reviewId && !parsed.data.orderId && !visit && Boolean(open);
  const order = prev || parsed.data.reviewId || byVisit || byOpen ? null : await reviewableOrder(user.id, storeId, parsed.data.orderId || null);
  if (byVisit) {
    if (!(await reviewCodeOk(storeId, visit))) return { ok: false, message: OLD_CODE };
    const block = await newVisitBlock(user.id, storeId);
    if (block === "removed") return { ok: false, message: REMOVED };
    if (block) return { ok: false, message: "Você já avaliou esta compra. Escaneie o QR code de novo para mudar a nota." };
  } else if (byOpen) {
    if (!(await openReviewTarget(user.id, store))) {
      const seen = await db.review.findFirst({ where: own, orderBy: { hiddenAt: { sort: "desc", nulls: "last" } }, select: { hiddenAt: true, visitKey: true } });
      // dois toques juntos: o primeiro acabou de gravar esta mesma avaliação
      if (seen && !seen.hiddenAt && seen.visitKey === openReviewKey(storeId, user.id)) return { ok: true, message: "Avaliação publicada." };
      return { ok: false, message: seen ? (seen.hiddenAt ? REMOVED : "Você já avaliou esta loja. Toque em “Mudar” na sua avaliação.") : NOT_BUYER };
    }
  } else if (!prev && !order) return { ok: false, message: NOT_BUYER };

  // foto: guardada só depois de saber que a pessoa pode avaliar
  const file = formData.get("photo");
  const dropPhoto = formData.get("removePhoto") === "1";
  let photo: { url: string; raw: Uint8Array } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_UPLOAD_BYTES) return { ok: false, message: UPLOAD_TOO_BIG };
    try {
      const raw = new Uint8Array(await file.arrayBuffer());
      photo = { url: await saveImageBytes(raw), raw };
    } catch (e) {
      if (e instanceof UploadError) return { ok: false, message: e.message };
      throw e;
    }
  }
  // por último: envio que não deu certo não gasta o limite de quem usa o mesmo Wi-Fi
  if ((byVisit || byOpen) && !(await rateLimit(`review-${byOpen ? "open" : "visit"}:${storeId}:${await clientIp()}`, byOpen ? OPEN_REVIEWS_PER_IP : VISIT_REVIEWS_PER_IP, 24 * 60 * 60)).ok) {
    if (photo) await deleteUpload(photo.url);
    return { ok: false, message: "Muitas avaliações desta mesma internet hoje. Tente pelos dados do celular ou amanhã." };
  }
  const photoData = photo ? { photoUrl: photo.url, photoStatus: "PENDING" } : dropPhoto ? { photoUrl: null, photoStatus: null } : {};

  const saved = await db.$transaction(async (tx) => {
    let id: string | null = null;
    if (prev) {
      const changed = prev.rating !== rating || prev.comment !== comment;
      const { count } = await tx.review.updateMany({
        where: { id: prev.id, hiddenAt: null },
        data: {
          ...photoData,
          // nota e texto vão sempre: sem nenhum campo, o banco responde "0 mudadas" e o envio
          // repetido (ou salvar sem mudar nada) dizia que a avaliação tinha sido removida
          rating,
          comment,
          // mudou a avaliação: a resposta da loja era sobre o texto antigo, então sai
          ...(changed ? { editedAt: new Date(), reply: null } : {}),
        },
      });
      if (count) id = prev.id;
    } else {
      // orderId e visitKey são únicos: dois toques ao mesmo tempo gravam uma avaliação só
      const [row] = await tx.review.createManyAndReturn({
        data: [{ ...own, ...(order ? { orderId: order.id } : { visitKey: byOpen ? openReviewKey(storeId, user.id) : visitKey(storeId, user.id) }), rating, comment, ...photoData }],
        skipDuplicates: true,
        select: { id: true },
      });
      id = row?.id ?? null;
    }
    if (id) await recalcStoreRating(tx, storeId);
    return id;
  });
  if (!saved) {
    if (photo) await deleteUpload(photo.url);
    return prev ? { ok: false, message: REMOVED } : { ok: true, message: "Avaliação publicada." };
  }
  const oldPhoto = prev?.photoUrl;
  if (oldPhoto && (photo || dropPhoto)) after(() => deleteUpload(oldPhoto));
  if (photo) {
    const { url, raw } = photo;
    after(async () => {
      if ((await reviewPhotoCheck(saved, url, raw)) === "OK") revalidatePath(`/loja/${store.slug}`);
    });
  }

  // selo do cartão por avaliar (qualquer nota); erro aqui não desfaz a avaliação
  const stamp = !order
    ? null
    : await awardReviewStamp(order.id).catch((e) => {
        console.error(JSON.stringify({ level: "error", event: "loyalty_review_stamp", orderId: order.id, message: String(e) }));
        return null;
      });
  if (stamp?.stamped) inBackground(() => syncWalletCard(stamp.cardId, stamp.earned ? "REWARD" : "STAMP"));

  revalidatePath(`/loja/${store.slug}`);
  revalidatePath("/pedidos");
  const extra = stamp?.stamped
    ? stamp.earned
      ? " Você completou o cartão fidelidade e ganhou um prêmio!"
      : " Você ganhou 1 selo no cartão fidelidade!"
    : photo
      ? " A foto aparece depois de uma conferência rápida."
      : " Obrigado por ajudar o comércio da Região!";
  return { ok: true, message: `${prev ? "Avaliação atualizada." : "Avaliação publicada."}${extra}` };
}

/* --------------------------------- pedidos -------------------------------- */

export type PlaceOrderResult =
  | {
      ok: true;
      orderId: string;
      number: number;
      token: string;
      total: number;
      /** o pedido ficou na conta (é o que o aparelho guarda, não o que a página achava) */
      linked: boolean;
      changed?: boolean;
      /** só no reenvio de um pedido que já andou (a loja aceitou, cancelou, concluiu) */
      status?: Exclude<OrderStatus, "NEW">;
      /** horário marcado que nasceu confirmado agora: a tela diz "Horário confirmado!" */
      auto?: true;
    }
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
  const userId = user?.id ?? null;
  const ip = await clientIp();
  const tries = memoryRateLimit(`order:try:${userId ? `u:${userId}` : `ip:${ip}`}`, ORDER_TRIES.limit, ORDER_TRIES.windowSec);
  if (!tries.ok) return { ok: false, message: `Muitas tentativas seguidas. Tente de novo ${waitText(tries.retryAfterSec)}.` };

  // a vaga é guardada antes (dois envios juntos não passam do limite) e volta se nenhum pedido novo nascer
  const limits = orderLimits({ userId, ip, phone: parsed.data.customer.phone, storeId: parsed.data.storeId });
  const counts = await Promise.all(limits.map((l) => rateLimit(l.key, l.limit, l.windowSec)));
  const giveBack = () => Promise.all(limits.map((l) => giveBackRateLimit(l.key)));
  const full = counts.findIndex((c) => !c.ok);
  let created = false;
  let probe = false;
  try {
    // limite cheio: o pedido que já chegou continua respondendo (a resposta pode ter se perdido no caminho)
    const order = full < 0 ? await createAppOrder(parsed.data, userId) : await placedBefore(parsed.data, userId);
    if (!order) return { ok: false, message: orderLimitText(limits[full].reason, counts[full].retryAfterSec) };
    created = !order.resent;
    revalidatePath("/pedidos");
    // avisa o celular do lojista depois de responder ao cliente (não atrasa o pedido)
    if (order.status === "NEW") after(() => notifyNewOrder(order.id));
    // nasceu confirmado: além do aviso, faz o que o aceite da loja faria
    const auto = created && order.status === "ACCEPTED";
    if (auto) after(() => Promise.all([notifyNewOrder(order.id), syncOrderToGoogle(order.id), queueReminder(order.id)]).then(() => undefined));
    // entrega com conta: o endereço fica guardado na conta (endereços salvos)
    const parts = parsed.data.addressParts;
    if (user && parsed.data.mode === "DELIVERY" && parts)
      after(() => rememberOrderAddress(user.id, parsed.data.storeId, parsed.data.customer.address, parts));
    return {
      ok: true,
      orderId: order.id,
      number: order.number,
      token: order.token,
      total: order.total,
      linked: order.linked,
      ...(order.changed ? { changed: true } : {}),
      ...(auto ? { auto: true as const } : order.status !== "NEW" ? { status: order.status } : {}),
    };
  } catch (e) {
    probe = e instanceof PhoneCouponError;
    if (e instanceof OrderError) return { ok: false, message: e.message };
    console.error("placeOrder", e);
    return { ok: false, message: "Não conseguimos enviar o pedido agora. Confira a internet e tente de novo." };
  } finally {
    if (probe) await Promise.all(limits.map((l) => rateLimit(l.key, l.limit, l.windowSec, PHONE_REFUSAL_WEIGHT - 1)));
    else if (!created) await giveBack();
  }
}
