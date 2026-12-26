/**
 * Funil do primeiro pedido: eventos novos aceitos pelo /api/track (com motivo válido) e a
 * conta do admin (etapas, travas, contato direto e tabela por loja).
 */
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { POST } from "@/app/api/track/route";
import { getFunnel } from "@/lib/queries/funnel";

const TAG = `vitest-funil-${randomUUID().slice(0, 8)}`;
let storeId = "";
let other = "";

const post = (body: unknown, ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`) =>
  POST(
    new NextRequest("http://localhost/api/track", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip, host: "localhost" },
      body: JSON.stringify(body),
    }),
  );

beforeAll(async () => {
  const forno = await db.store.findUniqueOrThrow({ where: { slug: "pizzaria-forno-a-lenha" }, select: { ownerId: true, categoryId: true } });
  const base = { ownerId: forno.ownerId, categoryId: forno.categoryId, status: "ACTIVE" as const };
  storeId = (await db.store.create({ data: { ...base, slug: `${TAG}-a`, name: "Funil A", city: "Rinópolis" } })).id;
  other = (await db.store.create({ data: { ...base, slug: `${TAG}-b`, name: "Funil B", city: "Piacatu" } })).id;
});

afterAll(async () => {
  await db.order.deleteMany({ where: { store: { slug: { startsWith: TAG } } } });
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("POST /api/track (funil)", () => {
  it("grava sacola e tentativa de envio sem refId", async () => {
    expect((await post({ storeId, type: "CART_ADD", refId: "qualquer" })).status).toBe(200);
    expect((await post({ storeId, type: "CHECKOUT_TRY" })).status).toBe(200);
    const evs = await db.storeEvent.findMany({ where: { storeId, type: { in: ["CART_ADD", "CHECKOUT_TRY"] } } });
    expect(evs).toHaveLength(2);
    expect(evs.every((e) => e.refId === null)).toBe(true);
  });

  it("a mesma pessoa conta uma vez na sacola a cada 30 min", async () => {
    const ip = "198.51.100.251";
    await post({ storeId: other, type: "CART_ADD" }, ip);
    await post({ storeId: other, type: "CART_ADD" }, ip);
    expect(await db.storeEvent.count({ where: { storeId: other, type: "CART_ADD" } })).toBe(1);
  });

  it("trava do envio: só motivo conhecido", async () => {
    expect((await post({ storeId, type: "CHECKOUT_BLOCK", refId: "campo:phone" })).status).toBe(200);
    expect((await post({ storeId, type: "CHECKOUT_BLOCK", refId: "inventado" })).status).toBe(400);
    expect((await post({ storeId, type: "CHECKOUT_BLOCK" })).status).toBe(400);
    expect(await db.storeEvent.count({ where: { storeId, type: "CHECKOUT_BLOCK" } })).toBe(1);
  });
});

describe("getFunnel", () => {
  it("soma as etapas, as travas e os contatos diretos; tabela por loja", async () => {
    await db.storeEvent.createMany({
      data: [
        ...Array.from({ length: 10 }, () => ({ storeId, type: "VIEW" })),
        ...Array.from({ length: 4 }, () => ({ storeId: other, type: "VIEW" })),
        { storeId, type: "WHATSAPP_CLICK" },
        { storeId, type: "WHATSAPP_CLICK", refId: "order" }, // mandar o pedido não é contato por fora
        { storeId, type: "WHATSAPP_CLICK", refId: "order-auto" }, // nem o WhatsApp que abre sozinho depois do pedido
        { storeId, type: "WHATSAPP_CLICK", refId: "quote" }, // nem mandar o pedido de orçamento
        { storeId, type: "PHONE_CLICK" },
        { storeId, type: "CHECKOUT_BLOCK", refId: "fechada" },
        { storeId, type: "CHECKOUT_BLOCK", refId: "fechada" },
        // fora do período
        { storeId, type: "VIEW", createdAt: new Date(Date.now() - 40 * 86_400_000) },
      ],
    });
    await db.order.create({ data: { storeId, items: [], itemCount: 1, subtotal: 1000, total: 1000 } });

    const f = await getFunnel(30);
    const a = f.stores.find((s) => s.id === storeId)!;
    const b = f.stores.find((s) => s.id === other)!;
    expect(a).toMatchObject({ name: "Funil A", city: "Rinópolis", views: 10, carts: 1, tries: 1, orders: 1, direct: 2 });
    expect(b).toMatchObject({ views: 4, carts: 1, tries: 0, orders: 0, direct: 0 });
    // mais visitas primeiro
    expect(f.stores.indexOf(a)).toBeLessThan(f.stores.indexOf(b));

    const blocks = Object.fromEntries(f.blocks.map((x) => [x.reason, x]));
    expect(blocks.fechada.count).toBeGreaterThanOrEqual(2);
    expect(blocks.fechada.label).toBe("Loja fechada");
    expect(blocks["campo:phone"].label).toBe("Faltou o telefone");

    // o período começa na primeira sacola medida (aqui, a deste teste ou uma anterior)
    expect(f.since.getTime()).toBeLessThanOrEqual(Date.now());
    const views = f.steps.find((s) => s.key === "views")!;
    expect(views.count).toBeGreaterThanOrEqual(14);
    expect(f.direct).toBeGreaterThanOrEqual(2);
  });
});
