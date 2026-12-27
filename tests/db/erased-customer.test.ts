/**
 * Quem apaga a conta e volta não repete cupom de primeira compra nem de uso único, por 12 meses.
 * Vai pelo caminho de verdade: pedido, exclusão e conta refeita. Lojas próprias, apagadas no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { OrderStatus } from "@prisma/client";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => undefined }));
// erro no meio da exclusão, depois de as marcas entrarem; e quantas vezes alguém pergunta por uma marca
const state = vi.hoisted(() => ({ failures: [] as Error[], asked: 0 }));
vi.mock("@/lib/ratings", async (orig) => {
  const real = await orig<typeof import("@/lib/ratings")>();
  return {
    ...real,
    recalcStoreRating: async (...a: Parameters<typeof real.recalcStoreRating>) => {
      const e = state.failures.shift();
      if (e) throw e;
      return real.recalcStoreRating(...a);
    },
  };
});
vi.mock("@/lib/erased-marks", async (orig) => {
  const real = await orig<typeof import("@/lib/erased-marks")>();
  return { ...real, markHashes: (...a: Parameters<typeof real.markHashes>) => (state.asked++, real.markHashes(...a)) };
});

const { eraseAccount } = await import("@/lib/account-deletion");
const { markExpiry, markHashes, purgeMarks } = await import("@/lib/erased-marks");
const { advanceOrder, cancelOrderByStore, createAppOrder, OrderError, PhoneCouponError } = await import("@/lib/orders");
const { acceptReferral, findReferralLink, friendCheck, myCoupons, referralCode } = await import("@/lib/referral");
const { couponPast } = await import("@/lib/coupon-past");

const TAG = `volta-${randomUUID().slice(0, 8)}`;
type U = { id: string; name: string; email: string; phone: string | null };
let ownerId = "";
type Shop = { id: string; slug: string; productId: string; welcome: string; once: string; onceId: string };
let shop: Shop, otherShop: Shop;
let n = 0;
const newPhone = () => `189917${String(10000 + n++)}`;
const newEmail = () => `${TAG}-${randomUUID().slice(0, 8)}@teste.vitraa`;
const select = { id: true, name: true, email: true, phone: true } as const;
/** a conta nasce com o e-mail provado; emailConfirmedAt: null = cadastro com senha, sem prova */
const user = (over: { email?: string; phone?: string | null; emailConfirmedAt?: Date | null } = {}): Promise<U> =>
  db.user.create({ data: { email: newEmail(), phone: newPhone(), name: "Ana Souza", passwordHash: "x", emailConfirmedAt: new Date(), ...over }, select });

async function newShop(): Promise<Shop> {
  const slug = `${TAG}-${++n}`;
  const cat = await db.category.findFirstOrThrow({ where: { slug: "lanches" } });
  const { id } = await db.store.create({
    data: {
      slug, name: `Loja ${slug}`, ownerId, categoryId: cat.id, status: "ACTIVE", city: "Rinópolis", state: "SP", pickupAvailable: true,
      referralEnabled: true, referralType: "PERCENT", referralValue: 10,
    },
    select: { id: true },
  });
  const coupon = (code: string, extra: object) =>
    db.coupon.create({ data: { storeId: id, code, title: code, discountType: "FIXED", discountValue: 100, ...extra }, select: { id: true, code: true } });
  const product = await db.product.create({ data: { storeId: id, name: "Lanche", price: 2000 }, select: { id: true } });
  const once = await coupon("UMAVEZ", { oncePerCustomer: true });
  return { id, slug, productId: product.id, welcome: (await coupon("PRIMEIRO", { oncePerCustomer: true, firstOrderOnly: true })).code, once: once.code, onceId: once.id };
}

const buy = async (u: U | null, coupon: string | null = null, o: { phone?: string; at?: Shop } = {}) =>
  (
    await createAppOrder(
      {
        idemKey: randomUUID(), storeId: (o.at ?? shop).id, lines: [{ productId: (o.at ?? shop).productId, qty: 1, note: "" }], mode: "PICKUP", coupon,
        customer: { name: "Ana Souza", phone: o.phone ?? u!.phone!, address: "", reference: "" }, payment: "CASH", changeFor: null,
      },
      u?.id ?? null,
    )
  ).id;
