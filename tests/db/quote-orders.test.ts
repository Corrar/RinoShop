/**
 * Pedido só de orçamento (arquiteto, laudo…): vai sem forma de pagamento.
 * Com qualquer item de preço, o pagamento continua obrigatório. Usa "cantina-da-nonna".
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAppOrder } from "@/lib/orders";

const NAME = "Teste Vitest orçamento";
let store: { id: string; openingHours: string; acceptingOrders: boolean; pickupAvailable: boolean; offersServices: boolean };
let quote: { id: string };
let priced: { id: string };

const send = (productIds: string[], payment: "PIX" | null, expectedTotal?: number) =>
  createAppOrder(
    {
      idemKey: randomUUID(),
      expectedTotal,
      storeId: store.id,
      lines: productIds.map((productId) => ({ productId, qty: 1, note: "" })),
      mode: "PICKUP",
      coupon: null,
      customer: { name: NAME, phone: "18990000094", address: "", reference: "" },
      payment,
      changeFor: null,
      preferredSlot: null,
    },
    null,
  );

beforeAll(async () => {
  store = await db.store.findFirstOrThrow({
    where: { slug: "cantina-da-nonna" },
    select: { id: true, openingHours: true, acceptingOrders: true, pickupAvailable: true, offersServices: true },
  });
  quote = await db.product.create({ data: { storeId: store.id, name: "Teste Vitest projeto", price: 0, priceType: "QUOTE", section: "Teste" }, select: { id: true } });
  priced = await db.product.create({ data: { storeId: store.id, name: "Teste Vitest visita", price: 25000, section: "Teste" }, select: { id: true } });
  // aberta o tempo todo, para o horário não interferir
  await db.store.update({
    where: { id: store.id },
    data: { openingHours: JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["00:00", "00:00"]]]))), acceptingOrders: true, pickupAvailable: true, offersServices: true },
  });
});

afterAll(async () => {
  await db.order.deleteMany({ where: { customerName: NAME } });
  await db.product.deleteMany({ where: { id: { in: [quote.id, priced.id] } } });
  await db.store.update({ where: { id: store.id }, data: { openingHours: store.openingHours, acceptingOrders: store.acceptingOrders, pickupAvailable: store.pickupAvailable, offersServices: store.offersServices } });
  await db.$disconnect();
});

describe("pedido só de orçamento", () => {
  it("entra sem forma de pagamento", async () => {
    const o = await send([quote.id], null);
    const row = await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { payment: true, total: true } });
    expect(row).toEqual({ payment: null, total: 0 });
  });

  it("com item de preço, sem pagamento é recusado", async () => {
    await expect(send([quote.id, priced.id], null)).rejects.toThrow("Escolha a forma de pagamento.");
  });

  it("com pagamento continua valendo", async () => {
    const o = await send([quote.id, priced.id], "PIX");
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { payment: true } })).payment).toBe("PIX");
  });

  it("serviço que deixou de ser orçamento: avisa que o preço mudou, não pede pagamento", async () => {
    // a sacola foi montada com o serviço "a combinar" (total 0); a loja pôs preço antes do envio
    await db.product.update({ where: { id: quote.id }, data: { priceType: "FIXED", price: 25000 } });
    try {
      await expect(send([quote.id], null, 0)).rejects.toThrow("Os preços da loja mudaram");
    } finally {
      await db.product.update({ where: { id: quote.id }, data: { priceType: "QUOTE", price: 0 } });
    }
  });

  it("loja fechada agora: pedido só de orçamento entra; com item de preço não; pausa bloqueia", async () => {
    // abre só daqui a 3 dias: agora está fechada
    const day = String((new Date().getDay() + 3) % 7);
    await db.store.update({ where: { id: store.id }, data: { openingHours: JSON.stringify({ [day]: [["08:00", "18:00"]] }) } });
    try {
      const o = await send([quote.id], null);
      expect((await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { payment: true } })).payment).toBeNull();
      await expect(send([quote.id, priced.id], "PIX")).rejects.toThrow(/fechad/);
      await db.store.update({ where: { id: store.id }, data: { acceptingOrders: false } });
      await expect(send([quote.id], null)).rejects.toThrow();
    } finally {
      await db.store.update({
        where: { id: store.id },
        data: { openingHours: JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["00:00", "00:00"]]]))), acceptingOrders: true },
      });
    }
  });
});
