"use server";

import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { couponActiveOnSave } from "@/lib/plan-rules";
import { getStoreLimits, visibleStoreWhere } from "@/lib/billing";
import { adCouponIssue } from "@/lib/ad-slots";
import { DISCOUNT_TYPES } from "@/lib/constants";
import { dayEnd, dayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import { elsewhereText } from "@/lib/opened-mark";
import { lockStore } from "@/lib/product-import-save";
import { adsWithCoupon } from "@/lib/queries/ad-coupons";
import { storeHasBagItem } from "@/lib/queries/app-orders";
import { storeZone } from "@/lib/store-zone";
import { couponIsIdle, couponStatus, freeDeliveryIdle, pausedInAdsText, savedKey } from "@/components/painel/coupon-utils";
import { intField, moneyField, multilineText } from "@/components/painel/schemas";
import { checked, formToObject, invalid, type ActionState } from "@/components/painel/action-state";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const schema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,20}$/, "Use de 3 a 20 letras/números, sem espaços (ex.: BEMVINDO10)."),
    title: z.string().trim().min(3, "Escreva um título curto, ex.: 10% na primeira compra.").max(60),
    description: multilineText(300),
    discountType: z.enum(DISCOUNT_TYPES, { message: "Escolha o tipo de desconto." }),
    discountValue: z.string().optional(),
    minOrder: moneyField({ label: "o pedido mínimo" }),
    startsAt: z.string().regex(DATE, "Informe a data de início."),
    endsAt: z
      .string()
      .optional()
      .refine((v) => !v || DATE.test(v), "Data inválida."),
    maxUses: intField({ min: 1, max: 100_000, label: "um número" }),
  })
  .transform((v, ctx) => {
    let value = 0;
    if (v.discountType === "PERCENT") {
      const text = String(v.discountValue ?? "").replace(/[\s%]/g, "");
      value = /^\d{1,3}$/.test(text) ? Number(text) : Number.NaN;
      if (!Number.isFinite(value) || value < 1 || value > 100) {
        ctx.addIssue({ code: "custom", path: ["discountValue"], message: "Informe uma porcentagem entre 1 e 100." });
        return z.NEVER;
      }
    } else if (v.discountType === "FIXED") {
      value = parseMoney(v.discountValue);
      if (!Number.isFinite(value) || value <= 0 || value > MAX_MONEY_CENTS) {
        ctx.addIssue({
          code: "custom",
          path: ["discountValue"],
          message: Number.isFinite(value) && value > MAX_MONEY_CENTS ? "Valor alto demais." : "Informe o valor do desconto (ex.: 5,00).",
        });
        return z.NEVER;
      }
    }
    if (v.endsAt && v.endsAt < v.startsAt) {
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "O fim precisa ser depois do início." });
      return z.NEVER;
    }
    return { ...v, discountValue: value };
  });

async function ownedCoupon(id: string) {
  const { store } = await requireMerchant();
  const coupon = await db.coupon.findFirst({ where: { id, storeId: store.id, userId: null } });
  return { store, coupon };
}

function revalidate(slug: string) {
  revalidatePath("/painel/cupons");
  revalidatePath("/painel");
  revalidatePath("/cupons");
  revalidatePath(`/loja/${slug}`);
}