const finish = async (id: string, at = shop) => {
  for (const from of ["NEW", "ACCEPTED", "READY"] as OrderStatus[]) await advanceOrder(at.id, id, from);
};
/** compra, conclui e apaga a conta */
const leave = async (u: U, ...a: [coupon?: string | null, o?: { phone?: string; at?: Shop }]) => {
  await finish(await buy(u, ...a), a[1]?.at);
  expect((await eraseAccount(u.id)).ok).toBe(true);
};
const marked = (shopId: string, who: { phones?: string[]; emails?: string[] }) =>
  db.erasedMark.count({ where: { hash: { in: markHashes("CUSTOMER", shopId, who) } } });

const FIRST = /só para o primeiro pedido nesta loja\..*Tire o cupom e envie de novo\./;
const ONCE = "Você já usou este cupom. Tire o cupom e envie de novo.";

let before: string[] = [];
beforeAll(async () => {
  before = (await db.erasedMark.findMany({ select: { hash: true } })).map((m) => m.hash);
  ownerId = (await db.user.create({ data: { email: newEmail(), name: "Dona", passwordHash: "x", role: "MERCHANT" } })).id;
  shop = await newShop();
  otherShop = await newShop();
});
beforeEach(async () => {
  state.failures = [];
  await db.erasedMark.deleteMany({ where: { hash: { notIn: before } } });
});
afterAll(async () => {
  await db.erasedMark.deleteMany({ where: { hash: { notIn: before } } });
  const stores = { storeId: { in: [shop.id, otherShop.id] } };
  await db.order.deleteMany({ where: stores });
  await db.store.deleteMany({ where: { id: stores.storeId } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("cupom de primeira compra", () => {
  it("mesmo e-mail com outro WhatsApp não repete; sem cupom o pedido entra", async () => {
    const old = await user();
    await leave(old, shop.welcome);
    const back = await user({ email: old.email });
    const refused = buy(back, shop.welcome);
    await expect(refused).rejects.toThrow(FIRST);
    // pela conta, como quem já comprou com ela: não é resposta sobre o WhatsApp digitado
    await expect(refused).rejects.not.toBeInstanceOf(PhoneCouponError);
    expect(await buy(back)).toBeTruthy();
  });

  it("mesmo WhatsApp com outro e-mail não repete, com o número na conta ou só digitado", async () => {
    const old = await user();
    await leave(old);
    await expect(buy(await user({ phone: old.phone }), shop.welcome, { phone: newPhone() })).rejects.toThrow(FIRST);
    const typed = buy(await user({ phone: null }), shop.welcome, { phone: old.phone! });
    await expect(typed).rejects.toThrow(FIRST);
    // o número digitado pode ser de outra pessoa: a recusa pesa no limite de tentativas
    await expect(typed).rejects.toBeInstanceOf(PhoneCouponError);
  });

  it("vale para o WhatsApp de cada pedido, não só o da conta, e para o mesmo número escrito de outro jeito", async () => {
    const [a, b] = [newPhone(), newPhone()];
    const old = await user();
    await finish(await buy(old, null, { phone: a }));
    await leave(old, null, { phone: b });
    for (const phone of [a, b, `55${a}`, a.slice(0, 2) + a.slice(3)]) await expect(buy(await user({ phone }), shop.welcome, { phone: newPhone() })).rejects.toThrow(FIRST);
  });

  it("e-mail que ninguém provou que é seu não diz nada sobre a conta que saiu; com Google ou Apple ligado, vale", async () => {
    const old = await user();
    await leave(old, shop.welcome);
    const coupons = await db.coupon.findMany({ where: { storeId: shop.id, userId: null } });
    const nothing = { returning: false, usedCoupons: [] };
    const back = await user({ email: old.email, emailConfirmedAt: null });
    expect(await couponPast(back, shop.id, coupons)).toEqual(nothing);
    // Google ligado com outro e-mail não prova este
    const link = await db.oAuthAccount.create({ data: { userId: back.id, provider: "GOOGLE", subject: `${TAG}-g`, email: newEmail() } });
    expect(await couponPast(back, shop.id, coupons)).toEqual(nothing);
    await db.oAuthAccount.update({ where: { id: link.id }, data: { email: old.email.toUpperCase() } });
    expect((await couponPast(back, shop.id, coupons)).returning).toBe(true);
    await expect(buy(back, shop.welcome)).rejects.toThrow(FIRST);
  });

  it("outro cliente continua usando e outra loja não é afetada", async () => {
    const old = await user();
    await leave(old, shop.welcome);
    expect(await buy(await user(), shop.welcome)).toBeTruthy();
    const back = await user({ email: old.email, phone: old.phone });
    expect(await buy(back, otherShop.welcome, { at: otherShop })).toBeTruthy();
    expect(await buy(await user(), shop.once)).toBeTruthy();
  });

  it("pedido cancelado não marca", async () => {
    const old = await user();
    await cancelOrderByStore(shop.id, await buy(old, shop.welcome), "Acabou");
    expect((await eraseAccount(old.id)).ok).toBe(true);
    expect(await db.erasedMark.count({ where: { hash: { notIn: before } } })).toBe(0);
    expect(await buy(await user({ email: old.email, phone: old.phone }), shop.welcome)).toBeTruthy();
  });

  it("marca vencida não vale e sai na faxina; a que está no prazo fica", async () => {
    const [old, recent] = [await user(), await user()];
    await leave(old);
    await db.erasedMark.updateMany({ where: { hash: { notIn: before } }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await leave(recent);
    expect(await buy(await user({ email: old.email, phone: old.phone }), shop.welcome)).toBeTruthy();
    expect(await purgeMarks()).toBeGreaterThanOrEqual(2);
    expect(await marked(shop.id, { emails: [old.email], phones: [old.phone!] })).toBe(0);
    expect(await marked(shop.id, { emails: [recent.email], phones: [recent.phone!] })).toBe(2);
  });
});

describe("cupom de uma vez por cliente", () => {
  it("quem usou não usa de novo; quem só comprou na loja ainda pode usar", async () => {
    const old = await user();
    await leave(old, shop.once);
    await expect(buy(await user({ email: old.email }), shop.once)).rejects.toThrow(ONCE);
    const typed = buy(await user(), shop.once, { phone: old.phone! });
    await expect(typed).rejects.toThrow(ONCE);
    await expect(typed).rejects.toBeInstanceOf(PhoneCouponError);
    const plain = await user();
    await leave(plain);
    expect(await buy(await user({ email: plain.email, phone: plain.phone }), shop.once)).toBeTruthy();
  });
});

describe("a exclusão", () => {
  it("duas seguidas: a segunda, sem pedido nenhum, não solta o que a primeira marcou, e o prazo é renovado", async () => {
    const old = await user();
    await leave(old, shop.welcome);
    const back = await user({ email: old.email, phone: old.phone });
    expect((await eraseAccount(back.id)).ok).toBe(true);
    await db.erasedMark.updateMany({ where: { hash: { notIn: before } }, data: { expiresAt: new Date(Date.now() + 86_400_000) } });
    await leave(await user({ email: old.email, phone: old.phone }));
    const rows = await db.erasedMark.findMany({ where: { hash: { in: markHashes("CUSTOMER", shop.id, { emails: [old.email], phones: [old.phone] }) } } });
    expect(rows.map((r) => r.expiresAt)).toEqual([markExpiry(new Date()), markExpiry(new Date())]);
    await expect(buy(await user({ email: old.email }), shop.welcome)).rejects.toThrow(FIRST);
  });

  it("deu erro no meio: a conta e os pedidos ficam, sem marca; na nova tentativa por trava, marca uma vez", async () => {
    const old = await user();
    const id = await buy(old, shop.welcome);
    await finish(id);
    await db.review.create({ data: { storeId: shop.id, userId: old.id, rating: 5 } });
    state.failures = [new Error("banco fora do ar")];
    await expect(eraseAccount(old.id)).rejects.toThrow("banco fora do ar");
    expect(await db.erasedMark.count({ where: { hash: { notIn: before } } })).toBe(0);
    expect((await db.order.findUniqueOrThrow({ where: { id } })).userId).toBe(old.id);
    state.failures = [new Error("deadlock detected")];
    expect((await eraseAccount(old.id)).ok).toBe(true);
    // e-mail e WhatsApp, na loja e no cupom
    expect(await db.erasedMark.count({ where: { hash: { notIn: before } } })).toBe(4);
  });

  it("pedido que entra enquanto a conta sai: a exclusão espera e é recusada, e o pedido fica com o contato", async () => {
    const u = await user();
    let leaving: ReturnType<typeof eraseAccount> | undefined;
    const { id } = await db.$transaction(async (tx) => {
      const order = await tx.order.create({ data: { storeId: shop.id, userId: u.id, channel: "APP", status: "NEW", customerName: u.name, customerPhone: u.phone!, items: [], itemCount: 0, subtotal: 0, total: 0 }, select: { id: true } });
      leaving = eraseAccount(u.id);
      await new Promise((r) => setTimeout(r, 400));
      return order;
    });
    expect(await leaving).toMatchObject({ ok: false, message: expect.stringContaining("em andamento") });
    expect(await db.order.findUniqueOrThrow({ where: { id } })).toMatchObject({ userId: u.id, customerPhone: u.phone });
    await db.order.update({ where: { id }, data: { status: "COMPLETED" } });
    expect((await eraseAccount(u.id)).ok).toBe(true);
    expect(await marked(shop.id, { emails: [u.email], phones: [u.phone!] })).toBe(2);
  });

  it("conta que já saiu não manda pedido, nem a de lojista, que só fica sem dados", async () => {
    const gone = await user();
    expect((await eraseAccount(gone.id)).ok).toBe(true);
    const merchant = await user();
    await db.user.update({ where: { id: merchant.id }, data: { active: false } });
    for (const u of [gone, merchant]) {
      const refused = buy(u);
      await expect(refused).rejects.toBeInstanceOf(OrderError);
      await expect(refused).rejects.toThrow(/conta não está mais ativa/);
    }
  });

  it("duas contas com o mesmo WhatsApp apagadas juntas", async () => {
    const phone = newPhone();
    const both = await Promise.all([user({ phone }), user({ phone })]);
    for (const u of both) await finish(await buy(u));
    expect((await Promise.all(both.map((u) => eraseAccount(u.id)))).map((r) => r.ok)).toEqual([true, true]);
    expect(await marked(shop.id, { phones: [phone], emails: both.map((u) => u.email) })).toBe(3);
  });

  it("pedido sem cupom não pergunta por marca nenhuma", async () => {
    const u = await user();
    state.asked = 0;
    await buy(u);
    await buy(null, null, { phone: newPhone() });
    expect(state.asked).toBe(0);
  });
});

describe("telas", () => {
  it("a loja e a sacola escondem da conta refeita o que o envio recusaria", async () => {
    const coupons = await db.coupon.findMany({ where: { storeId: shop.id, userId: null } });
    const old = await user();
    expect(await couponPast(old, shop.id, coupons)).toEqual({ returning: false, usedCoupons: [] });
    await finish(await buy(old, shop.once));
    expect(await couponPast(old, shop.id, coupons)).toEqual({ returning: true, usedCoupons: ["UMAVEZ"] });
    expect((await eraseAccount(old.id)).ok).toBe(true);
    for (const same of [{ email: old.email }, { phone: old.phone }]) expect(await couponPast(await user(same), shop.id, coupons)).toEqual({ returning: true, usedCoupons: ["UMAVEZ"] });
    expect(await couponPast(await user(), shop.id, coupons)).toEqual({ returning: false, usedCoupons: [] });
    expect(await couponPast(null, shop.id, coupons)).toEqual({ returning: false, usedCoupons: [] });
  });
});

describe("indicação", () => {
  /** alguém que já pode indicar nesta loja */
  const inviter = async () => {
    const ana = await user();
    await finish(await buy(ana));
    return { ana, code: await referralCode(shop.slug, ana.id) };
  };
  const prizes = (u: U) => db.coupon.count({ where: { storeId: shop.id, userId: u.id } });

  it("quem apagou a conta e voltou não é amigo novo", async () => {
    const { code } = await inviter();
    const old = await user();
    await leave(old);
    for (const same of [{ email: old.email }, { phone: old.phone }]) {
      const back = await user(same);
      expect(await friendCheck((await findReferralLink(code))!, back)).toBe("CUSTOMER");
      await expect(acceptReferral(code, back)).rejects.toThrow("A indicação vale para quem ainda não pediu nesta loja.");
    }
    expect(await friendCheck((await findReferralLink(code))!, await user())).toBe("OK");
  });

  it("aceitou com dados novos, mas o pedido vai com o WhatsApp antigo: o cupom não entra e ninguém é premiado", async () => {
    const { ana, code } = await inviter();
    const old = await user();
    await leave(old);
    const back = await user();
    await acceptReferral(code, back);
    const [gift] = await db.coupon.findMany({ where: { userId: back.id } });
    await expect(buy(back, gift.code, { phone: old.phone! })).rejects.toBeInstanceOf(OrderError);
    await finish(await buy(back, null, { phone: old.phone! }));
    expect(await prizes(ana)).toBe(0);
    // o amigo novo de verdade continua valendo
    const leo = await user();
    await acceptReferral(code, leo);
    await finish(await buy(leo));
    expect(await prizes(ana)).toBe(1);
  });

  it("o perfil não mostra o presente que o envio recusaria", async () => {
    const { code } = await inviter();
    const old = await user();
    await leave(old);
    const back = await user({ phone: null });
    await acceptReferral(code, back);
    expect(await myCoupons(back.id)).toHaveLength(1);
    await db.user.update({ where: { id: back.id }, data: { phone: old.phone } });
    expect(await myCoupons(back.id)).toEqual([]);
  });
});
