/** Combo e horário de venda no pedido de verdade: preço, itens escritos, estoque, recusa fora de hora e cadastro. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";
import { zonedClock } from "@/lib/hours";

let owner: { id: string; role: string };
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), redirect: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void Promise.resolve().then(fn).catch(() => undefined) }));
vi.mock("@/lib/app-platform", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => owner,
  requireMerchant: async () => ({ user: owner, store: await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } }) }),
}));

const { createAppOrder, cancelOrderByStore, priceOrder } = await import("@/lib/orders");
const { deleteProduct, saveProduct } = await import("@/app/painel/produtos/actions");
const { listComboChoices } = await import("@/lib/combo-server");

const TAG = `combo-${randomUUID().slice(0, 8)}`;
let storeId = "";
let ids: Record<"burger" | "soda" | "fries" | "combo", string>;
const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));
const stockOf = async (id: string) => (await db.product.findUniqueOrThrow({ where: { id }, select: { stock: true, available: true } }));
const make = (data: Record<string, unknown>) =>
  db.product.create({ data: { storeId, description: "", section: "Lanches", ...data } as Parameters<typeof db.product.create>[0]["data"], select: { id: true } }).then((p) => p.id);
let phone = 18990100000;
const place = (lines: { productId: string; qty: number; options?: string[] }[], preferredSlot?: string) =>
  createAppOrder(
    {
      idemKey: randomUUID(), storeId, lines: lines.map((l) => ({ note: "", ...l })), mode: "PICKUP", coupon: null,
      customer: { name: TAG, phone: String(phone++), address: "", reference: "" }, payment: "PIX", changeFor: null, ...(preferredSlot ? { preferredSlot } : {}),
    },
    null,
  );
/** ids das escolhas obrigatórias do combo, sempre a primeira opção */
const picks = async (id: string) => {
  const { resolveOptions } = await import("@/lib/cart");
  const { saleView, saleRowSelect } = await import("@/lib/combo");
  const rows = await db.product.findMany({ where: { storeId }, select: saleRowSelect });
  const v = saleView(rows.find((r) => r.id === id)!, new Map(rows.map((r) => [r.id, r])), "food");
  const chosen = v.options.filter((g) => !g.fixed && g.min > 0).map((g) => g.choices[0].id);
  expect(resolveOptions(v.options, chosen).ok).toBe(true);
  return chosen;
};

beforeAll(async () => {
  owner = await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true, role: true } });
  const category = await db.category.findFirstOrThrow({ where: { slug: { in: ["lanches", "lanchonetes", "restaurantes", "pizzarias"] } }, select: { id: true } });
  storeId = (await db.store.create({
    data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Loja Combo", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", openingHours: allDay, acceptingOrders: true, pickupAvailable: true },
    select: { id: true },
  })).id;
});
beforeEach(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  const burger = await make({ name: "X-Burguer", price: 2000, options: [{ id: "ponto", name: "Ponto", min: 1, max: 1, choices: [{ id: "mal", name: "Mal passado", price: 0 }] }] });
  const soda = await make({ name: "Refrigerante lata", description: "Coca cola\nGuaraná", price: 600, stock: 5 });
  const fries = await make({ name: "Batata", price: 1500 });
  const combo = await make({ name: "Combo casal", price: 5000, comboItems: [{ productId: burger, qty: 2 }, { productId: soda, qty: 2 }] });
  ids = { burger, soda, fries, combo };
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: owner.id } });
  await db.$disconnect();
});

