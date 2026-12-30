/** Item que vem mais de um no pedido de verdade: cada açaí com as suas escolhas, preço, estoque, recusas e "pedir de novo". */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { addLine, resolveLines, settleBag, unitLines, type CartProduct } from "@/lib/cart";
import { saleRowSelect, saleView } from "@/lib/combo";
import { unitLinesOf } from "@/lib/order-units";

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void Promise.resolve().then(fn).catch(() => undefined) }));

const { createAppOrder, readOrderItems } = await import("@/lib/orders");
const { cartPreview } = await import("@/app/(site)/cart-reminder-actions");
vi.mock("@/lib/rate-limit", () => ({ clientIp: async () => "teste", rateLimit: async () => ({ ok: true }) }));

const TAG = `monta-${randomUUID().slice(0, 8)}`;
let ownerId = "";
let storeId = "";
let id = "";
const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));
const choice = (cid: string, name: string, price = 0) => ({ id: cid, name, price });
const options = [
  { id: "sab", name: "Sabor", min: 1, max: 1, choices: [choice("trad", "Tradicional"), choice("nin", "Ninho", 200)] },
  { id: "ad", name: "Adicionais", min: 0, max: 3, choices: [choice("gra", "Granola"), choice("nut", "Nutella", 300), choice("ban", "Banana")] },
];
const PICKS = ["m1-trad", "m1-gra", "m1-nut", "m2-nin", "m2-ban"];
let phone = 18990200000;
const place = (picked: string[], qty = 1, idemKey: string = randomUUID(), steps?: number) =>
  createAppOrder(
    {
      idemKey, storeId, lines: [{ productId: id, qty, note: "", options: picked, ...(steps ? { steps } : {}) }], mode: "PICKUP", coupon: null,
      customer: { name: TAG, phone: String(phone), address: "", reference: "" }, payment: "PIX", changeFor: null,
    },
    null,
  );
