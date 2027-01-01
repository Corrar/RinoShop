/**
 * Ativação das lojas: contagens do checklist (produtos disponíveis, com foto, cupom,
 * divulgação) e a lista do admin (só lojas ativas, menos completas primeiro).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { activationRows, readinessCounts, recordKitShare } from "@/lib/queries/readiness";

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
    expect(m.get(full)).toEqual({ registered: 7, products: 6, withPhoto: 5, coupons: 1, vehicles: 0, clients: 0, works: 0, shared: true });
    // visita comum não é divulgação
    expect(m.get(bare)).toEqual({ registered: 1, products: 1, withPhoto: 1, coupons: 0, vehicles: 0, clients: 0, works: 0, shared: false });
  });

  it("cupom vencido ou desligado não conta: só cupom que o cliente pode usar", async () => {
    const past = new Date(Date.now() - 86_400_000);
    await db.coupon.create({ data: { storeId: bare, code: "VENCIDO", title: "Vencido", discountType: "PERCENT", discountValue: 10, endsAt: past } });
    await db.coupon.create({ data: { storeId: bare, code: "DESLIGADO", title: "Desligado", discountType: "PERCENT", discountValue: 10, active: false } });
    expect((await readinessCounts([bare])).get(bare)?.coupons).toBe(0);
  });

  it("registrar a divulgação grava um evento só, mesmo com vários cliques", async () => {
    const id = (await db.store.create({ data: { ownerId: (await db.store.findUniqueOrThrow({ where: { id: bare } })).ownerId, categoryId: (await db.store.findUniqueOrThrow({ where: { id: bare } })).categoryId, slug: `${TAG}-d`, name: "Loja Ativação Clique", status: "ACTIVE" } })).id;
    await recordKitShare(id, "link");
    await recordKitShare(id, "whatsapp");
    await recordKitShare(id, "cartaz");
    expect(await db.storeEvent.count({ where: { storeId: id, type: "KIT_SHARE" } })).toBe(1);
    expect((await readinessCounts([id])).get(id)?.shared).toBe(true);
  });

  it("visita pelo QR conta como divulgação", async () => {
    await db.storeEvent.create({ data: { storeId: bare, type: "VIEW", source: "QR" } });
    expect((await readinessCounts([bare])).get(bare)?.shared).toBe(true);
  });
});

describe("lista de ativação do admin", () => {
  it("só lojas ativas, menos completas primeiro, sem pedido = parada", async () => {
    const rows = (await activationRows()).filter((r) => r.slug === `${TAG}-a` || r.slug === `${TAG}-b`);
    expect(rows.map((r) => r.slug)).toEqual([`${TAG}-a`, `${TAG}-b`]);
    const [a, b] = rows;
    expect(a.checklist.done).toBeLessThan(b.checklist.done);
    expect(b.checklist.done).toBe(b.checklist.total);
    expect(a.orders).toBe(0);
    expect(a.stalled).toBe(true);
    expect(a.whatsappHref).toBeNull();
  });

  it("sem produtos: vazia sim; só com esgotados, garagem e sob consulta não", async () => {
    const { ownerId, categoryId } = await db.store.findUniqueOrThrow({ where: { id: bare }, select: { ownerId: true, categoryId: true } });
    const make = (key: string, data: object = {}) => db.store.create({ data: { ownerId, categoryId, slug: `${TAG}-${key}`, name: `Loja Ativação ${key}`, status: "ACTIVE", ...data } });
    await make("vazia");
    const sold = await make("esgotada");
    await db.product.create({ data: { storeId: sold.id, name: "Acabou", price: 1000, available: false } });
    await make("garagem", { sellsVehicles: true });
    await make("consulta", { catalogOnRequest: true });
    const rows = new Map((await activationRows()).map((r) => [r.slug, r]));
    const none = (key: string) => rows.get(`${TAG}-${key}`)!.noProducts;
    expect(["vazia", "esgotada", "garagem", "consulta"].map(none)).toEqual([true, false, false, false]);
    expect(rows.get(`${TAG}-vazia`)!.checklist.items[0].key).toBe("produtos");
    expect(rows.get(`${TAG}-esgotada`)!.checklist.items[0].key).toBe("logo");
  });

  it("contato na loja sob consulta e orçamento em qualquer loja também mostram que ela está viva; o clique do pedido não", async () => {
    const stalled = async () => (await activationRows()).find((r) => r.slug === `${TAG}-a`)!.stalled;
    await db.storeEvent.create({ data: { storeId: bare, type: "WHATSAPP_CLICK" } });
    expect(await stalled()).toBe(true);
    await db.store.update({ where: { id: bare }, data: { catalogOnRequest: true } });
    expect(await stalled()).toBe(false);
    await db.storeEvent.updateMany({ where: { storeId: bare, type: "WHATSAPP_CLICK" }, data: { refId: "order-auto" } });
    expect(await stalled()).toBe(true);
    await db.store.update({ where: { id: bare }, data: { catalogOnRequest: false } });
    const quote = await db.quote.create({ data: { storeId: bare, text: "Bolo", customerName: "Ana", customerPhone: "18999990000", tokenHash: TAG, idemKey: TAG } });
    expect(await stalled()).toBe(false);
    await db.quote.update({ where: { id: quote.id }, data: { createdAt: new Date(Date.now() - 15 * 86_400_000) } });
    expect(await stalled()).toBe(true);
  });
});

describe("itens a conferir na ativação", () => {
  it("conta por loja e só monta a mensagem para quem tem", async () => {
    await db.store.update({ where: { id: bare }, data: { whatsapp: "18999990000" } });
    const p = await db.product.create({ data: { storeId: bare, name: "Fatias de bolo", description: "Bolos de vários sabores", price: 2300, priceType: "QUOTE" } });
    const rows = await activationRows();
    const [a, b] = [rows.find((r) => r.id === bare)!, rows.find((r) => r.id === full)!];
    expect(a.itemProblems).toBe(1);
    const message = decodeURIComponent(a.itemsHref!.replaceAll("+", " "));
    expect(message).toContain("Painel › Cardápio › Conferir");
    // a mensagem não leva nome nem preço de item
    expect(message).not.toMatch(/Fatias|23,00/);
    expect(b.itemProblems).toBe(0);
    expect(b.itemsHref).toBeNull();
    await db.product.delete({ where: { id: p.id } });
  });
});
