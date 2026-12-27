/**
 * Pedidos contra o banco (precisa de DATABASE_URL com o seed: `npm run db:reset`).
 * Usa a loja "acai-tropical" e devolve tudo como estava no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { TERMS_VERSION } from "@/lib/legal";
import {
  advanceOrder,
  cancelOrderByCustomer,
  cancelOrderByStore,
  createAppOrder,
  getTrackedOrder,
  hashOrderToken,
  priceOrder,
  trackingSnapshot,
  watchOrder,
} from "@/lib/orders";
import { notifyOrderStatus, orderStatusPush, remindStoreIfWaiting } from "@/lib/push";
import { applyLowerGoal } from "@/lib/loyalty-server";
import { slotDay } from "@/lib/preferred-slot";
import type { StoreKind } from "@/lib/verticals";

const NAME = "Teste Vitest";
const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));

let store: { id: string; openingHours: string; acceptingOrders: boolean; pickupAvailable: boolean };
let product: { id: string; price: number; promoPrice: number | null };
let other: { id: string };
const coupons: string[] = [];

async function newCoupon(data: { maxUses?: number | null; oncePerCustomer?: boolean; discountValue?: number; firstOrderOnly?: boolean }) {
  const c = await db.coupon.create({
    data: {
      storeId: store.id,
      code: `VT${randomUUID().slice(0, 6).toUpperCase()}`,
      title: "Teste",
      discountType: "FIXED",
      discountValue: data.discountValue ?? 100,
      maxUses: data.maxUses ?? null,
      oncePerCustomer: data.oncePerCustomer ?? true,
      firstOrderOnly: data.firstOrderOnly ?? false,
    },
  });
  coupons.push(c.id);
  return c;
}

function place(phone: string, coupon: string | null = null, userId: string | null = null) {
  return createAppOrder(
    {
      idemKey: randomUUID(),
      storeId: store.id,
      lines: [{ productId: product.id, qty: 2, note: "" }],
      mode: "PICKUP",
      coupon,
      customer: { name: NAME, phone, address: "", reference: "" },
      payment: "PIX",
      changeFor: null,
    },
    userId,
  );
}

beforeAll(async () => {
  store = await db.store.findFirstOrThrow({
    where: { slug: "acai-tropical" },
    select: { id: true, openingHours: true, acceptingOrders: true, pickupAvailable: true },
  });
  product = await db.product.findFirstOrThrow({
    where: { storeId: store.id, available: true },
    select: { id: true, price: true, promoPrice: true },
  });
  other = await db.store.findFirstOrThrow({ where: { id: { not: store.id }, products: { some: {} } }, select: { id: true } });
  await db.store.update({ where: { id: store.id }, data: { openingHours: allDay, acceptingOrders: true, pickupAvailable: true } });
});

afterAll(async () => {
  await db.order.deleteMany({ where: { customerName: NAME } });
  await db.coupon.deleteMany({ where: { id: { in: coupons } } });
  await db.store.update({
    where: { id: store.id },
    data: { openingHours: store.openingHours, acceptingOrders: store.acceptingOrders, pickupAvailable: store.pickupAvailable },
  });
  await db.$disconnect();
});

describe("priceOrder", () => {
  it("usa o preço do catálogo (o navegador não manda preço)", async () => {
    const p = await priceOrder({ storeId: store.id, lines: [{ productId: product.id, qty: 3, note: "" }], mode: "PICKUP", coupon: null });
    const unit = product.promoPrice != null && product.promoPrice < product.price ? product.promoPrice : product.price;
    expect(p.items[0].unitPrice).toBe(unit);
    expect(p.subtotal).toBe(unit * 3);
    expect(p.total).toBe(unit * 3);
  });

  it("remédio de receita não é vendido pelo app: o pedido é recusado e manda falar com a farmácia", async () => {
    const rx = await db.product.create({
      data: { storeId: store.id, name: "Teste Vitest receita", price: 1000, promoPrice: 500, requiresPrescription: true, section: "Teste" },
      select: { id: true },
    });
    try {
      await expect(
        priceOrder({
          storeId: store.id,
          lines: [
            { productId: product.id, qty: 1, note: "" },
            { productId: rx.id, qty: 2, note: "" },
          ],
          mode: "PICKUP",
          coupon: null,
        }),
      ).rejects.toThrow(/Teste Vitest receita precisa de receita.*WhatsApp/);
    } finally {
      await db.product.delete({ where: { id: rx.id } });
    }
  });

  it("produto de outra loja não entra no pedido", async () => {
    const foreign = await db.product.findFirstOrThrow({ where: { storeId: other.id }, select: { id: true } });
    await expect(
      priceOrder({ storeId: store.id, lines: [{ productId: foreign.id, qty: 1, note: "" }], mode: "PICKUP", coupon: null }),
    ).rejects.toThrow(/Nenhum item/);
  });

  it("cupom que não existe marca couponGone (o pedido é recusado)", async () => {
    const p = await priceOrder({ storeId: store.id, lines: [{ productId: product.id, qty: 1, note: "" }], mode: "PICKUP", coupon: "NAOEXISTE" });
    expect(p.couponGone).toBe(true);
    await expect(place("18990000050", "NAOEXISTE")).rejects.toThrow(/não está mais disponível/);
  });
});

describe("cupom", () => {
  // cupom de uso único só vale com conta: os testes usam contas de teste
  const users: string[] = [];
  async function newUser() {
    const u = await db.user.create({
      data: { name: NAME, email: `vitest-${randomUUID().slice(0, 8)}@exemplo.test`, passwordHash: "x" },
      select: { id: true },
    });
    users.push(u.id);
    return u.id;
  }
  afterAll(async () => {
    await db.order.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("gasta 1 uso no pedido e grava o cupom no pedido", async () => {
    const c = await newCoupon({ maxUses: 5 });
    const o = await place("18990000001", c.code, await newUser());
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).uses).toBe(1);
    expect(await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { couponId: true, discount: true, termsVersion: true } })).toEqual({
      couponId: c.id,
      discount: 100,
      termsVersion: TERMS_VERSION,
    });
  });

  it("uso único por cliente: a mesma conta ou o mesmo WhatsApp não usa de novo", async () => {
    const c = await newCoupon({ maxUses: 5 });
    const [a, b] = [await newUser(), await newUser()];
    await place("18990000002", c.code, a);
    await expect(place("18990000012", c.code, a)).rejects.toThrow(/já usou/);
    await expect(place("18990000002", c.code, b)).rejects.toThrow(/já usou/);
    await expect(place("18990000003", c.code, b)).resolves.toBeTruthy();
  });

  it("uso único sem conta: não vale (trocar o WhatsApp burlaria o limite)", async () => {
    const c = await newCoupon({ maxUses: 5 });
    const p = await priceOrder({ storeId: store.id, lines: [{ productId: product.id, qty: 2, note: "" }], mode: "PICKUP", coupon: c.code });
    expect(p.couponNeedsLogin).toBe(true);
    expect(p.couponId).toBeNull();
    expect(p.discount).toBe(0);
    await expect(place("18990000005", c.code)).rejects.toThrow(/Entre na sua conta/);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).uses).toBe(0);
    // cupom liberado para todos (sem uso único) continua valendo sem conta
    const open = await newCoupon({ maxUses: 5, oncePerCustomer: false });
    await expect(place("18990000005", open.code)).resolves.toBeTruthy();
  });

  it("5 pedidos ao mesmo tempo num cupom de 1 uso: só 1 entra", async () => {
    const c = await newCoupon({ maxUses: 1, oncePerCustomer: false });
    const res = await Promise.allSettled([1, 2, 3, 4, 5].map((i) => place(`1899000010${i}`, c.code)));
    expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).uses).toBe(1);
  });

  it("cancelar devolve o uso", async () => {
    const c = await newCoupon({ maxUses: 1 });
    const u = await newUser();
    const o = await place("18990000004", c.code, u);
    await cancelOrderByCustomer(o.id, o.token, u);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).uses).toBe(0);
    await expect(place("18990000004", c.code, u)).resolves.toBeTruthy();
  });

  it("cancelar pela loja devolve estoque e tira o pedido do 'Mais pedidos'", async () => {
    const original = (await db.product.findUniqueOrThrow({ where: { id: product.id }, select: { stock: true, available: true } }));
    await db.product.update({ where: { id: product.id }, data: { stock: 5 } });
    try {
      const events = () => db.storeEvent.count({ where: { storeId: store.id, type: "PRODUCT_ORDER", refId: product.id } });
      const before = await events();
      const o = await place("18990000007");
      expect((await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(3);
      expect(await events()).toBe(before + 1);
      await cancelOrderByStore(store.id, o.id, "Acabou");
      expect((await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(5);
      expect(await events()).toBe(before);
      // de novo: já cancelado, nada muda
      await expect(cancelOrderByStore(store.id, o.id, "Acabou")).rejects.toThrow(/finalizado/);
      expect((await db.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(5);
    } finally {
      await db.product.update({ where: { id: product.id }, data: original });
    }
  });
});

describe("loja fechada", () => {
  it("fora do horário recusa; sem horário cadastrado aceita", async () => {
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    const h = (n: number) => `${String((now.getHours() + n) % 24).padStart(2, "0")}:00`;
    await db.store.update({ where: { id: store.id }, data: { openingHours: JSON.stringify({ [String(now.getDay())]: [[h(2), h(3)]] }) } });
    await expect(place("18990000009")).rejects.toThrow(/fechada/);
    await db.store.update({ where: { id: store.id }, data: { openingHours: "{}" } });
    await expect(place("18990000009")).resolves.toBeTruthy();
    await db.store.update({ where: { id: store.id }, data: { openingHours: allDay } });
  });

  it("loja com pedidos pausados recusa", async () => {
    await db.store.update({ where: { id: store.id }, data: { acceptingOrders: false } });
    await expect(place("18990000010")).rejects.toThrow(/pausou/);
    await db.store.update({ where: { id: store.id }, data: { acceptingOrders: true } });
  });
});

describe("permissões do pedido", () => {
  it("outra loja não mexe no pedido", async () => {
    const o = await place("18990000020");
    await expect(advanceOrder(other.id, o.id, "NEW")).rejects.toThrow();
    await expect(cancelOrderByStore(other.id, o.id, "teste")).rejects.toThrow();
    expect(await advanceOrder(store.id, o.id, "NEW")).toBe("ACCEPTED");
  });

  it("dois cliques no mesmo passo não pulam etapa", async () => {
    const o = await place("18990000021");
    const r = await Promise.allSettled([advanceOrder(store.id, o.id, "NEW"), advanceOrder(store.id, o.id, "NEW")]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("ACCEPTED");
  });

  it("cliente sem o token certo não cancela; depois de aceito, não cancela mais", async () => {
    const o = await place("18990000022");
    await expect(cancelOrderByCustomer(o.id, "token-errado", null)).rejects.toThrow(/não encontrado/);
    await expect(cancelOrderByCustomer(o.id, null, "outro-usuario")).rejects.toThrow(/não encontrado/);
    await advanceOrder(store.id, o.id, "NEW");
    await expect(cancelOrderByCustomer(o.id, o.token, null)).rejects.toThrow(/já aceitou/);
  });

  it("mesmo idemKey não cria pedido duplicado", async () => {
    const input = {
      idemKey: randomUUID(),
      storeId: store.id,
      lines: [{ productId: product.id, qty: 1, note: "" }],
      mode: "PICKUP" as const,
      coupon: null,
      customer: { name: NAME, phone: "18990000030", address: "", reference: "" },
      payment: "PIX" as const,
      changeFor: null,
    };
    const [a, b] = [await createAppOrder(input, null), await createAppOrder(input, null)];
    expect(b.id).toBe(a.id);
    expect(b.token).toBe(a.token); // o reenvio recebe o mesmo link
  });

  it("dois envios ao mesmo tempo com o mesmo idemKey viram um pedido só", async () => {
    const input = {
      idemKey: randomUUID(),
      storeId: store.id,
      lines: [{ productId: product.id, qty: 1, note: "" }],
      mode: "PICKUP" as const,
      coupon: null,
      customer: { name: NAME, phone: "18990000031", address: "", reference: "" },
      payment: "PIX" as const,
      changeFor: null,
    };
    const results = await Promise.all([1, 2, 3].map(() => createAppOrder(input, null)));
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(new Set(results.map((r) => r.token)).size).toBe(1);
    expect(await db.order.count({ where: { idemKey: input.idemKey } })).toBe(1);
  });
});

describe("modelo do pedido", () => {
  it("grava os itens em OrderItem e só o hash do token", async () => {
    const o = await place("18990000040");
    const saved = await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { tokenHash: true, lines: true } });
    expect(saved.tokenHash).toBe(hashOrderToken(o.token));
    expect(saved.tokenHash).not.toContain(o.token);
    expect(saved.lines).toHaveLength(1);
    expect(saved.lines[0]).toMatchObject({ productId: product.id, qty: 2 });
  });

  it("o link do pedido abre com o token e não abre com o hash", async () => {
    const o = await place("18990000041");
    expect(await getTrackedOrder(o.id, o.token, null)).toMatchObject({ id: o.id });
    expect(await getTrackedOrder(o.id, hashOrderToken(o.token), null)).toBeNull();
    expect(await getTrackedOrder(o.id, null, null)).toBeNull();
  });

  it("apagar de vez uma loja com pedidos é bloqueado (pedidos não somem em cascata)", async () => {
    await place("18990000042");
    await expect(db.store.delete({ where: { id: store.id } })).rejects.toThrow();
    expect(await db.store.count({ where: { id: store.id } })).toBe(1);
  });
});

describe("aviso ao cliente (push)", () => {
  // endereço local: nunca é chamado (não é serviço de push), o teste não sai da máquina
  const sub = (n: number) => ({ endpoint: `https://127.0.0.1:9/push/${n}`, p256dh: "B".repeat(87), auth: "A".repeat(22) });

  it("só quem tem o link inscreve; pedido encerrado apaga as inscrições", async () => {
    const o = await place("18990000070");
    await expect(watchOrder(o.id, "errado", null, sub(1))).rejects.toThrow(/não encontrado/);
    await watchOrder(o.id, o.token, null, sub(1));
    await watchOrder(o.id, o.token, null, sub(1)); // repetir não duplica
    expect(await db.orderWatch.count({ where: { orderId: o.id } })).toBe(1);

    await advanceOrder(store.id, o.id, "NEW");
    // endereço fora dos serviços de push: o servidor não chama e descarta a inscrição (anti-SSRF)
    await notifyOrderStatus(o.id);
    expect(await db.orderWatch.count({ where: { orderId: o.id } })).toBe(0);

    await watchOrder(o.id, o.token, null, sub(3));
    await cancelOrderByStore(store.id, o.id, "Acabou o açaí");
    await notifyOrderStatus(o.id);
    expect(await db.orderWatch.count({ where: { orderId: o.id } })).toBe(0);
    await expect(watchOrder(o.id, o.token, null, sub(2))).rejects.toThrow(/já terminou/);
  });

  it("pedido parado sem aceite: lembra a loja uma vez, só depois de 5 min e só se ainda estiver novo", async () => {
    const o = await place("18990000071");
    expect(await remindStoreIfWaiting(o.id)).toBe(false); // recém-feito
    await db.order.update({ where: { id: o.id }, data: { createdAt: new Date(Date.now() - 6 * 60_000) } });
    const [a, b] = await Promise.all([remindStoreIfWaiting(o.id), remindStoreIfWaiting(o.id)]);
    expect([a, b].filter(Boolean)).toHaveLength(1); // duas consultas juntas: um lembrete só
    expect(await remindStoreIfWaiting(o.id)).toBe(false);
    const tracked = await getTrackedOrder(o.id, o.token, null);
    expect(trackingSnapshot(tracked!).storeReminded).toBe(true);

    const accepted = await place("18990000072");
    await db.order.update({ where: { id: accepted.id }, data: { createdAt: new Date(Date.now() - 20 * 60_000) } });
    await advanceOrder(store.id, accepted.id, "NEW");
    expect(await remindStoreIfWaiting(accepted.id)).toBe(false); // loja já aceitou
  });

  it("texto do aviso por status", () => {
    const base = { mode: "DELIVERY", storeName: "Açaí", etaMinutes: 30, cancelledBy: null, cancelReason: null };
    expect(orderStatusPush({ ...base, status: "ACCEPTED" })?.body).toMatch(/30 min/);
    expect(orderStatusPush({ ...base, status: "READY" })?.title).toMatch(/saiu para entrega/);
    expect(orderStatusPush({ ...base, mode: "PICKUP", status: "READY" })?.title).toMatch(/pronto/);
    expect(orderStatusPush({ ...base, status: "CANCELLED", cancelledBy: "CUSTOMER" })).toBeNull();
    expect(orderStatusPush({ ...base, status: "NEW" })).toBeNull();
    expect(orderStatusPush({ ...base, status: "COMPLETED", loyalty: "Faltam 3 compras para ganhar 40% off" })?.body).toBe(
      "+1 selo no cartão fidelidade. Faltam 3 compras para ganhar 40% off.",
    );
    // "Bom apetite" só em loja de comida; serviço não é "retirado"
    const done = (kind: StoreKind) => orderStatusPush({ ...base, mode: "PICKUP", status: "COMPLETED", kind });
    expect(done("food")).toEqual({ title: "Pedido retirado", body: "Bom apetite! Açaí quer saber como foi." });
    expect(done("fashion")).toEqual({ title: "Pedido retirado", body: "Açaí quer saber como foi." });
    expect(done("retail")?.body).not.toMatch(/apetite/);
    expect(done("service")).toEqual({ title: "Atendimento concluído", body: "Açaí quer saber como foi." });
  });
});

describe("taxa por bairro", () => {
  it("cobra a taxa do bairro e recusa bairro fora da área", async () => {
    const before = await db.store.findUniqueOrThrow({
      where: { id: store.id },
      select: { deliveryAvailable: true, deliveryFee: true, deliveryZones: true, deliveryZonesOnly: true },
    });
    await db.store.update({
      where: { id: store.id },
      data: { deliveryAvailable: true, deliveryFee: 700, deliveryZones: [{ neighborhood: "Vila Nova", fee: 300 }], deliveryZonesOnly: false },
    });
    try {
      const lines = [{ productId: product.id, qty: 1, note: "" }];
      const zone = await priceOrder({ storeId: store.id, lines, mode: "DELIVERY", coupon: null, neighborhood: "vila nova" });
      expect(zone.deliveryCharged).toBe(300);
      const other = await priceOrder({ storeId: store.id, lines, mode: "DELIVERY", coupon: null, neighborhood: "Centro" });
      expect(other.deliveryCharged).toBe(700);

      await db.store.update({ where: { id: store.id }, data: { deliveryZonesOnly: true } });
      const order = (neighborhood: string) =>
        createAppOrder(
          {
            idemKey: randomUUID(),
            storeId: store.id,
            lines,
            mode: "DELIVERY",
            coupon: null,
            neighborhood,
            customer: { name: NAME, phone: "18990000080", address: "Rua das Flores, 10 — " + neighborhood, reference: "" },
            payment: "PIX",
            changeFor: null,
          },
          null,
        );
      await expect(order("Centro")).rejects.toThrow(/não entrega no bairro Centro/);
      const ok = await order("Vila Nova");
      expect(await db.order.findUniqueOrThrow({ where: { id: ok.id }, select: { neighborhood: true, deliveryCharged: true } })).toEqual({
        neighborhood: "Vila Nova",
        deliveryCharged: 300,
      });
      // a taxa é de um bairro e o endereço diz outro: a loja entregaria longe pelo preço de perto
      await db.store.update({ where: { id: store.id }, data: { deliveryZonesOnly: false } });
      const to = (neighborhood: string, address: string) =>
        createAppOrder(
          { idemKey: randomUUID(), storeId: store.id, lines, mode: "DELIVERY", coupon: null, neighborhood, customer: { name: NAME, phone: "18990000080", address, reference: "" }, payment: "PIX", changeFor: null },
          null,
        );
      await expect(to("Vila Nova", "Rua Longe, 9 — Jardim Distante")).rejects.toThrow(/Confira o bairro/);
      await expect(to("", "Rua Longe, 9 — Jardim Distante")).rejects.toThrow(/Confira o bairro/);
      await expect(to("Vila Nova", "Rua Longe, 9 — Parque Vila Nova")).rejects.toThrow(/Confira o bairro/);
      const plain = await to("Vila Nova", "Rua Longe, 9");
      expect((await db.order.findUniqueOrThrow({ where: { id: plain.id }, select: { address: true } })).address).toBe("Rua Longe, 9 — Vila Nova");
      await to("VILA  NOVA", "Rua A — fundos, 2 — Vila Nova");
    } finally {
      await db.store.update({ where: { id: store.id }, data: { ...before, deliveryZones: before.deliveryZones ?? [] } });
    }
  });
});

describe("adicionais", () => {
  it("soma o preço das opções no servidor, grava a escolha e recusa escolha inválida", async () => {
    const before = await db.product.findUniqueOrThrow({ where: { id: product.id }, select: { options: true } });
    await db.product.update({
      where: { id: product.id },
      data: {
        options: [
          { id: "tam", name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "P", price: 0 }, { id: "g", name: "G", price: 500 }] },
          { id: "extra", name: "Adicionais", min: 0, max: 2, choices: [{ id: "leite", name: "Leite em pó", price: 250 }, { id: "nutella", name: "Nutella", price: 600 }] },
        ],
      },
    });
    try {
      const unit = product.promoPrice != null && product.promoPrice < product.price ? product.promoPrice : product.price;
      const lines = [{ productId: product.id, qty: 2, note: "", options: ["g", "nutella"] }];
      const p = await priceOrder({ storeId: store.id, lines, mode: "PICKUP", coupon: null });
      expect(p.items[0].unitPrice).toBe(unit + 1100);
      expect(p.subtotal).toBe((unit + 1100) * 2);

      await expect(
        priceOrder({ storeId: store.id, lines: [{ productId: product.id, qty: 1, note: "" }], mode: "PICKUP", coupon: null }),
      ).rejects.toThrow(/opções de .* mudaram/);
      await expect(
        priceOrder({ storeId: store.id, lines: [{ productId: product.id, qty: 1, note: "", options: ["p", "inventado"] }], mode: "PICKUP", coupon: null }),
      ).rejects.toThrow(/opções de .* mudaram/);

      const o = await createAppOrder(
        {
          idemKey: randomUUID(),
          storeId: store.id,
          lines,
          mode: "PICKUP",
          coupon: null,
          customer: { name: NAME, phone: "18990000090", address: "", reference: "" },
          payment: "PIX",
          changeFor: null,
        },
        null,
      );
      const saved = await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { total: true, lines: true } });
      expect(saved.total).toBe((unit + 1100) * 2);
      expect(saved.lines[0].options).toEqual([
        { id: "g", group: "Tamanho", name: "G", price: 500 },
        { id: "nutella", group: "Adicionais", name: "Nutella", price: 600 },
      ]);
    } finally {
      await db.product.update({ where: { id: product.id }, data: { options: before.options ?? [] } });
    }
  });
});

describe("cartão fidelidade", () => {
  const YESTERDAY = () => new Date(Date.now() - 36 * 3_600_000);
  let user: { id: string };
  let saved: { loyaltyEnabled: boolean; loyaltyGoal: number; loyaltyRewardPercent: number; loyaltyMaxDiscount: number | null; loyaltyMinOrder: number | null };

  const order = (opts: { useReward?: boolean; coupon?: string | null } = {}) =>
    createAppOrder(
      {
        idemKey: randomUUID(),
        storeId: store.id,
        lines: [{ productId: product.id, qty: 2, note: "" }],
        mode: "PICKUP",
        coupon: opts.coupon ?? null,
        useReward: opts.useReward,
        customer: { name: NAME, phone: "18990000077", address: "", reference: "" },
        payment: "PIX",
        changeFor: null,
      },
      user.id,
    );
  const complete = async (id: string) => {
    await advanceOrder(store.id, id, "NEW");
    await advanceOrder(store.id, id, "ACCEPTED");
    await advanceOrder(store.id, id, "READY");
  };
  const card = () => db.loyaltyCard.findUnique({ where: { storeId_userId: { storeId: store.id, userId: user.id } } });
  // "volta no dia seguinte": o selo de ontem não bloqueia o de hoje
  const nextDay = () => db.loyaltyCard.updateMany({ where: { storeId: store.id, userId: user.id }, data: { lastStampAt: YESTERDAY() } });

  beforeAll(async () => {
    saved = await db.store.findUniqueOrThrow({
      where: { id: store.id },
      select: { loyaltyEnabled: true, loyaltyGoal: true, loyaltyRewardPercent: true, loyaltyMaxDiscount: true, loyaltyMinOrder: true },
    });
    await db.store.update({
      where: { id: store.id },
      data: { loyaltyEnabled: true, loyaltyGoal: 3, loyaltyRewardPercent: 40, loyaltyMaxDiscount: null, loyaltyMinOrder: null },
    });
    user = await db.user.create({
      data: { name: NAME, email: `vitest-${randomUUID().slice(0, 8)}@exemplo.test`, passwordHash: "x" },
      select: { id: true },
    });
  });

  afterAll(async () => {
    await db.order.deleteMany({ where: { userId: user.id } });
    await db.user.delete({ where: { id: user.id } });
    await db.store.update({ where: { id: store.id }, data: saved });
  });

  it("1 selo por pedido concluído, no máximo 1 por dia", async () => {
    const a = await order();
    await complete(a.id);
    expect((await card())?.stamps).toBe(1);

    const b = await order();
    await complete(b.id);
    expect((await card())?.stamps).toBe(1);
    expect((await db.order.findUniqueOrThrow({ where: { id: b.id } })).loyaltyStamped).toBe(true);
  });

  it("completa a meta, vira prêmio e o prêmio entra no lugar do cupom", async () => {
    for (let i = 0; i < 2; i++) {
      await nextDay();
      const o = await order();
      await complete(o.id);
    }
    expect(await card()).toMatchObject({ stamps: 0, rewards: 1, totalStamps: 3 });

    const coupon = await newCoupon({ discountValue: 100, oncePerCustomer: false });
    const priced = await priceOrder(
      { storeId: store.id, lines: [{ productId: product.id, qty: 2, note: "" }], mode: "PICKUP", coupon: coupon.code, useReward: true },
      user.id,
    );
    expect(priced.loyaltyDiscount).toBe(Math.round(priced.subtotal * 0.4));
    expect(priced.discount).toBe(priced.loyaltyDiscount);
    expect(priced.couponGone).toBe(false);

    const r = await order({ useReward: true, coupon: coupon.code });
    const saved = await db.order.findUniqueOrThrow({ where: { id: r.id } });
    expect(saved.loyaltyDiscount).toBe(priced.loyaltyDiscount);
    expect(saved.couponId).toBeNull();
    expect(await card()).toMatchObject({ rewards: 0, redeemed: 1 });

    // sem prêmio guardado o pedido com useReward é recusado (o cliente vê o preço novo)
    await expect(order({ useReward: true })).rejects.toThrow();

    // cancelado: o prêmio volta
    await cancelOrderByStore(store.id, r.id, "Sem estoque");
    expect(await card()).toMatchObject({ rewards: 1, redeemed: 0 });
  });

  it("pedido com prêmio não ganha selo", async () => {
    await nextDay();
    const r = await order({ useReward: true });
    await complete(r.id);
    expect(await card()).toMatchObject({ stamps: 0, rewards: 0, redeemed: 1 });
  });
});

describe("cartão fidelidade: prêmio de produto e de valor", () => {
  let user: { id: string };
  let bolo: { id: string };
  let savedStore: Awaited<ReturnType<typeof loadLoyalty>>;
  const loadLoyalty = () =>
    db.store.findUniqueOrThrow({
      where: { id: store.id },
      select: {
        loyaltyEnabled: true,
        loyaltyGoal: true,
        loyaltyRewardPercent: true,
        loyaltyMaxDiscount: true,
        loyaltyMinOrder: true,
        loyaltyRewardType: true,
        loyaltyRewardAmount: true,
        loyaltyRewardProductId: true,
      },
    });
  const giveReward = () =>
    db.loyaltyCard.upsert({
      where: { storeId_userId: { storeId: store.id, userId: user.id } },
      create: { storeId: store.id, userId: user.id, stamps: 0, rewards: 1 },
      update: { stamps: 0, rewards: 1, redeemed: 0 },
    });
  const card = () => db.loyaltyCard.findUniqueOrThrow({ where: { storeId_userId: { storeId: store.id, userId: user.id } } });
  const boloLine = { productId: "", qty: 1, note: "", options: ["ninho"] };
  const lines = (withBolo: boolean) => [
    { productId: product.id, qty: 1, note: "" },
    ...(withBolo ? [{ ...boloLine, productId: bolo.id }] : []),
  ];
  const order = (withBolo: boolean) =>
    createAppOrder(
      {
        idemKey: randomUUID(),
        storeId: store.id,
        lines: lines(withBolo),
        mode: "PICKUP",
        coupon: null,
        useReward: true,
        customer: { name: NAME, phone: "18990000078", address: "", reference: "" },
        payment: "PIX",
        changeFor: null,
      },
      user.id,
    );

  beforeAll(async () => {
    savedStore = await loadLoyalty();
    user = await db.user.create({
      data: { name: NAME, email: `vitest-${randomUUID().slice(0, 8)}@exemplo.test`, passwordHash: "x" },
      select: { id: true },
    });
    bolo = await db.product.create({
      data: {
        storeId: store.id,
        name: "Bolo de pote de ninho",
        price: 1600,
        promoPrice: 1400,
        options: [{ id: "extra", name: "Adicionais", min: 0, max: 1, choices: [{ id: "ninho", name: "Ninho extra", price: 300 }] }],
      },
      select: { id: true },
    });
    await db.store.update({
      where: { id: store.id },
      data: { loyaltyEnabled: true, loyaltyGoal: 3, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: bolo.id, loyaltyMinOrder: null },
    });
  });

  afterAll(async () => {
    await db.order.deleteMany({ where: { userId: user.id } });
    await db.user.delete({ where: { id: user.id } });
    await db.store.update({ where: { id: store.id }, data: savedStore });
    await db.product.deleteMany({ where: { id: bolo.id } });
  });

  it("produto na sacola: desconta o preço de promoção, sem o adicional", async () => {
    await giveReward();
    const priced = await priceOrder({ storeId: store.id, lines: lines(true), mode: "PICKUP", coupon: null, useReward: true }, user.id);
    expect(priced.rewardStatus).toBe("OK");
    expect(priced.loyaltyDiscount).toBe(1400);
    const o = await order(true);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).loyaltyDiscount).toBe(1400);
    expect(await card()).toMatchObject({ rewards: 0, redeemed: 1 });
    // cancelado: o prêmio de produto volta igual
    await cancelOrderByStore(store.id, o.id, "Sem estoque");
    expect(await card()).toMatchObject({ rewards: 1, redeemed: 0 });
  });

  it("sem o produto na sacola: recusa e o prêmio fica guardado", async () => {
    await giveReward();
    await expect(order(false)).rejects.toThrow("Adicione 1 Bolo de pote de ninho na sacola para usar o prêmio.");
    expect(await card()).toMatchObject({ rewards: 1 });
  });

  it("produto do prêmio apagado: recusa com aviso e o prêmio fica guardado", async () => {
    await giveReward();
    await db.store.update({ where: { id: store.id }, data: { loyaltyRewardProductId: null } });
    try {
      await expect(order(false)).rejects.toThrow("O prêmio desta loja está indisponível no momento. Envie o pedido sem o prêmio.");
      expect(await card()).toMatchObject({ rewards: 1 });
    } finally {
      await db.store.update({ where: { id: store.id }, data: { loyaltyRewardProductId: bolo.id } });
    }
  });

  it("loja troca o tipo do prêmio: o prêmio guardado vale pela regra nova", async () => {
    await giveReward();
    await db.store.update({ where: { id: store.id }, data: { loyaltyRewardType: "FIXED", loyaltyRewardAmount: 2000 } });
    try {
      const priced = await priceOrder({ storeId: store.id, lines: lines(true), mode: "PICKUP", coupon: null, useReward: true }, user.id);
      expect(priced.loyaltyDiscount).toBe(Math.min(2000, priced.subtotal));
      const o = await order(true);
      expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).loyaltyDiscount).toBe(Math.min(2000, priced.subtotal));
    } finally {
      await db.store.update({ where: { id: store.id }, data: { loyaltyRewardType: "PRODUCT" } });
    }
  });
});

describe("revisão: o pedido nunca muda calado", () => {
  const base = (extra: Partial<Parameters<typeof createAppOrder>[0]> = {}) =>
    createAppOrder(
      {
        idemKey: randomUUID(),
        storeId: store.id,
        lines: [{ productId: product.id, qty: 1, note: "" }],
        mode: "PICKUP",
        coupon: null,
        customer: { name: NAME, phone: "18990000301", address: "", reference: "" },
        payment: "PIX",
        changeFor: null,
        ...extra,
      },
      null,
    );

  it("item que acabou recusa o pedido em vez de sumir da conta", async () => {
    const second = await db.product.findFirstOrThrow({
      where: { storeId: store.id, available: true, id: { not: product.id } },
      select: { id: true },
    });
    await db.product.update({ where: { id: second.id }, data: { available: false } });
    try {
      await expect(
        base({ lines: [{ productId: product.id, qty: 1, note: "" }, { productId: second.id, qty: 1, note: "" }] }),
      ).rejects.toThrow(/acabou ou saiu do cardápio/);
      // quem não é de comida tem catálogo
      const food = await db.store.findUniqueOrThrow({ where: { id: store.id }, select: { offersServices: true } });
      await db.store.update({ where: { id: store.id }, data: { offersServices: true } });
      try {
        await expect(base({ lines: [{ productId: product.id, qty: 1, note: "" }, { productId: second.id, qty: 1, note: "" }] })).rejects.toThrow(/saiu do catálogo/);
      } finally {
        await db.store.update({ where: { id: store.id }, data: food });
      }
    } finally {
      await db.product.update({ where: { id: second.id }, data: { available: true } });
    }
  });

  it("total diferente do que o cliente viu recusa; total igual entra", async () => {
    const priced = await priceOrder({ storeId: store.id, lines: [{ productId: product.id, qty: 1, note: "" }], mode: "PICKUP", coupon: null });
    await expect(base({ expectedTotal: priced.total - 100 })).rejects.toThrow(/preços da loja mudaram/);
    await expect(base({ expectedTotal: priced.total })).resolves.toMatchObject({ total: priced.total });
  });

  it("cupom de uso único: 5 pedidos ao mesmo tempo da mesma conta, só 1 entra", async () => {
    const c = await newCoupon({ maxUses: null, oncePerCustomer: true });
    const u = await db.user.create({
      data: { name: NAME, email: `vitest-${randomUUID().slice(0, 8)}@exemplo.test`, passwordHash: "x" },
      select: { id: true },
    });
    try {
      const res = await Promise.allSettled([1, 2, 3, 4, 5].map(() => place("18990000302", c.code, u.id)));
      expect(res.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).uses).toBe(1);
    } finally {
      await db.order.deleteMany({ where: { userId: u.id } });
      await db.user.delete({ where: { id: u.id } });
    }
  });
});

describe("revisão: cartão fidelidade", () => {
  let user: { id: string };
  beforeAll(async () => {
    user = await db.user.create({
      data: { name: NAME, email: `vitest-${randomUUID().slice(0, 8)}@exemplo.test`, passwordHash: "x" },
      select: { id: true },
    });
  });
  afterAll(async () => {
    await db.order.deleteMany({ where: { userId: user.id } });
    await db.user.delete({ where: { id: user.id } });
  });
  const setCard = (data: { stamps: number; rewards: number; redeemed?: number }) =>
    db.loyaltyCard.upsert({
      where: { storeId_userId: { storeId: store.id, userId: user.id } },
      create: { storeId: store.id, userId: user.id, ...data },
      update: data,
    });
  const card = () => db.loyaltyCard.findUniqueOrThrow({ where: { storeId_userId: { storeId: store.id, userId: user.id } } });

  it("meta menor converte selos em prêmio, respeitando o teto de 3", async () => {
    await setCard({ stamps: 7, rewards: 0 });
    await db.$transaction((tx) => applyLowerGoal(tx, store.id, 3));
    expect(await card()).toMatchObject({ stamps: 1, rewards: 2 });

    await setCard({ stamps: 9, rewards: 2 });
    await db.$transaction((tx) => applyLowerGoal(tx, store.id, 3));
    expect(await card()).toMatchObject({ stamps: 3, rewards: 3 });
  });

  it("devolver o prêmio de um pedido cancelado não passa de 3 prêmios", async () => {
    const saved = await db.store.findUniqueOrThrow({ where: { id: store.id }, select: { loyaltyEnabled: true } });
    await db.store.update({ where: { id: store.id }, data: { loyaltyEnabled: true } });
    try {
      await setCard({ stamps: 0, rewards: 1, redeemed: 0 });
      const o = await createAppOrder(
        {
          idemKey: randomUUID(),
          storeId: store.id,
          lines: [{ productId: product.id, qty: 1, note: "" }],
          mode: "PICKUP",
          coupon: null,
          useReward: true,
          customer: { name: NAME, phone: "18990000303", address: "", reference: "" },
          payment: "PIX",
          changeFor: null,
        },
        user.id,
      );
      await setCard({ stamps: 3, rewards: 3, redeemed: 1 });
      await cancelOrderByStore(store.id, o.id, "Teste");
      expect(await card()).toMatchObject({ rewards: 3, redeemed: 0 });
    } finally {
      await db.store.update({ where: { id: store.id }, data: saved });
    }
  });
});

describe("avaliação só de quem comprou", () => {
  const users: string[] = [];
  afterAll(async () => {
    await db.order.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  });

  it("libera só com pedido pelo app concluído nesta loja", async () => {
    const { reviewableOrder } = await import("@/lib/ratings");
    const canReview = async (u: string, s: string) => Boolean(await reviewableOrder(u, s));
    const u = await db.user.create({
      data: { name: NAME, email: `vitest-${randomUUID().slice(0, 8)}@exemplo.test`, passwordHash: "x" },
      select: { id: true },
    });
    users.push(u.id);
    expect(await canReview(u.id, store.id)).toBe(false);

    const o = await place("18990000077", null, u.id);
    // pedido em andamento ainda não conta
    expect(await canReview(u.id, store.id)).toBe(false);
    await db.order.update({ where: { id: o.id }, data: { status: "CANCELLED" } });
    expect(await canReview(u.id, store.id)).toBe(false);
    await db.order.update({ where: { id: o.id }, data: { status: "COMPLETED" } });
    expect(await canReview(u.id, store.id)).toBe(true);
    // comprar numa loja não libera avaliar outra
    expect(await canReview(u.id, other.id)).toBe(false);
  });
});

describe("sob encomenda", () => {
  afterAll(async () => {
    await db.product.update({ where: { id: product.id }, data: { leadTimeDays: null } });
  });

  it("grava o prazo no pedido e aceita previsão em dias só para encomenda", async () => {
    // pedido normal não aceita previsão de dias
    const normal = await place("18990000088");
    expect((await db.order.findUniqueOrThrow({ where: { id: normal.id } })).leadTimeDays).toBeNull();
    await expect(advanceOrder(store.id, normal.id, "NEW", 3 * 1440)).rejects.toThrow();
    expect(await advanceOrder(store.id, normal.id, "NEW", 30)).toBe("ACCEPTED");

    await db.product.update({ where: { id: product.id }, data: { leadTimeDays: 5 } });
    const enc = await place("18990000089");
    const row = await db.order.findUniqueOrThrow({ where: { id: enc.id }, select: { leadTimeDays: true, items: true } });
    expect(row.leadTimeDays).toBe(5);
    expect((row.items as { leadDays?: number }[])[0].leadDays).toBe(5);
    expect(await advanceOrder(store.id, enc.id, "NEW", 7 * 1440)).toBe("ACCEPTED");
    const tracked = await db.order.findUniqueOrThrow({ where: { id: enc.id }, select: { etaMinutes: true } });
    expect(tracked.etaMinutes).toBe(7 * 1440);
  });

  it("só encomenda entra com a loja fechada; pausa continua valendo", async () => {
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    const h = (n: number) => `${String((now.getHours() + n) % 24).padStart(2, "0")}:00`;
    try {
      await db.store.update({ where: { id: store.id }, data: { openingHours: JSON.stringify({ [String(now.getDay())]: [[h(2), h(3)]] }) } });
      await db.product.update({ where: { id: product.id }, data: { leadTimeDays: null } });
      await expect(place("18990000090")).rejects.toThrow(/fechada/);
      await db.product.update({ where: { id: product.id }, data: { leadTimeDays: 3 } });
      const enc = await place("18990000091");
      expect((await db.order.findUniqueOrThrow({ where: { id: enc.id } })).leadTimeDays).toBe(3);
      await db.store.update({ where: { id: store.id }, data: { acceptingOrders: false } });
      await expect(place("18990000092")).rejects.toThrow(/pausou/);
    } finally {
      await db.store.update({ where: { id: store.id }, data: { openingHours: allDay, acceptingOrders: true } });
    }
  });
});

describe("serviços: preço em aberto e dia preferido", () => {
  const order = (lines: { productId: string; qty: number; note: string }[], preferredSlot?: string | null) =>
    createAppOrder(
      {
        idemKey: randomUUID(),
        storeId: store.id,
        lines,
        mode: "PICKUP",
        coupon: null,
        customer: { name: NAME, phone: "18990000091", address: "", reference: "" },
        payment: "PIX",
        changeFor: null,
        preferredSlot,
      },
      null,
    );

  it("sob orçamento entra sem preço e 'a partir de' leva a marca no item", async () => {
    const before = await db.product.findUniqueOrThrow({ where: { id: product.id }, select: { priceType: true } });
    try {
      // sob orçamento: o preço gravado no produto não pode ser cobrado
      await db.product.update({ where: { id: product.id }, data: { priceType: "QUOTE" } });
      const lines = [{ productId: product.id, qty: 1, note: "" }];
      const quote = await priceOrder({ storeId: store.id, lines, mode: "PICKUP", coupon: null });
      expect(quote.total).toBe(0);
      expect(quote.items[0].unitPrice).toBe(0);
      expect(quote.items[0].priceType).toBe("QUOTE");
      const o = await order(lines);
      const saved = await getTrackedOrder(o.id, o.token, null);
      expect(saved?.total).toBe(0);
      expect(saved?.items[0].priceType).toBe("QUOTE");

      await db.product.update({ where: { id: product.id }, data: { priceType: "FROM" } });
      const from = await priceOrder({ storeId: store.id, lines, mode: "PICKUP", coupon: null });
      const unit = product.promoPrice != null && product.promoPrice < product.price ? product.promoPrice : product.price;
      expect(from.total).toBe(unit);
      expect(from.items[0].priceType).toBe("FROM");
    } finally {
      await db.product.update({ where: { id: product.id }, data: { priceType: before.priceType } });
    }
    // preço fechado não grava marca nenhuma
    const fixed = await priceOrder({ storeId: store.id, lines: [{ productId: product.id, qty: 1, note: "" }], mode: "PICKUP", coupon: null });
    expect(fixed.items[0].priceType).toBeUndefined();
  });

  it("grava o dia preferido válido, avisa quando o dia já passou e descarta texto estranho", async () => {
    const lines = [{ productId: product.id, qty: 1, note: "" }];
    const tomorrow = slotDay(new Date(), 1);
    const ok = await order(lines, `${tomorrow}|AFTERNOON`);
    expect((await getTrackedOrder(ok.id, ok.token, null))?.preferredSlot).toBe(`${tomorrow}|AFTERNOON`);

    // sacola aberta desde ontem: descartar o dia calado deixaria a loja sem saber o que o cliente escolheu
    for (const gone of [`${slotDay(new Date(), -1)}|EVENING`, "2020-01-01|MORNING"]) {
      await expect(order(lines, gone)).rejects.toThrow("Esse dia já passou. Escolha outro dia ou horário.");
    }

    for (const bad of ["amanhã cedo", `${tomorrow}|MADRUGADA`, null, undefined]) {
      const o = await order(lines, bad);
      expect((await getTrackedOrder(o.id, o.token, null))?.preferredSlot).toBeNull();
    }
  });
});

describe("serviços: perguntas e agenda", () => {
  // um sábado dentro do prazo de escolha, nunca amanhã: o teste do dia preferido
  // reserva amanhã e, numa sexta, lotaria o sábado deste bloco
  const saturday = Array.from({ length: 7 }, (_, i) => slotDay(new Date(), i + 2)).find((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 6)!;
  const questions = [
    { id: "car", label: "Modelo do carro", kind: "text", required: true },
    { id: "size", label: "Porte", kind: "choice", required: false, choices: ["P", "M", "G"] },
  ];
  let service: { id: string };
  const book = (answers: Record<string, string> | undefined, preferredSlot: string | null, productId = service.id) =>
    createAppOrder(
      {
        idemKey: randomUUID(),
        storeId: store.id,
        lines: [{ productId, qty: 1, note: "", ...(answers ? { answers } : {}) }],
        mode: "PICKUP",
        coupon: null,
        customer: { name: NAME, phone: "18990000092", address: "", reference: "" },
        payment: "PIX",
        changeFor: null,
        preferredSlot,
      },
      null,
    );

  beforeAll(async () => {
    service = await db.product.create({
      data: { storeId: store.id, name: "Teste Vitest lavagem", price: 4000, section: "Teste", durationMin: 60, questions },
      select: { id: true },
    });
  });
  afterAll(async () => {
    await db.order.deleteMany({ where: { customerName: NAME, items: { array_contains: [{ productId: service.id }] } } });
    await db.product.delete({ where: { id: service.id } });
    await db.store.update({ where: { id: store.id }, data: { offersServices: false, serviceAgenda: {} } });
  });

  it("pergunta obrigatória sem resposta não passa; com resposta, fica gravada no item", async () => {
    await expect(book(undefined, null)).rejects.toThrow("Responda as perguntas de Teste Vitest lavagem");
    await expect(book({ car: "  ", size: "M" }, null)).rejects.toThrow("Responda as perguntas");
    await expect(book({ car: "Gol", size: "XG" }, null)).rejects.toThrow("Responda as perguntas");
    const o = await book({ car: "Gol", size: "M" }, null);
    const saved = await getTrackedOrder(o.id, o.token, null);
    expect(saved?.items[0].answers).toEqual([
      { q: "Modelo do carro", a: "Gol" },
      { q: "Porte", a: "M" },
    ]);
    expect(saved?.items[0].durationMin).toBe(60);
  });

  it("respostas diferentes do mesmo serviço são itens separados", async () => {
    const p = await priceOrder({
      storeId: store.id,
      lines: [
        { productId: service.id, qty: 1, note: "", answers: { car: "Gol" } },
        { productId: service.id, qty: 1, note: "", answers: { car: "Uno" } },
      ],
      mode: "PICKUP",
      coupon: null,
    });
    expect(p.items).toHaveLength(2);
  });

  it("período lota, recusa o próximo e o cancelado libera a vaga", async () => {
    await db.store.update({ where: { id: store.id }, data: { offersServices: true, serviceAgenda: { "6": { MORNING: 1 } } } });
    const slot = `${saturday}|MORNING`;
    const first = await book({ car: "Gol" }, slot);
    await expect(book({ car: "Uno" }, slot)).rejects.toThrow("Esse período acabou de lotar");
    await expect(book({ car: "Uno" }, `${saturday}|AFTERNOON`)).rejects.toThrow("A loja não atende nesse período");
    // com agenda, o cliente precisa escolher: "tanto faz" passaria por fora das vagas
    await expect(book({ car: "Uno" }, null)).rejects.toThrow("Escolha o dia e o período");
    await db.order.update({ where: { id: first.id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    await book({ car: "Fusca" }, slot);
  });

  it("dois clientes ao mesmo tempo não pegam a mesma última vaga", async () => {
    await db.order.deleteMany({ where: { customerName: NAME, preferredSlot: { not: null } } });
    await db.store.update({ where: { id: store.id }, data: { offersServices: true, serviceAgenda: { "6": { EVENING: 1 } } } });
    const slot = `${saturday}|EVENING`;
    const results = await Promise.allSettled([book({ car: "A" }, slot), book({ car: "B" }, slot), book({ car: "C" }, slot)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("'qualquer horário' é recusado quando o dia inteiro encheu", async () => {
    await db.order.deleteMany({ where: { customerName: NAME, preferredSlot: { not: null } } });
    await db.store.update({ where: { id: store.id }, data: { offersServices: true, serviceAgenda: { "6": { MORNING: 1 } } } });
    await book({ car: "Gol" }, `${saturday}|ANY`);
    await expect(book({ car: "Uno" }, `${saturday}|ANY`)).rejects.toThrow("Esse período acabou de lotar");
  });

  it("a recusa por pergunta sem resposta manda atualizar a página", async () => {
    await db.store.update({ where: { id: store.id }, data: { offersServices: false, serviceAgenda: {} } });
    await expect(book(undefined, null)).rejects.toThrow(/atualize a página/i);
  });

  it("agenda de loja que não presta serviço é ignorada", async () => {
    await db.store.update({ where: { id: store.id }, data: { offersServices: false, serviceAgenda: { "6": { MORNING: 1 } } } });
    await book({ car: "Gol" }, `${saturday}|EVENING`);
  });
});

describe("cupom de boas-vindas: só no primeiro pedido do cliente na loja", () => {
  let userId = "";
  let otherUserId = "";
  beforeAll(async () => {
    const make = (tag: string) =>
      db.user.create({ data: { name: NAME, email: `vitest-welcome-${tag}-${randomUUID().slice(0, 8)}@example.com`, passwordHash: "x" }, select: { id: true } });
    userId = (await make("a")).id;
    otherUserId = (await make("b")).id;
  });
  afterAll(async () => {
    await db.order.deleteMany({ where: { userId: { in: [userId, otherUserId] } } });
    await db.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
  });

  it("primeiro pedido leva o desconto; o segundo é recusado com o motivo", async () => {
    const c = await newCoupon({ firstOrderOnly: true, discountValue: 300 });
    const first = await place("18990004401", c.code, userId);
    const saved = await db.order.findUniqueOrThrow({ where: { id: first.id }, select: { discount: true, couponId: true } });
    expect(saved.discount).toBe(300);
    expect(saved.couponId).toBe(c.id);
    await expect(place("18990004401", c.code, userId)).rejects.toThrow("só para o primeiro pedido nesta loja");
  });

  it("quem já comprou na loja (sem cupom) não usa o cupom de boas-vindas depois", async () => {
    const c = await newCoupon({ firstOrderOnly: true });
    await place("18990004402", null, otherUserId);
    await expect(place("18990004402", c.code, otherUserId)).rejects.toThrow("só para o primeiro pedido nesta loja");
  });

  it("conta nova com o WhatsApp de quem já comprou também não usa", async () => {
    const c = await newCoupon({ firstOrderOnly: true });
    const fresh = await db.user.create({ data: { name: NAME, email: `vitest-welcome-c-${randomUUID().slice(0, 8)}@example.com`, passwordHash: "x" }, select: { id: true } });
    try {
      // 18990004402 já fez um pedido nesta loja (teste acima)
      await expect(place("18990004402", c.code, fresh.id)).rejects.toThrow("só para o primeiro pedido nesta loja");
    } finally {
      await db.order.deleteMany({ where: { userId: fresh.id } });
      await db.user.delete({ where: { id: fresh.id } });
    }
  });

  it("sem conta não usa", async () => {
    const c = await newCoupon({ firstOrderOnly: true });
    await expect(place("18990004403", c.code, null)).rejects.toThrow(/Entre na sua conta/);
  });

  it("primeiro pedido cancelado não conta: o cliente pode usar de novo", async () => {
    // sem "uma vez por cliente": quem segura (e depois solta) é só a regra de primeiro pedido
    const c = await newCoupon({ firstOrderOnly: true, oncePerCustomer: false });
    const fresh = await db.user.create({ data: { name: NAME, email: `vitest-welcome-d-${randomUUID().slice(0, 8)}@example.com`, passwordHash: "x" }, select: { id: true } });
    try {
      const o = await place("18990004404", c.code, fresh.id);
      await expect(place("18990004404", c.code, fresh.id)).rejects.toThrow(/primeiro pedido/);
      await db.order.update({ where: { id: o.id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
      await expect(place("18990004404", c.code, fresh.id)).resolves.toBeTruthy();
    } finally {
      await db.order.deleteMany({ where: { userId: fresh.id } });
      await db.user.delete({ where: { id: fresh.id } });
    }
  });

  it("dois primeiros pedidos ao mesmo tempo: só um leva o cupom", async () => {
    const c = await newCoupon({ firstOrderOnly: true, oncePerCustomer: false });
    const fresh = await db.user.create({ data: { name: NAME, email: `vitest-welcome-e-${randomUUID().slice(0, 8)}@example.com`, passwordHash: "x" }, select: { id: true } });
    try {
      const r = await Promise.allSettled([place("18990004405", c.code, fresh.id), place("18990004405", c.code, fresh.id)]);
      expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    } finally {
      await db.order.deleteMany({ where: { userId: fresh.id } });
      await db.user.delete({ where: { id: fresh.id } });
    }
  });

  it("loja com dois cupons de boas-vindas: pedidos juntos, um com cada, só um passa", async () => {
    const [a, b] = [await newCoupon({ firstOrderOnly: true }), await newCoupon({ firstOrderOnly: true })];
    const fresh = await db.user.create({ data: { name: NAME, email: `vitest-welcome-f-${randomUUID().slice(0, 8)}@example.com`, passwordHash: "x" }, select: { id: true } });
    try {
      for (let i = 0; i < 3; i++) {
        const r = await Promise.allSettled([place("18990004406", a.code, fresh.id), place("18990004406", b.code, fresh.id)]);
        expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
        await db.order.deleteMany({ where: { userId: fresh.id } });
      }
    } finally {
      await db.order.deleteMany({ where: { userId: fresh.id } });
      await db.user.delete({ where: { id: fresh.id } });
    }
  });

  it("sem conta, o motivo fala do primeiro pedido (igual à sacola)", async () => {
    const c = await newCoupon({ firstOrderOnly: true });
    await expect(place("18990004407", c.code, null)).rejects.toThrow(/primeiro pedido/);
  });
});
