/** Painel › Destaques: o que é cobrado, guardado e reservado quando o lojista compra um anúncio. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.stubEnv("PAYMENT_PROVIDER", "mock");
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/app-mode-server", () => ({ blockPurchaseInApp: async () => null }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

const { cancelPromotion, createPromotionCheckout } = await import("@/app/painel/destaques/actions");
const { cancelPayment } = await import("@/app/painel/pagamento/actions");
const { dayEnd, dayStart, localDayKey } = await import("@/lib/dates");
const { adCoupons } = await import("@/lib/queries/ad-coupons");

const TAG = `ads-${randomUUID().slice(0, 8)}`;
const DAY = 86_400_000;
/** longe dos anúncios de exemplo do banco e dentro dos 90 dias de agenda */
const FAR = localDayKey(new Date(Date.now() + 80 * DAY));
const PHOTO = "/api/uploads/00000000-0000-4000-8000-000000000000.webp";
let ownerId = "";
let storeId = "";
let couponId = "";
const ad: Record<string, { id: string; maxActive: number; pricePerDay: number }> = {};

/** entra no painel como a loja */
const as = async (id: string) => {
  me = { store: (await db.store.findUniqueOrThrow({ where: { id }, include: { category: true } })) as unknown as Record<string, unknown> };
};
/** compra pelo assistente; o sucesso termina em redirect para o pagamento */
async function buy(type: string, fields: Record<string, string> = {}) {
  const fd = new FormData();
  const base = { adProductId: ad[type].id, startDay: FAR, days: "3", title: "Smash Duplo por R$ 24,90", subtitle: "", bgColor: "#2F80ED", imageUrl: "", ctaLabel: "Ver loja", couponId: "" };
  for (const [k, v] of Object.entries({ ...base, ...fields })) fd.set(k, v);
  try {
    const r = await createPromotionCheckout(null, fd);
    if (!r) throw new Error("a ação devolveu nada");
    return r;
  } catch (e) {
    if ((e as Error).message === "NEXT_REDIRECT") return { ok: true as const, message: undefined };
    throw e;
  }
}
const last = () => db.promotion.findFirstOrThrow({ where: { storeId }, orderBy: { createdAt: "desc" } });
/** dia FAR + n; o anúncio de teste vai de FAR a far(2) */
const far = (n: number) => localDayKey(new Date(dayStart(FAR).getTime() + n * DAY + DAY / 2));

