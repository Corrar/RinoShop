"use server";

import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { blockPurchaseInApp } from "@/lib/app-mode-server";
import { AD_TYPE_LABEL, type AdType } from "@/lib/constants";
import { db } from "@/lib/db";
import { getPaymentProvider, paymentsUnavailable } from "@/lib/payments";
import { adSpans, getAdRemainingSlots, localDayKey, promotionWindow, todayKey } from "@/lib/queries/merchant";
import { AD_MAX_DAYS, adBlocked, adCouponIssue, adPlaces, lastDay, nextFreeStart } from "@/lib/ad-slots";
import { adHasArt } from "@/lib/ad-templates";
import { adCoupons } from "@/lib/queries/ad-coupons";
import { formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { imageUrl } from "@/components/painel/schemas";

const DAY = 86_400_000;
const MAX_AHEAD_DAYS = 90;

const periodSchema = z.object({
  adProductId: z.string().min(1, "Escolha onde quer aparecer."),
  startDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha a data de início."),
  days: z.coerce.number().int().min(1, "Mínimo de 1 dia.").max(AD_MAX_DAYS, `Máximo de ${AD_MAX_DAYS} dias por compra.`),
});

function validateStart(startDay: string) {
  const today = todayKey();
  if (startDay < today) return "A data de início não pode estar no passado.";
  const limit = new Date(Date.now() + MAX_AHEAD_DAYS * DAY).toISOString().slice(0, 10);
  if (startDay > limit) return `Dá para agendar com até ${MAX_AHEAD_DAYS} dias de antecedência.`;
  return null;
}

export type AvailabilityResult = {
  ok: boolean;
  message?: string;
  remaining?: number;
  maxActive?: number;
  total?: number;
  endDay?: string;
};

/** Consulta vagas e preço para o período escolhido (usada ao vivo pelo assistente). */
export async function checkAvailability(input: {
  adProductId: string;
  startDay: string;
  days: number;
}): Promise<AvailabilityResult> {
  const { store } = await requireMerchant();
  const parsed = periodSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const { adProductId, startDay, days } = parsed.data;
  const startError = validateStart(startDay);
  if (startError) return { ok: false, message: startError };
  const ad = await db.adProduct.findFirst({ where: { id: adProductId, active: true } });
  if (!ad) return { ok: false, message: "Este tipo de destaque não está disponível." };
  const { start, end } = promotionWindow(startDay, days);
  const remaining = await getAdRemainingSlots(ad, store, start, end);
  const endDay = new Date(end.getTime() - DAY - 3 * 3_600_000).toISOString().slice(0, 10);
  return {
    ok: remaining > 0,
    message: remaining > 0 ? undefined : "Todas as vagas estão ocupadas em parte desse período. Tente outra data.",
    remaining,
    maxActive: adPlaces(ad),
    total: ad.pricePerDay * days,
    endDay,
  };
}

/**
 * Próxima data de início com vaga em todos os dias escolhidos (a partir da data
 * pedida ou de hoje). Usada quando o período escolhido está lotado.
 */
export async function findNextFreeStart(input: { adProductId: string; startDay: string; days: number }): Promise<string | null> {
  const { store } = await requireMerchant();
  const parsed = periodSchema.safeParse(input);
  if (!parsed.success) return null;
  const { adProductId, days } = parsed.data;
  const today = todayKey();
  const from = parsed.data.startDay > today ? parsed.data.startDay : today;
  const ad = await db.adProduct.findFirst({ where: { id: adProductId, active: true } });
  if (!ad) return null;
  const { start } = promotionWindow(from, 1);
  const lastStart = promotionWindow(today, MAX_AHEAD_DAYS + 1).end.getTime() - DAY;
  const ahead = Math.max(0, Math.round((lastStart - start.getTime()) / DAY));
  const spans = await adSpans(ad, store, start, new Date(lastStart + days * DAY));
  const found = nextFreeStart(spans, adPlaces(ad), start, days, ahead);
  // meio-dia evita cair no dia anterior pelo fuso
  return found ? localDayKey(new Date(found.getTime() + 12 * 3_600_000)) : null;
}

const checkoutSchema = periodSchema.extend({
  title: z.string().trim().min(3, "Escreva um título para o destaque.").max(40, "Use no máximo 40 caracteres."),
  subtitle: z.string().trim().max(70, "Use no máximo 70 caracteres."),
  bgColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida."),
  imageUrl,
  ctaLabel: z.string().trim().min(2).max(20, "Use no máximo 20 caracteres."),
  couponId: z.string().optional(),
});

/** Cria o destaque (aguardando pagamento) + a cobrança PIX e leva para o pagamento. */
export async function createPromotionCheckout(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  // app da Play Store: sem compra de destaque dentro do app (ver lib/app-mode.ts)
  const inApp = await blockPurchaseInApp();
  if (inApp) return inApp;
  const off = adBlocked(store.status);
  if (off) return { ok: false, message: `${off.title}. ${off.text}` };
  const blocked = await paymentsUnavailable();
  if (blocked) return { ok: false, message: blocked };

  const raw = formToObject(fd);
  const ad = await db.adProduct.findFirst({ where: { id: raw.adProductId ?? "", active: true } });
  if (!ad) return { ok: false, message: "Este tipo de destaque não está disponível." };
  // sem arte, o que sobrou do banner no formulário não é conferido nem guardado: o cliente não veria
  const parsed = checkoutSchema.safeParse(adHasArt(ad.type) ? raw : { ...raw, subtitle: "", imageUrl: "", ctaLabel: "Ver loja", couponId: "" });
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const startError = validateStart(v.startDay);
  if (startError) return { ok: false, message: startError, errors: { startDay: [startError] } };

  const { start, end } = promotionWindow(v.startDay, v.days);

  // cupom opcional: da própria loja e valendo do primeiro ao último dia do anúncio
  let couponId: string | null = null;
  if (v.couponId) {
    const coupon = (await adCoupons(store)).find((c) => c.id === v.couponId);
    if (!coupon) return { ok: false, message: "Este cupom não está valendo. Escolha outro cupom em “Seu anúncio” ou fique sem." };
    const issue = adCouponIssue(coupon, v.startDay, localDayKey(lastDay(end)));
    if (issue) return { ok: false, message: issue };
    couponId = coupon.id;
  }

  const remaining = await getAdRemainingSlots(ad, store, start, end);
  if (remaining <= 0)
    return { ok: false, message: "As vagas desse período acabaram de ser preenchidas. Escolha outra data." };

  // preço sempre recalculado no servidor
  const amount = ad.pricePerDay * v.days;
  const label = AD_TYPE_LABEL[ad.type as AdType] ?? ad.name;

  const transaction = await db.$transaction(async (tx) => {
    const promotion = await tx.promotion.create({
      data: {
        storeId: store.id,
        adProductId: ad.id,
        couponId,
        title: v.title,
        subtitle: v.subtitle,
        imageUrl: v.imageUrl,
        bgColor: v.bgColor.toUpperCase(),
        ctaLabel: v.ctaLabel,
        startsAt: start,
        endsAt: end,
        days: v.days,
        amount,
        status: "PENDING_PAYMENT",
      },
    });
    const transaction = await tx.transaction.create({
      data: {
        type: "AD",
        storeId: store.id,
        promotionId: promotion.id,
        amount,
        status: "PENDING",
        method: "PIX",
        description: `${label} — ${v.days} ${v.days === 1 ? "dia" : "dias"}`,
      },
    });
    return transaction;
  });

  const charge = await getPaymentProvider().createCharge({
    amount,
    description: `Vitraa · ${label} · ${store.name}`,
    reference: transaction.id,
  });
  await db.transaction.update({ where: { id: transaction.id }, data: { externalId: charge.externalId } });

  revalidatePath("/painel/destaques");
  redirect(`/painel/pagamento/${transaction.id}`);
}

/** Cancela um destaque que ainda não foi pago. */
export async function cancelPromotion(id: string) {
  const { store } = await requireMerchant();
  const promo = await db.promotion.findFirst({ where: { id, storeId: store.id } });
  if (!promo || promo.status !== "PENDING_PAYMENT")
    return { ok: false, message: "Só dá para cancelar destaques que ainda não foram pagos." };
  // condicional: se o pagamento confirmou neste meio-tempo, não cancela um destaque pago
  const done = await db.$transaction(async (tx) => {
    const open = { promotionId: promo.id, storeId: store.id, status: "PENDING" };
    const charge = await tx.transaction.updateMany({ where: { ...open, claimedAt: null }, data: { status: "CANCELLED" } });
    // "Já paguei": cancelar aqui tiraria a cobrança da conferência do admin com o dinheiro já enviado
    if (charge.count === 0 && (await tx.transaction.count({ where: open })) > 0) return "claimed";
    const res = await tx.promotion.updateMany({ where: { id: promo.id, status: "PENDING_PAYMENT" }, data: { status: "CANCELLED" } });
    return res.count > 0 ? "ok" : "paid";
  });
  if (done === "claimed")
    return { ok: false, message: "Você avisou que já pagou. Se o PIX saiu da sua conta, fale com o suporte. Se não pagou, cancele em “Ver pagamento”." };
  if (done === "paid") return { ok: false, message: "Este destaque acabou de ser pago e não pode mais ser cancelado. Atualize a página." };
  revalidatePath("/painel/destaques");
  revalidatePath("/painel", "layout");
  return { ok: true };
}
