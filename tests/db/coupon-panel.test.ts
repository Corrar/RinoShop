/** Cupom no painel: os avisos dizem a verdade sobre o cupom aparecer no app e sobre o anúncio que mostra o código. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";

let me = { id: "" };
class Redirect extends Error {}
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
vi.mock("@/lib/auth", () => ({
  requireMerchant: async () => ({ user: me, store: await db.store.findFirstOrThrow({ where: { ownerId: me.id }, include: { category: true } }) }),
}));

const { saveCoupon, toggleCouponActive } = await import("@/app/painel/cupons/actions");
const { adsWithCoupon } = await import("@/lib/queries/ad-coupons");

const TAG = `cupom-painel-${randomUUID().slice(0, 8)}`;
let storeId = "";
/** dia no relógio da loja, daqui a n dias */
const day = (n: number) => localDayKey(new Date(Date.now() + n * 86_400_000));

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } });
  me = await db.user.create({ data: { email: `${TAG}@teste.local`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId: me.id, categoryId: category.id, name: "Loja do cupom", city: "Rinópolis", state: "SP", status: "ACTIVE", deliveryAvailable: true, deliveryFee: 500 },
      select: { id: true },
    })
  ).id;
  // sem produto na sacola nenhum cupom aparece
  await db.product.create({ data: { storeId, name: "Bolo", price: 1000 } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

let n = 0;
/** salva um cupom e devolve a chave do aviso (?salvo=…) */
async function save(over: Record<string, string> = {}) {
  const fd = new FormData();
  const fields = { code: `CUPOM${++n}`, title: "Dez por cento", description: "", discountType: "PERCENT", discountValue: "10", minOrder: "", startsAt: day(0), endsAt: "", maxUses: "", active: "on", ...over };
  for (const [k, v] of Object.entries(fields)) if (v || k !== "active") fd.set(k, v);
  const to = await saveCoupon({ ok: false } as never, fd).then(
    (r) => JSON.stringify(r),
    (e: Error) => e.message,
  );
  return new URL(to, "https://x").searchParams.get("salvo");
}

describe("aviso depois de salvar", () => {
  it("vale agora, começa depois ou foi salvo desligado", async () => {
    expect(await save()).toBe("novo");
    expect(await save({ startsAt: day(5) })).toBe("agendado");
    expect(await save({ active: "" })).toBe("desligado");
  });

  it("loja sem produto à venda, ou só com remédio de receita: o cupom ainda não aparece", async () => {
    const set = (data: object) => db.product.updateMany({ where: { storeId }, data });
    await set({ available: false });
    expect(await save()).toBe("sem-produto");
    await set({ available: true, requiresPrescription: true });
    expect(await save()).toBe("sem-produto");
    await set({ requiresPrescription: false });
    expect(await save()).toBe("novo");
  });

  it("entrega grátis: avisa quando a loja não cobra entrega de ninguém", async () => {
    const free = { discountType: "FREE_DELIVERY", discountValue: "" };
    expect(await save(free)).toBe("novo");
    for (const [delivery, key] of [
      [{ deliveryAvailable: false }, "sem-entrega"],
      [{ deliveryAvailable: true, deliveryFee: 0 }, "gratis"],
      [{ deliveryAvailable: true, deliveryFee: null }, "a-combinar"],
      [{ deliveryAvailable: true, deliveryFee: null, deliveryZones: [{ neighborhood: "Centro", fee: 400 }] }, "novo"],
    ] as const) {
      await db.store.update({ where: { id: storeId }, data: { deliveryZones: [], ...delivery } as never });
      expect(await save(free)).toBe(key);
      // salva mesmo assim: a loja pode ligar a entrega ou mudar a taxa depois
      expect(await db.coupon.count({ where: { storeId, code: `CUPOM${n}` } })).toBe(1);
    }
  });

  it("loja que ainda não está no ar: não diz que o cupom já aparece", async () => {
    await db.store.update({ where: { id: storeId }, data: { status: "PENDING" } });
    expect(await save()).toBe("criado");
    await db.store.update({ where: { id: storeId }, data: { status: "ACTIVE", isTest: true } });
    expect(await save()).toBe("criado");
    await db.store.update({ where: { id: storeId }, data: { isTest: false } });
    expect(await save()).toBe("novo");
  });
});

describe("cupom que está num anúncio pago", () => {
  const at = (n: number) => new Date(Date.now() + n * 86_400_000);
  let adProductId = "";
  beforeAll(async () => {
    adProductId = (await db.adProduct.create({ data: { type: `TESTE_${TAG}`, name: "Banner teste", pricePerDay: 100 }, select: { id: true } })).id;
  });
  afterAll(async () => {
    await db.promotion.deleteMany({ where: { adProductId } });
    await db.adProduct.delete({ where: { id: adProductId } });
  });
  /** cupom novo com um anúncio de cada situação pedida */
  async function couponIn(...ads: { title: string; status: string; from: number; to: number }[]) {
    const c = await db.coupon.create({ data: { storeId, code: `ANUNCIO${++n}`, title: "Dez por cento", discountValue: 10 } });
    for (const a of ads)
      await db.promotion.create({
        data: { storeId, adProductId, couponId: c.id, title: a.title, status: a.status, startsAt: at(a.from), endsAt: at(a.to), days: 1, amount: 100 },
      });
    return c;
  }
  const live = { title: "Dez por cento só hoje", status: "ACTIVE", from: -1, to: 3 };

  it("conta o que está no ar, agendado ou em análise; o que acabou, foi recusado ou não foi pago, não", async () => {
    const c = await couponIn(
      live,
      { title: "Agendado", status: "ACTIVE", from: 5, to: 8 },
      { title: "Em análise", status: "PENDING_REVIEW", from: 1, to: 3 },
      { title: "Acabou", status: "ACTIVE", from: -9, to: -2 },
      { title: "Recusado", status: "REJECTED", from: -1, to: 3 },
      { title: "Sem pagar", status: "PENDING_PAYMENT", from: -1, to: 3 },
    );
    expect((await adsWithCoupon(c.id)).map((a) => a.title)).toEqual([live.title, "Em análise", "Agendado"]);
  });

  it("pausar avisa o nome do anúncio; ligar de novo, ou pausar um cupom sem anúncio, não avisa nada", async () => {
    const c = await couponIn(live);
    expect(await toggleCouponActive(c.id, false)).toMatchObject({ ok: true, message: expect.stringMatching(/Cupom pausado.*“Dez por cento só hoje”/) });
    expect(await toggleCouponActive(c.id, true)).toEqual({ ok: true });
    expect(await toggleCouponActive((await couponIn()).id, false)).toEqual({ ok: true });
  });

  it("salvar desligado, ou acabando antes do anúncio, também avisa", async () => {
    const c = await couponIn(live);
    const same = { id: c.id, code: c.code };
    expect(await save(same)).toBe("editado");
    expect(await save({ ...same, active: "" })).toBe("anuncio");
    expect(await save({ ...same, endsAt: day(1) })).toBe("anuncio");
    expect(await save({ ...same, endsAt: day(5) })).toBe("editado");
  });
});

describe("ligado ou pausado com a tela aberta há mais tempo", () => {
  const paused = (id: string, active: boolean) => db.coupon.update({ where: { id }, data: { active } });
  const row = (id: string) => db.coupon.findUniqueOrThrow({ where: { id }, select: { active: true, title: true } });

  const make = () => db.coupon.create({ data: { storeId, code: `CHAVE${++n}`, title: "Dez por cento", discountValue: 10 } });

  it("pausado em outro aparelho: mudar só o título não liga de novo", async () => {
    const c = await make();
    await paused(c.id, false);
    expect(await save({ id: c.id, code: c.code, title: "Título novo", activeBefore: "1" })).toBe("editado");
    expect(await row(c.id)).toEqual({ active: false, title: "Título novo" });
  });

  it("ligado em outro aparelho: mudar só o título não pausa", async () => {
    const c = await make();
    expect(await save({ id: c.id, code: c.code, active: "", activeBefore: "0" })).toBe("editado");
    expect((await row(c.id)).active).toBe(true);
  });

  it("quem mexeu na chave decide: ligar liga e pausar pausa", async () => {
    const c = await make();
    await paused(c.id, false);
    await save({ id: c.id, code: c.code, activeBefore: "0" });
    expect((await row(c.id)).active).toBe(true);
    await save({ id: c.id, code: c.code, active: "", activeBefore: "1" });
    expect((await row(c.id)).active).toBe(false);
  });
});