/** Cupons que contam no limite do plano: ligados e ainda não vencidos */
async function countLiveCoupons(tx: Prisma.TransactionClient, storeId: string, exceptId?: string) {
  return tx.coupon.count({
    where: {
      storeId,
      // cupom de indicação é pessoal e não ocupa vaga do plano
      userId: null,
      active: true,
      OR: [{ endsAt: null }, { endsAt: { gte: new Date() } }],
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
  });
}

export async function saveCoupon(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  const id = String(fd.get("id") ?? "");
  const parsed = schema.safeParse(formToObject(fd));
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  const chosen = checked(fd, "active");
  // a chave como estava quando a tela abriu: sem mexer nela, vale a de agora. Tela antiga não manda o campo
  const untouched = fd.has("activeBefore") && checked(fd, "activeBefore") === chosen;
  // boas-vindas (só no primeiro pedido) sempre implica uma vez por cliente e conta
  const firstOrderOnly = checked(fd, "firstOrderOnly");
  const oncePerCustomer = checked(fd, "oncePerCustomer") || firstOrderOnly;

  const existing = id ? await db.coupon.findFirst({ where: { id, storeId: store.id, userId: null } }) : null;
  if (id && !existing) return { ok: false, message: "Cupom não encontrado." };

  const clash = await db.coupon.findFirst({
    where: { storeId: store.id, code: v.code, ...(existing ? { id: { not: existing.id } } : {}) },
  });
  if (clash) return { ok: false, message: "Você já tem um cupom com esse código.", errors: { code: ["Código já usado em outro cupom da sua loja."] } };

  // as datas do formulário são dias inteiros no relógio da loja
  const tz = storeZone(store.state);
  const endsAt = v.endsAt ? dayEnd(v.endsAt, tz) : null;
  const stillValid = !endsAt || endsAt >= new Date();
  // limite de cupons ativos do plano cheio: salva pausado em vez de recusar (ver lib/plan-rules.ts)
  const limits = (chosen || untouched) && stillValid ? await getStoreLimits(store.id) : null;

  const fields = {
    code: v.code,
    title: v.title,
    description: v.description,
    discountType: v.discountType,
    discountValue: v.discountValue,
    minOrder: v.minOrder && v.minOrder > 0 ? v.minOrder : null,
    startsAt: dayStart(v.startsAt, tz),
    endsAt,
    maxUses: v.maxUses,
    oncePerCustomer,
    firstOrderOnly,
  };
  let saved: { active: boolean; paused: boolean } | { elsewhere: string };
  try {
    // contagem e gravação juntas, com a loja travada: dois envios ao mesmo tempo não passam do limite do plano
    saved = await db.$transaction(async (tx) => {
      await lockStore(tx, store.id);
      const now = existing ? await tx.coupon.findFirst({ where: { id: existing.id, storeId: store.id } }) : null;
      if (existing && !now) return { elsewhere: "Cupom não encontrado." };
      // mudou em outro aparelho com esta tela aberta: salvar devolveria o desconto antigo
      const elsewhere = now && elsewhereText("coupon", fd.get("opened"), now, fields);
      if (elsewhere) return { elsewhere };
      const state = couponActiveOnSave({
        wantActive: now && untouched ? now.active : chosen,
        stillValid,
        live: limits?.maxCoupons != null ? await countLiveCoupons(tx, store.id, existing?.id) : 0,
        max: limits?.maxCoupons ?? null,
      });
      const data = { ...fields, active: state.active };
      if (existing) await tx.coupon.update({ where: { id: existing.id }, data });
      else await tx.coupon.create({ data: { ...data, storeId: store.id } });
      return state;
    });
  } catch (e) {
    // dois envios ao mesmo tempo com o mesmo código: o índice único barra o segundo
    if ((e as { code?: string }).code === "P2002")
      return { ok: false, message: "Você já tem um cupom com esse código.", errors: { code: ["Código já usado em outro cupom da sua loja."] } };
    throw e;
  }
  if ("elsewhere" in saved) return { ok: false, message: saved.elsewhere };
  const { active, paused } = saved;

  revalidate(store.slug);
  const status = couponStatus({ ...fields, active, uses: existing?.uses ?? 0 });
  const usable = status === "ATIVO" || status === "AGENDADO";
  const ads = existing ? await adsWithCoupon(existing.id) : [];
  const key = savedKey({
    existing: Boolean(existing),
    paused,
    idle: couponIsIdle(v.discountType, freeDeliveryIdle(store)),
    status,
    adGap: ads.some((a) => !usable || adCouponIssue({ code: v.code, from: v.startsAt, until: v.endsAt || null }, a.first, a.last)),
    noBag: !(await storeHasBagItem(store.id)),
    storeLive: (await db.store.count({ where: { AND: [await visibleStoreWhere(), { id: store.id, isTest: false }] } })) > 0,
  });
  redirect(`/painel/cupons?salvo=${key}`);
}

export async function toggleCouponActive(id: string, next?: boolean) {
  const { store, coupon } = await ownedCoupon(id);
  if (!coupon) return { ok: false, message: "Cupom não encontrado." };
  const active = typeof next === "boolean" ? next : !coupon.active;
  if (active === coupon.active) return { ok: true };
  const limits = active ? await getStoreLimits(store.id) : null;
  const fits = await db.$transaction(async (tx) => {
    await lockStore(tx, store.id);
    if (limits?.maxCoupons != null && (await countLiveCoupons(tx, store.id, coupon.id)) >= limits.maxCoupons) return false;
    await tx.coupon.update({ where: { id: coupon.id }, data: { active } });
    return true;
  });
  if (!fits) return { ok: false, message: "Limite de cupons ativos do seu plano atingido." };
  revalidate(store.slug);
  // pausa na hora (o cupom pode estar errado), mas conta que o anúncio pago continua mostrando a oferta
  const ads = active ? [] : await adsWithCoupon(coupon.id);
  return ads.length ? { ok: true, message: pausedInAdsText(ads.map((a) => a.title)) } : { ok: true };
}

export async function deleteCoupon(id: string) {
  const { store, coupon } = await ownedCoupon(id);
  if (!coupon) return;
  await db.coupon.delete({ where: { id: coupon.id } });
  revalidate(store.slug);
  redirect("/painel/cupons?salvo=removido");
}
