/**
 * O que o envio do pedido devolve para o aparelho (ação placeOrder): o estado de verdade do pedido que
 * já existia, se ele ficou na conta e o motivo em português quando recusa. Loja própria, apagada no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_LINES, TOO_MANY_LINES } from "@/lib/cart";
import { db } from "@/lib/db";
import { orderLimits } from "@/lib/order-limits";
import { cancelOrderByStore } from "@/lib/orders";
import { slotDay } from "@/lib/preferred-slot";
import { rateLimit, rateLimitStoreKey } from "@/lib/rate-limit";

let current: { id: string; role: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
// o aviso da loja e o endereço salvo saem depois da resposta: não são assunto daqui
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => undefined }));
let ip = "";
const visitors: string[] = [];
const phones = ["18990001000", "18990002000", "18990003000"];
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<typeof import("@/lib/rate-limit")>()), clientIp: async () => ip }));

const { placeOrder } = await import("@/app/(site)/loja/[slug]/actions");

const TAG = `envio-vt-${randomUUID().slice(0, 8)}`;
let ownerId = "";
let anaId = "";
let storeId = "";
let productId = "";

const bag = (over: Record<string, unknown> = {}) => ({
  idemKey: randomUUID(),
  storeId,
  lines: [{ productId, qty: 1, note: "" }],
  mode: "PICKUP",
  coupon: null,
  customer: { name: "Ana", phone: "18990001000", address: "", reference: "" },
  payment: "CASH",
  changeFor: null,
  ...over,
});

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dono", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  anaId = (await db.user.create({ data: { name: "Ana", email: `${TAG}-ana@teste.local`, passwordHash: "x" }, select: { id: true } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: category.id, name: "Envio Vitest", pickupAvailable: true }, select: { id: true } })).id;
  productId = (await db.product.create({ data: { storeId, name: "Bolo", price: 1000 }, select: { id: true } })).id;
});

beforeEach(() => {
  current = null;
  ip = randomUUID();
  visitors.push(ip);
});

afterAll(async () => {
  if (storeId) {
    await db.order.deleteMany({ where: { storeId } });
    await db.storeEvent.deleteMany({ where: { storeId } });
    await db.product.deleteMany({ where: { storeId } });
    await db.store.delete({ where: { id: storeId } });
  }
  await db.user.deleteMany({ where: { id: { in: [ownerId, anaId].filter(Boolean) } } });
  const people = [{ userId: anaId, ip: "", phone: "", storeId }, ...visitors.flatMap((v) => phones.map((phone) => ({ userId: null, ip: v, phone, storeId })))];
  await db.rateLimit.deleteMany({ where: { key: { in: people.flatMap((s) => orderLimits(s).map((l) => rateLimitStoreKey(l.key))) } } });
  await db.$disconnect();
});

describe("o que o envio devolve", () => {
  it("pedido novo não traz estado; reenvio de pedido cancelado diz que foi cancelado e não cria outro", async () => {
    const sent = bag();
    const first = await placeOrder(sent);
    expect(first).toMatchObject({ ok: true });
    expect(first).not.toHaveProperty("status");
    if (!first.ok) return;
    // a resposta se perdeu, e a loja cancelou antes de o cliente tocar de novo
    await cancelOrderByStore(storeId, first.orderId, "Acabou o bolo");
    const again = await placeOrder(sent);
    expect(again).toMatchObject({ ok: true, orderId: first.orderId, status: "CANCELLED" });
    expect(await db.order.count({ where: { idemKey: sent.idemKey } })).toBe(1);
  });

  it("diz se o pedido ficou na conta (a sessão pode ter acabado com a página aberta)", async () => {
    const guest = bag();
    expect(await placeOrder(guest)).toMatchObject({ ok: true, linked: false });
    current = { id: anaId, role: "CUSTOMER" };
    // entrou na conta antes de reenviar: o pedido gravado continua sem conta
    expect(await placeOrder(guest)).toMatchObject({ ok: true, linked: false });
    const mine = bag();
    expect(await placeOrder(mine)).toMatchObject({ ok: true, linked: true });
    expect(await placeOrder(mine)).toMatchObject({ ok: true, linked: true });
  });

  it("recusa diz o que mudar na sacola, não só 'Confira os dados do pedido'", async () => {
    const lines = Array.from({ length: MAX_LINES + 1 }, (_, i) => ({ productId, qty: 1, note: `item ${i}` }));
    expect(await placeOrder(bag({ lines }))).toEqual({ ok: false, message: TOO_MANY_LINES });
    expect(await placeOrder(bag({ changeFor: 10_000_01 }))).toEqual({ ok: false, message: "Confira o valor do troco." });
    // sacola que passou da meia-noite aberta: o dia escolhido já era
    expect(await placeOrder(bag({ preferredSlot: `${slotDay(new Date(), -1)}|EVENING` }))).toEqual({
      ok: false,
      message: "Esse dia já passou. Escolha outro dia ou horário.",
    });
    expect(await db.order.count({ where: { storeId, customerName: "Ana", itemCount: { gt: 1 } } })).toBe(0);
  });
});

describe("cupom já usado pelo WhatsApp digitado", () => {
  it("a resposta só sai para um pedido que entraria, e testar números gasta o limite da conta", async () => {
    const c = await db.coupon.create({ data: { storeId, code: "PRIMEIRO", title: "x", discountType: "FIXED", discountValue: 100, oncePerCustomer: true, firstOrderOnly: true } });
    const few = await db.product.create({ data: { storeId, name: "Torta", price: 1000, stock: 1 }, select: { id: true } });
    const lia = await db.user.create({ data: { name: "Lia", email: `${TAG}-lia@teste.local`, passwordHash: "x" }, select: { id: true } });
    const key = rateLimitStoreKey(orderLimits({ userId: lia.id, ip: "", phone: "", storeId })[0].key);
    try {
      const old = "18990003000", never = "18990004000";
      const with_ = (phone: string, over: Record<string, unknown> = {}) => bag({ coupon: c.code, customer: { name: "Lia", phone, address: "", reference: "" }, ...over });
      expect(await placeOrder(bag({ customer: { name: "Rui", phone: old, address: "", reference: "" } }))).toMatchObject({ ok: true });
      current = { id: lia.id, role: "CUSTOMER" };
      const short = { lines: [{ productId: few.id, qty: 5, note: "" }] };
      expect(await placeOrder(with_(old, short))).toEqual(await placeOrder(with_(never, short)));
      expect((await db.rateLimit.findUnique({ where: { key } }))?.count ?? 0).toBe(0);
      expect(await placeOrder(with_(old))).toMatchObject({ ok: false, message: expect.stringMatching(/primeiro pedido/) });
      expect((await db.rateLimit.findUniqueOrThrow({ where: { key } })).count).toBe(5);
      for (let i = 0; i < 5; i++) await placeOrder(with_(old));
      expect(await placeOrder(with_(old))).toMatchObject({ ok: false, message: expect.stringMatching(/Muitos pedidos/) });
      expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).uses).toBe(0);
    } finally {
      await db.rateLimit.deleteMany({ where: { key } });
      await db.coupon.delete({ where: { id: c.id } });
      await db.user.delete({ where: { id: lia.id } });
    }
  });
});

describe("limite de pedidos seguidos", () => {
  const from = (phone: string, over: Record<string, unknown> = {}) => bag({ customer: { name: "Ana", phone, address: "", reference: "" }, ...over });
  /** gasta as vagas da pessoa sem gravar 12 pedidos */
  const fill = async (phone: string) => {
    const [l] = orderLimits({ userId: null, ip, phone, storeId });
    await rateLimit(l.key, l.limit, l.windowSec, l.limit);
  };
  const used = async (phone: string) =>
    (await Promise.all(orderLimits({ userId: null, ip, phone, storeId }).map((l) => db.rateLimit.findUnique({ where: { key: rateLimitStoreKey(l.key) } })))).map((r) => r?.count ?? 0);

  it("tentativa recusada não conta: depois de 15 recusas a pessoa ainda envia", async () => {
    const refused = from(phones[0], { mode: "DELIVERY" });
    for (let i = 0; i < 15; i++) expect(await placeOrder({ ...refused, idemKey: randomUUID() })).toMatchObject({ ok: false, message: expect.not.stringContaining("seguidos") });
    expect(await used(phones[0])).toEqual([0, 0, 0]);
    expect(await placeOrder(from(phones[0]))).toMatchObject({ ok: true });
    expect(await used(phones[0])).toEqual([1, 1, 1]);
  });

  it("reenvio do mesmo pedido não conta, e passa mesmo com o limite cheio", async () => {
    const sent = from(phones[0]);
    const first = await placeOrder(sent);
    await placeOrder(sent);
    expect(await used(phones[0])).toEqual([1, 1, 1]);
    await fill(phones[0]);
    const again = await placeOrder(sent);
    expect(first.ok && again.ok && again.orderId === first.orderId).toBe(true);
  });

  it("limite de uma pessoa não trava outra no mesmo Wi-Fi", async () => {
    await fill(phones[0]);
    const before = await used(phones[0]);
    expect(await placeOrder(from(phones[0]))).toMatchObject({ ok: false, message: expect.stringMatching(/^Muitos pedidos seguidos\. Tente de novo em \d+ minutos\.$/) });
    expect(await used(phones[0])).toEqual(before);
    expect(await placeOrder(from(phones[1]))).toMatchObject({ ok: true });
  });
});