beforeAll(async () => {
  for (const a of await db.adProduct.findMany()) ad[a.type] = a;
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId, categoryId: category.id, name: "Loja dos anúncios", status: "ACTIVE", city: "Rinópolis", state: "SP", products: { create: { name: "Item da sacola", price: 1000 } } },
      select: { id: true },
    })
  ).id;
  couponId = (await db.coupon.create({ data: { storeId, code: "VOLTA5", title: "R$ 5 de desconto", discountType: "FIXED", discountValue: 500 } })).id;
});
beforeEach(async () => {
  await db.transaction.deleteMany({ where: { storeId } });
  await db.promotion.deleteMany({ where: { storeId } });
  await as(storeId);
});
afterAll(async () => {
  await db.transaction.deleteMany({ where: { storeId } });
  if (storeId) await db.store.delete({ where: { id: storeId } });
  if (ownerId) await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("comprar um destaque: guarda só o que o cliente vai ver", () => {
  it("banner do Início guarda texto, foto, botão e cupom", async () => {
    expect(await buy("HOME_HERO", { subtitle: "Só esta semana", imageUrl: PHOTO, ctaLabel: "Pegar cupom", couponId })).toMatchObject({ ok: true });
    expect(await last()).toMatchObject({ title: "Smash Duplo por R$ 24,90", subtitle: "Só esta semana", imageUrl: PHOTO, ctaLabel: "Pegar cupom", couponId, bgColor: "#2F80ED" });
  });

  it.each(["HOME_FEATURED", "CATEGORY_TOP", "SEARCH_TOP"])("%s mostra o cartão da loja: o que sobrou do banner não é guardado", async (type) => {
    const r = await buy(type, { title: "Anúncio de janeiro", subtitle: "Só esta semana", imageUrl: PHOTO, ctaLabel: "Pegar cupom", couponId });
    expect(r).toMatchObject({ ok: true });
    expect(await last()).toMatchObject({ title: "Anúncio de janeiro", subtitle: "", imageUrl: null, ctaLabel: "Ver loja", couponId: null });
  });
});

describe("cupom ligado ao anúncio: só o que vale em todos os dias do anúncio", () => {
  const coupon = { data: { active: true, startsAt: new Date(), endsAt: null as Date | null, maxUses: null as number | null, uses: 0 } };
  const change = (data: Partial<typeof coupon.data>) => db.coupon.update({ where: { id: couponId }, data: { ...coupon.data, ...data } });
  const withCoupon = () => buy("HOME_HERO", { couponId });
  afterAll(async () => void (await change({})));

  it("acaba antes do último dia do anúncio: não cobra e diz por quê", async () => {
    await change({ endsAt: dayEnd(far(1)) });
    expect(await withCoupon()).toMatchObject({ ok: false, message: expect.stringMatching(/VOLTA5 vale até/) });
    expect(await db.transaction.count({ where: { storeId } })).toBe(0);
    await change({ endsAt: dayEnd(far(2)) });
    expect(await withCoupon()).toMatchObject({ ok: true });
  });

  it("começa depois do anúncio não serve; agendado para o mesmo dia serve", async () => {
    await change({ startsAt: dayStart(far(1)) });
    expect(await withCoupon()).toMatchObject({ ok: false, message: expect.stringMatching(/VOLTA5 só começa/) });
    await change({ startsAt: dayStart(FAR) });
    expect(await withCoupon()).toMatchObject({ ok: true });
  });

  it("loja de MS (uma hora a menos): os dias do cupom são os do relógio dela", async () => {
    await db.store.update({ where: { id: storeId }, data: { city: "Três Lagoas", state: "MS" } });
    await as(storeId);
    try {
      const ms = "America/Campo_Grande" as const;
      await change({ startsAt: dayStart(FAR, ms), endsAt: dayEnd(far(2), ms) });
      expect(await withCoupon()).toMatchObject({ ok: true });
      await change({ startsAt: dayStart(FAR, ms), endsAt: dayEnd(far(1), ms) });
      expect(await withCoupon()).toMatchObject({ ok: false });
    } finally {
      await db.store.update({ where: { id: storeId }, data: { city: "Rinópolis", state: "SP" } });
    }
  });

  it("pausado, vencido, esgotado ou sem serventia: o assistente nem oferece, e a compra recusa", async () => {
    const list = async () => (await adCoupons((await db.store.findUniqueOrThrow({ where: { id: storeId } })))).map((c) => c.code);
    await change({});
    expect(await list()).toEqual(["VOLTA5"]);
    for (const off of [{ active: false }, { endsAt: new Date(Date.now() - DAY) }, { maxUses: 3, uses: 3 }]) {
      await change(off);
      expect(await list()).toEqual([]);
      expect(await withCoupon()).toMatchObject({ ok: false, message: expect.stringMatching(/cupom/) });
    }
    // entrega grátis numa loja que não cobra entrega de ninguém
    await db.coupon.update({ where: { id: couponId }, data: { ...coupon.data, discountType: "FREE_DELIVERY" } });
    expect(await list()).toEqual([]);
    await db.coupon.update({ where: { id: couponId }, data: { discountType: "FIXED" } });
  });
});

describe("cancelar um destaque que ainda não foi pago", () => {
  const charge = () => db.transaction.findFirstOrThrow({ where: { storeId } });

  it("sem aviso de pagamento: cancela o destaque e a cobrança", async () => {
    await buy("HOME_HERO");
    expect(await cancelPromotion((await last()).id)).toMatchObject({ ok: true });
    expect((await last()).status).toBe("CANCELLED");
    expect((await charge()).status).toBe("CANCELLED");
  });

  it("a loja avisou “Já paguei”: não tira a cobrança da conferência do admin; a tela do pagamento, que avisa do risco, ainda cancela", async () => {
    await buy("HOME_HERO");
    const p = await last();
    await db.transaction.updateMany({ where: { promotionId: p.id }, data: { claimedAt: new Date() } });
    const r = await cancelPromotion(p.id);
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/Ver pagamento/) });
    expect((await last()).status).toBe("PENDING_PAYMENT");
    expect(await charge()).toMatchObject({ status: "PENDING", claimedAt: expect.any(Date) });

    await expect(cancelPayment((await charge()).id)).rejects.toThrow("NEXT_REDIRECT");
    expect((await last()).status).toBe("CANCELLED");
    expect((await charge()).status).toBe("CANCELLED");
  });
});