const saved = async (orderId: string) => db.order.findUniqueOrThrow({ where: { id: orderId }, select: { subtotal: true, items: true } });
const stock = async () => (await db.product.findUniqueOrThrow({ where: { id }, select: { stock: true } })).stock;
/** o produto como a página da loja entrega para a sacola */
const catalog = async () => {
  const p = await db.product.findUniqueOrThrow({ where: { id }, select: saleRowSelect });
  const v = saleView(p, new Map([[p.id, p]]), "food");
  return new Map<string, CartProduct>([[p.id, { ...p, available: v.available, options: v.options, gone: v.gone, asks: v.asks, measure: v.measure, questions: [] }]]);
};

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const category = await db.category.findFirstOrThrow({ where: { slug: { in: ["lanches", "lanchonetes", "restaurantes", "pizzarias"] } }, select: { id: true } });
  storeId = (await db.store.create({
    data: { slug: TAG, ownerId, categoryId: category.id, name: "Açaí da Praça", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", openingHours: allDay, acceptingOrders: true, pickupAvailable: true },
    select: { id: true },
  })).id;
});
beforeEach(async () => {
  phone++;
  await db.order.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  id = (await db.product.create({ data: { storeId, name: "Combo 2 açaís", section: "Combos", price: 2500, stock: 5, options, build: { units: 2, name: "Açaí" } }, select: { id: true } })).id;
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("pedido com 2 açaís montados", () => {
  it("grava cada um com as suas escolhas e soma os adicionais dos dois", async () => {
    const o = await place(PICKS);
    const order = await saved(o.id);
    expect(order.subtotal).toBe(2500 + 300 + 200);
    const [item] = readOrderItems(order.items);
    expect(item.options.map((x) => [x.unit, x.group, x.name, x.price])).toEqual([
      ["Açaí 1", "Açaí 1: Sabor", "Tradicional", 0], ["Açaí 1", "Açaí 1: Adicionais", "Granola", 0], ["Açaí 1", "Açaí 1: Adicionais", "Nutella", 300],
      ["Açaí 2", "Açaí 2: Sabor", "Ninho", 200], ["Açaí 2", "Açaí 2: Adicionais", "Banana", 0],
    ]);
    expect(unitLines(item.options)).toEqual(["Açaí 1: Tradicional, Granola, Nutella", "Açaí 2: Ninho, Banana"]);
    // o estoque é do conjunto
    expect(await stock()).toBe(4);
  });

  it("tudo opcional e só o primeiro montado: o pedido guarda que são dois", async () => {
    await db.product.update({ where: { id }, data: { options: [options[1]] } });
    const read = async (picked: string[]) => readOrderItems((await saved((await place(picked)).id)).items)[0];
    expect(unitLinesOf(await read(["m1-gra"]))).toEqual(["Açaí 1: Granola", "Açaí 2: sem escolhas"]);
    expect(await read(["m1-gra", "m2-ban"])).not.toHaveProperty("units");
  });

  it("a loja mudou quantos vêm com a página do cliente aberta: pede para escolher de novo, não manda faltando um", async () => {
    await db.product.update({ where: { id }, data: { options: [options[1]], build: { units: 3, name: "Açaí" } } });
    await expect(place(["m1-gra"], 1, randomUUID(), 2)).rejects.toThrow("O jeito de montar Combo 2 açaís mudou. Atualize a página e escolha de novo.");
    await place(["m1-gra"], 1, randomUUID(), 3);
    expect(await stock()).toBe(4);
  });

  it("dois combos: tudo em dobro", async () => {
    const o = await place(PICKS, 2);
    expect((await saved(o.id)).subtotal).toBe(6000);
    expect(await stock()).toBe(3);
  });

  it("recusa quando falta escolher no segundo, passa do limite ou vem escolha sem a unidade", async () => {
    for (const bad of [["m1-trad", "m1-gra"], [], ["trad", "gra"], ["m1-trad", "m1-nin", "m2-trad"], ["m1-trad", "m2-trad", "m3-trad"]])
      await expect(place(bad), bad.join()).rejects.toThrow(/As opções de Combo 2 açaís mudaram/);
    expect(await stock()).toBe(5);
  });

  it("escolha que acabou diz o nome, e o reenvio igual é o mesmo pedido", async () => {
    const key = randomUUID();
    const first = await place(PICKS, 1, key);
    expect((await place([...PICKS].reverse(), 1, key)).id).toBe(first.id);
    await db.product.update({ where: { id }, data: { options: [options[0], { ...options[1], choices: options[1].choices.map((c) => (c.id === "nut" ? { ...c, off: true } : c)) }] } });
    await expect(place(PICKS)).rejects.toThrow(/Nutella acabou/);
  });

  it("pedir de novo traz as duas montagens; o pedido de antes de ligar pede para montar", async () => {
    const again = async (orderId: string) => {
      const [i] = readOrderItems((await saved(orderId)).items);
      return addLine([], i.productId, i.qty, i.note, i.options.map((x) => x.id));
    };
    const lines = await again((await place(PICKS)).id);
    expect(settleBag(lines, await catalog())).toBeNull();
    expect(resolveLines(lines, await catalog())[0]).toMatchObject({ unitPrice: 3000, options: PICKS });

    await db.product.update({ where: { id }, data: { build: { units: 9 } } }); // não dá para ler: item comum
    const plain = await place(["trad", "gra"]);
    const old = await again(plain.id);
    expect(readOrderItems((await saved(plain.id)).items)[0].options.every((x) => !("unit" in x))).toBe(true);
    await db.product.update({ where: { id }, data: { build: { units: 2, name: "Açaí" } } });
    expect(settleBag(old, await catalog())).toMatchObject({ lines: old, waiting: true });
    expect(resolveLines(old, await catalog())[0].needsOptions).toBe("O jeito de montar mudou");
    await expect(place(["trad", "gra"])).rejects.toThrow(/mudaram/);
  });

  it("seis unidades com muitas escolhas passam no pedido e na prévia da sacola", async () => {
    const many = Array.from({ length: 2 }, (_, g) => ({ id: `g${g}`, name: `Grupo ${g}`, min: 0, max: 20, choices: Array.from({ length: 20 }, (_, n) => choice(`g${g}n${n}`, `Item ${g} ${n}`, 10)) }));
    await db.product.update({ where: { id }, data: { options: many, build: { units: 6, name: "" } } });
    const all = Array.from({ length: 6 }, (_, u) => many.flatMap((g) => g.choices.map((c) => `m${u + 1}-${c.id}`))).flat();
    expect(all).toHaveLength(240);
    const o = await place(all);
    expect((await saved(o.id)).subtotal).toBe(2500 + 2400);
    const r = await cartPreview({ storeId, lines: [{ productId: id, qty: 1, options: all }] });
    expect(r).toMatchObject({ ok: true, preview: { subtotal: 4900, count: 1 } });
  });
});