describe("pedido com combo", () => {
  it("cobra o preço do combo e escreve cada item com a escolha", async () => {
    const o = await place([{ productId: ids.combo, qty: 1, options: await picks(ids.combo) }]);
    const saved = await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { subtotal: true, items: true } });
    expect(saved.subtotal).toBe(5000);
    const [item] = saved.items as { options: { group: string; name: string }[] }[];
    expect(item.options.map((x) => `${x.group}|${x.name}`)).toEqual([
      "Vem com|2× X-Burguer", "X-Burguer 1: Ponto|Mal passado", "X-Burguer 2: Ponto|Mal passado",
      "Vem com|2× Refrigerante lata", "Refrigerante lata 1: sabor|Coca cola", "Refrigerante lata 2: sabor|Coca cola",
    ]);
  });

  it("não aceita combo sem as escolhas dos itens", async () => {
    await expect(place([{ productId: ids.combo, qty: 1 }])).rejects.toThrow();
  });

  it("baixa o estoque dos itens e devolve quando a loja cancela", async () => {
    const o = await place([{ productId: ids.combo, qty: 2, options: await picks(ids.combo) }]);
    expect(await stockOf(ids.soda)).toMatchObject({ stock: 1, available: true });
    // com 1 lata o combo (que leva 2) não sai mais
    await expect(place([{ productId: ids.combo, qty: 1, options: await picks(ids.combo) }])).rejects.toThrow();
    await cancelOrderByStore(storeId, o.id, "teste");
    expect(await stockOf(ids.soda)).toMatchObject({ stock: 5, available: true });
  });

  it("soma o combo e o mesmo produto avulso no estoque", async () => {
    const chosen = await picks(ids.combo);
    await expect(place([{ productId: ids.combo, qty: 2, options: chosen }, { productId: ids.soda, qty: 2 }])).rejects.toThrow(/Refrigerante lata/);
    expect((await stockOf(ids.soda)).stock).toBe(5); // nada foi baixado
  });

  it("item esgotado tira o combo de venda", async () => {
    await db.product.update({ where: { id: ids.burger }, data: { available: false } });
    const chosen = await picks(ids.combo);
    await expect(place([{ productId: ids.combo, qty: 1, options: chosen }])).rejects.toThrow();
  });
});

describe("dias e horário de venda no pedido", () => {
  const today = () => zonedClock().day;
  it("fora do dia recusa e explica quando vende; no dia aceita", async () => {
    await db.product.update({ where: { id: ids.fries }, data: { saleHours: { days: [(today() + 3) % 7], from: "00:00", to: "00:00" } } });
    await expect(place([{ productId: ids.fries, qty: 1 }])).rejects.toThrow(/Batata: a loja só vende/);
    await db.product.update({ where: { id: ids.fries }, data: { saleHours: { days: [today()], from: "00:00", to: "00:00" } } });
    await expect(place([{ productId: ids.fries, qty: 1 }])).resolves.toBeTruthy();
  });

  it("combo respeita o horário do item", async () => {
    await db.product.update({ where: { id: ids.burger }, data: { saleHours: { days: [(today() + 3) % 7], from: "00:00", to: "00:00" } } });
    const chosen = await picks(ids.combo);
    await expect(place([{ productId: ids.combo, qty: 1, options: chosen }])).rejects.toThrow(/Combo casal: a loja só vende/);
  });

  it("loja fechada: agenda só para o dia e a hora em que o item é vendido", async () => {
    // fechada hoje, aberta nos outros dias
    const hours = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), d === today() ? [] : [["08:00", "20:00"]]])));
    const target = new Date(`${slotDay(new Date(), 2)}T12:00:00Z`).getUTCDay();
    await db.product.update({ where: { id: ids.fries }, data: { saleHours: { days: [target], from: "11:00", to: "14:00" } } });
    await db.store.update({ where: { id: storeId }, data: { openingHours: hours } });
    try {
      await expect(place([{ productId: ids.fries, qty: 1 }], `${slotDay(new Date(), 1)}|12:00`)).rejects.toThrow(/Batata: a loja só vende/);
      await expect(place([{ productId: ids.fries, qty: 1 }], `${slotDay(new Date(), 2)}|18:00`)).rejects.toThrow(/Batata: a loja só vende/);
      const o = await place([{ productId: ids.fries, qty: 1 }], `${slotDay(new Date(), 2)}|12:00`);
      expect((await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { preferredSlot: true } })).preferredSlot).toBe(`${slotDay(new Date(), 2)}|12:00`);
    } finally {
      await db.store.update({ where: { id: storeId }, data: { openingHours: allDay } });
    }
  });
});

