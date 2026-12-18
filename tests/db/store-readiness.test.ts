/**
 * Ativação das lojas: contagens do checklist (produtos disponíveis, com foto, cupom,
 * divulgação) e a lista do admin (só lojas ativas, menos completas primeiro).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { activationRows, readinessCounts } from "@/lib/queries/readiness";

const TAG = `vitest-ativacao-${randomUUID().slice(0, 8)}`;
let bare = "";
let full = "";

beforeAll(async () => {
  const forno = await db.store.findUniqueOrThrow({ where: { slug: "pizzaria-forno-a-lenha" }, select: { ownerId: true, categoryId: true } });
  const base = { ownerId: forno.ownerId, categoryId: forno.categoryId };
  bare = (await db.store.create({ data: { ...base, slug: `${TAG}-a`, name: "Loja Ativação Vazia", status: "ACTIVE" } })).id;
  full = (
    await db.store.create({
      data: {
        ...base,
        slug: `${TAG}-b`,
        name: "Loja Ativação Completa",
        status: "ACTIVE",
        logoUrl: "/l.png",
        coverUrl: "/c.png",
        description: "Loja completa para o teste de ativação.",
        openingHours: JSON.stringify({ "1": [["08:00", "18:00"]] }),
      },
    })
  ).id;
  await db.store.create({ data: { ...base, slug: `${TAG}-c`, name: "Loja Ativação Em Análise", status: "PENDING" } });
  // 6 produtos: 5 com foto; mais um indisponível com foto (não conta)
  for (let i = 0; i < 6; i++)
    await db.product.create({ data: { storeId: full, name: `P${i}`, price: 1000, imageUrl: i < 5 ? `/p${i}.png` : null } });
  await db.product.create({ data: { storeId: full, name: "Fora", price: 1000, imageUrl: "/x.png", available: false } });
  await db.product.create({ data: { storeId: bare, name: "Só um", price: 1000, imageUrl: "/y.png" } });
  await db.coupon.create({ data: { storeId: full, code: "ATIVA10", title: "10% off", discountType: "PERCENT", discountValue: 10 } });
  await db.storeEvent.create({ data: { storeId: full, type: "KIT_SHARE" } });
  await db.storeEvent.create({ data: { storeId: bare, type: "VIEW", source: "HOME" } });
});

afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("contagens do checklist", () => {
  it("conta só produtos disponíveis, com foto, cupom e divulgação", async () => {
    const m = await readinessCounts([bare, full]);
    expect(m.get(full)).toEqual({ products: 6, withPhoto: 5, coupons: 1, shared: true });
    // visita comum não é divulgação
    expect(m.get(bare)).toEqual({ products: 1, withPhoto: 1, coupons: 0, shared: false });
  });

  it("visita pelo QR conta como divulgação", async () => {
    await db.storeEvent.create({ data: { storeId: bare, type: "VIEW", source: "QR" } });
    expect((await readinessCounts([bare])).get(bare)?.shared).toBe(true);
  });
});

describe("lista de ativação do admin", () => {
  it("só lojas ativas, menos completas primeiro, sem pedido = parada", async () => {
    const rows = (await activationRows()).filter((r) => r.slug.startsWith(TAG));
    expect(rows.map((r) => r.slug)).toEqual([`${TAG}-a`, `${TAG}-b`]);
    const [a, b] = rows;
    expect(a.checklist.done).toBeLessThan(b.checklist.done);
    expect(b.checklist.done).toBe(b.checklist.total);
    expect(a.orders).toBe(0);
    expect(a.stalled).toBe(true);
    expect(a.whatsappHref).toBeNull();
  });
});
