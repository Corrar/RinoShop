/** Indique um amigo: quem pode, cupom pessoal, prêmio só no pedido concluído e as travas contra abuso. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { OrderStatus } from "@prisma/client";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => undefined }));

const { acceptReferral, findReferralLink, friendCheck, myCoupons, referralCode, referralOffer, referralReport } = await import("@/lib/referral");
const { FRIEND_DAYS, REFERRAL_MONTH_MAX, REWARD_DAYS } = await import("@/lib/referral-rules");
const { dayEnd, localDayKey } = await import("@/lib/dates");
const { advanceOrder, createAppOrder } = await import("@/lib/orders");
const { claimOrder } = await import("@/lib/claim-order");
const { activeCouponWhere, getStorePage } = await import("@/lib/queries/public");
const { eraseAccount } = await import("@/lib/account-deletion");
const { inviteStaff, acceptInvite } = await import("@/lib/staff");

const TAG = `ref-${randomUUID().slice(0, 8)}`;
type U = { id: string; name: string; phone: string | null };
let owner: U, ana: U;
let storeId = "", productId = "";
const slug = `${TAG}-loja`;
let n = 0;
const newPhone = () => `1899130${String(1000 + n++)}`;
const user = (name: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER", phone: string | null = newPhone()): Promise<U> =>
  db.user.create({ data: { email: `${TAG}-${randomUUID().slice(0, 8)}@teste.vitraa`, name, phone, passwordHash: "x", role }, select: { id: true, name: true, phone: true } });

const buy = async (u: U, opts: { coupon?: string | null; qty?: number; phone?: string } = {}) => {
  const o = await createAppOrder(
    {
      idemKey: randomUUID(), storeId, lines: [{ productId, qty: opts.qty ?? 1, note: "" }], mode: "PICKUP", coupon: opts.coupon ?? null,
      customer: { name: "Cliente Silva", phone: opts.phone ?? u.phone!, address: "", reference: "" }, payment: "CASH", changeFor: null,
    } as never,
    u.id,
  );
  return (o as { id: string }).id;
};
const finish = async (id: string) => {
  for (const from of ["NEW", "ACCEPTED", "READY"] as OrderStatus[]) await advanceOrder(storeId, id, from);
};
const couponsOf = (u: U) => db.coupon.findMany({ where: { storeId, userId: u.id }, orderBy: { createdAt: "asc" } });

beforeAll(async () => {
  owner = await user("Dona", "MERCHANT");
  const cat = await db.category.findFirstOrThrow({ where: { slug: "lanches" } });
  const s = await db.store.create({
    data: {
      slug, name: `Loja ${TAG}`, ownerId: owner.id, categoryId: cat.id, status: "ACTIVE", city: "Rinópolis", state: "SP", pickupAvailable: true, acceptingOrders: true, address: "Rua A, 1", neighborhood: "Centro", whatsapp: "18990000000",
      openingHours: JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]]))),
      referralEnabled: true, referralType: "PERCENT", referralValue: 10, referralMinOrder: 1500,
    } as never,
    select: { id: true },
  });
  storeId = s.id;
  productId = (await db.product.create({ data: { storeId, name: "Lanche", price: 2000 }, select: { id: true } })).id;
  ana = await user("Ana Souza");
  await finish(await buy(ana));
});
beforeEach(async () => {
  await db.referral.deleteMany({ where: { storeId } });
  await db.coupon.deleteMany({ where: { storeId } });
  await db.store.update({ where: { id: storeId }, data: { referralEnabled: true, referralValue: 10, state: "SP", status: "ACTIVE", deletedAt: null } });
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("quem pode indicar", () => {
  it("só quem já teve pedido concluído, com o programa ligado; o link é sempre o mesmo", async () => {
    expect((await referralOffer(storeId, ana.id))?.rules).toEqual({ discountType: "PERCENT", discountValue: 10, minOrder: 1500 });
    const novo = await user("Novo");
    expect(await referralOffer(storeId, novo.id)).toBeNull();
    await expect(referralCode(slug, novo.id)).rejects.toThrow();
    expect(await referralOffer(storeId, null)).toBeNull();
    expect(await referralCode(slug, ana.id)).toBe(await referralCode(slug, ana.id));
    await db.store.update({ where: { id: storeId }, data: { referralEnabled: false } });
    expect(await referralOffer(storeId, ana.id)).toBeNull();
  });
  it("loja suspensa ou que saiu do Vitraa: o pedido antigo não oferece um convite que daria erro", async () => {
    expect(await referralOffer(storeId, ana.id, true)).not.toBeNull();
    await db.store.update({ where: { id: storeId }, data: { status: "SUSPENDED" } });
    expect(await referralOffer(storeId, ana.id, true)).toBeNull();
    await db.store.update({ where: { id: storeId }, data: { status: "ACTIVE", deletedAt: new Date() } });
    expect(await referralOffer(storeId, ana.id, true)).toBeNull();
  });
  it("dono e equipe não participam", async () => {
    const code = await referralCode(slug, ana.id);
    const bia = await user("Bia");
    const { token } = await inviteStaff(storeId, "Bia", "ATTENDANT");
    await acceptInvite(token, bia.id);
    expect(await referralOffer(storeId, owner.id)).toBeNull();
    const link = (await findReferralLink(code))!;
    expect(await friendCheck(link, owner)).toBe("TEAM");
    expect(await friendCheck(link, bia)).toBe("TEAM");
  });
});

describe("aceitar o convite", () => {
  it("amigo novo ganha cupom pessoal: só a conta dele vê e usa", async () => {
    const leo = await user("Leo Dias");
    await acceptReferral(await referralCode(slug, ana.id), leo);
    const [c] = await couponsOf(leo);
    expect(c).toMatchObject({ discountType: "PERCENT", discountValue: 10, minOrder: 1500, maxUses: 1, firstOrderOnly: true, title: "Presente de Ana" });
    expect((await myCoupons(leo.id)).map((x) => x.id)).toEqual([c.id]);
    // não aparece para o público, nem dá para usar digitando o código em outra conta
    expect(await db.coupon.count({ where: { AND: [activeCouponWhere(), { storeId }] } })).toBe(0);
    expect((await getStorePage(slug))!.coupons).toEqual([]);
    const outro = await user("Outro");
    await expect(buy(outro, { coupon: c.code })).rejects.toThrow(/cupom/i);
    const id = await buy(leo, { coupon: c.code });
    expect(await db.order.findUnique({ where: { id }, select: { discount: true, couponId: true } })).toEqual({ discount: 200, couponId: c.id });
    expect(await myCoupons(leo.id)).toEqual([]);
  });
  it("código digitado em minúscula abre o mesmo convite", async () => {
    const code = await referralCode(slug, ana.id);
    expect((await findReferralLink(code.toLowerCase()))?.store.slug).toBe(slug);
    expect(await acceptReferral(` ${code.toLowerCase()} `, await user("Leo"))).toEqual({ slug });
  });
  it("esqueceu o cupom no primeiro pedido: ele sai do perfil, porque a loja não aceita mais; com o pedido cancelado, volta", async () => {
    const leo = await user("Leo");
    await acceptReferral(await referralCode(slug, ana.id), leo);
    const id = await buy(leo);
    expect(await myCoupons(leo.id)).toEqual([]);
    await db.order.update({ where: { id }, data: { status: "CANCELLED" } });
    expect(await myCoupons(leo.id)).toHaveLength(1);
  });
  it("recusa a própria pessoa, quem já é cliente e quem já aceitou; dois toques juntos dão um cupom só", async () => {
    const code = await referralCode(slug, ana.id);
    await expect(acceptReferral(code, ana)).rejects.toThrow(/próprio link/);
    // segunda conta com o mesmo WhatsApp de quem indicou
    await expect(acceptReferral(code, await user("Ana 2", "CUSTOMER", ana.phone))).rejects.toThrow(/próprio link/);
    // o mesmo WhatsApp, guardado com o zero do DDD ou com o 55
    for (const p of [`0${ana.phone}`, `55${ana.phone}`]) await expect(acceptReferral(code, await user("Ana 3", "CUSTOMER", p))).rejects.toThrow(/próprio link/);
    const antigo = await user("Antigo");
    await buy(antigo);
    await expect(acceptReferral(code, antigo)).rejects.toThrow(/ainda não pediu/);
    const leo = await user("Leo");
    const r = await Promise.allSettled([acceptReferral(code, leo), acceptReferral(code, leo)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await couponsOf(leo)).toHaveLength(1);
    await db.store.update({ where: { id: storeId }, data: { referralEnabled: false } });
    await expect(acceptReferral(code, await user("Tarde"))).rejects.toThrow(/não vale mais/);
  });
});

describe("prêmio de quem indicou", () => {
  const invite = async (name: string, phone?: string | null) => {
    const f = await user(name, "CUSTOMER", phone === undefined ? newPhone() : phone);
    await acceptReferral(await referralCode(slug, ana.id), f);
    return f;
  };
  it("só depois do pedido concluído, uma vez, com o desconto combinado no aceite", async () => {
    const leo = await invite("Leo Dias");
    await db.store.update({ where: { id: storeId }, data: { referralValue: 50 } });
    const id = await buy(leo);
    expect(await couponsOf(ana)).toEqual([]);
    await finish(id);
    expect(await couponsOf(ana)).toEqual([expect.objectContaining({ discountValue: 10, maxUses: 1, firstOrderOnly: false, title: "Você indicou Leo" })]);
    await finish(await buy(leo));
    expect(await couponsOf(ana)).toHaveLength(1);
    expect(await referralReport(storeId)).toMatchObject({ invited: 1, ordered: 1, rows: [{ friend: "Leo", by: "Ana", ordered: true }] });
    expect(await referralOffer(storeId, ana.id)).toMatchObject({ invited: 1, ordered: 1 });
    // quem já é cliente vê no perfil e usa o prêmio normalmente
    const [c] = await couponsOf(ana);
    expect((await myCoupons(ana.id)).map((x) => x.id)).toEqual([c.id]);
    const used = await buy(ana, { coupon: c.code });
    expect((await db.order.findUniqueOrThrow({ where: { id: used } })).discount).toBe(200);
  });
  it.each([
    ["SP", "America/Sao_Paulo"],
    ["MS", "America/Campo_Grande"],
  ] as const)("os dois cupons valem até o fim do último dia, no relógio da loja (%s)", async (state, tz) => {
    await db.store.update({ where: { id: storeId }, data: { state } });
    const leo = await invite("Leo");
    await finish(await buy(leo));
    const [gift] = await couponsOf(leo);
    const [prize] = await couponsOf(ana);
    const lastDay = (c: { createdAt: Date }, days: number) => dayEnd(localDayKey(new Date(c.createdAt.getTime() + days * 86_400_000), tz), tz);
    expect(gift.endsAt).toEqual(lastDay(gift, FRIEND_DAYS));
    expect(prize.endsAt).toEqual(lastDay(prize, REWARD_DAYS));
  });
  it("pedido do amigo feito sem conta e guardado depois de concluído também premia, uma vez", async () => {
    const guest = async (phone: string) =>
      (await createAppOrder(
        { idemKey: randomUUID(), storeId, lines: [{ productId, qty: 1, note: "" }], mode: "PICKUP", coupon: null, customer: { name: "Cliente Silva", phone, address: "", reference: "" }, payment: "CASH", changeFor: null } as never,
        null,
      )) as { id: string; token: string };
    const leo = await invite("Leo Dias");
    const o = await guest(leo.phone!);
    await finish(o.id);
    expect(await couponsOf(ana)).toEqual([]);
    expect((await claimOrder(o.id, o.token, leo.id)).ok).toBe(true);
    expect((await claimOrder(o.id, o.token, leo.id)).ok).toBe(true);
    expect(await couponsOf(ana)).toHaveLength(1);
    // guardado muito tempo depois: mesmo prazo do selo
    const bia = await invite("Bia");
    const old = await guest(bia.phone!);
    await finish(old.id);
    await db.order.update({ where: { id: old.id }, data: { completedAt: new Date(Date.now() - 40 * 86_400_000) } });
    expect((await claimOrder(old.id, old.token, bia.id)).ok).toBe(true);
    expect(await couponsOf(ana)).toHaveLength(1);
  });
  it("não premia pedido com o WhatsApp de quem indicou", async () => {
    const eu = await invite("Conta Falsa", null);
    await finish(await buy(eu, { phone: ana.phone! }));
    expect(await couponsOf(ana)).toEqual([]);
  });
  it("não premia abaixo do pedido mínimo, nem passa do limite do mês", async () => {
    await db.product.update({ where: { id: productId }, data: { price: 1000 } });
    const barato = await invite("Barato");
    await finish(await buy(barato));
    expect(await couponsOf(ana)).toEqual([]);
    await db.product.update({ where: { id: productId }, data: { price: 2000 } });
    const link = await db.referralLink.findFirstOrThrow({ where: { storeId, userId: ana.id } });
    for (let i = 0; i < REFERRAL_MONTH_MAX - 1; i++)
      await db.referral.create({ data: { storeId, linkId: link.id, friendId: (await user(`F${i}`)).id, discountType: "PERCENT", discountValue: 10, rewardedAt: new Date() } });
    // dois amigos concluindo juntos disputam a última vaga do mês
    const ids = [await buy(await invite("Um")), await buy(await invite("Dois"))];
    await Promise.all(ids.map(finish));
    expect(await couponsOf(ana)).toHaveLength(1);
  });
});

it("amigo premiado que apaga a conta não abre outra vaga no limite do mês", async () => {
  const code = await referralCode(slug, ana.id);
  const friends: U[] = [];
  const bring = async (i: number) => {
    const f = await user(`Amigo ${i}`);
    await acceptReferral(code, f);
    await finish(await buy(f));
    friends.push(f);
  };
  for (let i = 0; i < REFERRAL_MONTH_MAX; i++) await bring(i);
  expect(await couponsOf(ana)).toHaveLength(REFERRAL_MONTH_MAX);
  expect((await eraseAccount(friends[0].id)).ok).toBe(true);
  await bring(REFERRAL_MONTH_MAX);
  expect(await couponsOf(ana)).toHaveLength(REFERRAL_MONTH_MAX);
});

it("apagar a conta leva o link e os cupons pessoais, sem abrir o cupom para todos", async () => {
  const leo = await user("Leo");
  await acceptReferral(await referralCode(slug, ana.id), leo);
  expect((await eraseAccount(leo.id)).ok).toBe(true);
  expect(await db.coupon.count({ where: { storeId } })).toBe(0);
  expect(await db.referral.count({ where: { storeId } })).toBe(0);
});