describe("cadastro do combo", () => {
  const save = (id: string | null, over: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ ...(id ? { id } : {}), name: "Combo novo", description: "", price: "30,00", promoPrice: "", section: "Combos", tags: "", imageUrl: "", stock: "", sortOrder: "0", priceType: "FIXED", available: "on", options: "[]", ...over })) fd.set(k, v);
    return saveProduct(null, fd);
  };
  const items = (...l: [string, number][]) => JSON.stringify(l.map(([productId, qty]) => ({ productId, qty })));

  it("grava os itens e o horário; formulário antigo aberto não apaga", async () => {
    await save(null, { comboShown: "1", comboOn: "on", comboItems: items([ids.burger, 1], [ids.fries, 1]), saleHoursShown: "1", saleHoursOn: "on", saleHours: JSON.stringify({ days: [4], from: "18:00", to: "22:00" }) });
    const p = await db.product.findFirstOrThrow({ where: { storeId, name: "Combo novo" } });
    expect(p.comboItems).toEqual([{ productId: ids.burger, qty: 1 }, { productId: ids.fries, qty: 1 }]);
    expect(p.saleHours).toEqual({ days: [4], from: "18:00", to: "22:00" });
    await save(p.id, { name: "Combo novo 2" });
    const again = await db.product.findUniqueOrThrow({ where: { id: p.id } });
    expect(again.name).toBe("Combo novo 2");
    expect(again.comboItems).toHaveLength(2);
    expect(again.saleHours).not.toBeNull();
    // desligar os dois volta a ser produto comum
    await save(p.id, { comboShown: "1", comboItems: "[]", saleHoursShown: "1", saleHours: "null" });
    expect(await db.product.findUniqueOrThrow({ where: { id: p.id }, select: { comboItems: true, saleHours: true } })).toEqual({ comboItems: [], saleHours: null });
  });

  it("recusa produto de outra loja, combo dentro de combo e lista curta", async () => {
    const foreign = await db.product.findFirstOrThrow({ where: { storeId: { not: storeId } }, select: { id: true } });
    for (const list of [items([foreign.id, 1], [ids.fries, 1]), items([ids.combo, 1], [ids.fries, 1]), items([ids.fries, 1])])
      expect(await save(null, { comboShown: "1", comboOn: "on", comboItems: list })).toMatchObject({ ok: false });
    // produto que já vem num combo não vira combo
    expect(await save(ids.burger, { comboShown: "1", comboOn: "on", comboItems: items([ids.fries, 2]) })).toMatchObject({ ok: false });
    expect(await db.product.count({ where: { storeId } })).toBe(4);
  });

  it("a lista de escolha não traz combos nem o próprio produto", async () => {
    const list = await listComboChoices(storeId, ids.fries);
    expect(list.map((c) => c.id).sort()).toEqual([ids.burger, ids.soda].sort());
  });
});

it("preço do servidor é o do combo, mesmo com item em promoção", async () => {
  await db.product.update({ where: { id: ids.soda }, data: { promoPrice: 100 } });
  const p = await priceOrder({ storeId, lines: [{ productId: ids.combo, qty: 1, note: "", options: await picks(ids.combo) }], mode: "PICKUP", coupon: null });
  expect(p.items[0].unitPrice).toBe(5000);
});

describe("excluir um item que faz parte de um combo", () => {
  const exists = async (id: string) => (await db.product.count({ where: { id } })) === 1;

  it("recusa e diz o que fazer; tirado do combo, exclui", async () => {
    expect(await deleteProduct(ids.soda)).toEqual({ ok: false, message: "Este produto faz parte de um combo. Tire ele do combo antes de excluir." });
    expect(await exists(ids.soda)).toBe(true);
    await db.product.update({ where: { id: ids.combo }, data: { comboItems: [{ productId: ids.burger, qty: 2 }] } });
    expect(await deleteProduct(ids.soda)).toBeUndefined();
    expect(await exists(ids.soda)).toBe(false);
  });

  it("item fora de combo e o próprio combo são excluídos normalmente", async () => {
    await deleteProduct(ids.fries);
    await deleteProduct(ids.combo);
    expect(await Promise.all([exists(ids.fries), exists(ids.combo)])).toEqual([false, false]);
  });

  it("loja de serviço: a lista do combo não vale lá, então não prende o item", async () => {
    await db.store.update({ where: { id: storeId }, data: { offersServices: true } });
    try {
      await deleteProduct(ids.soda);
      expect(await exists(ids.soda)).toBe(false);
    } finally {
      await db.store.update({ where: { id: storeId }, data: { offersServices: false } });
    }
  });
});
