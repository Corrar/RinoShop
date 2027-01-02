/** Prévia da sacola esperando (cartão do início): loja, itens com foto e subtotal do catálogo atual. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getCartPreview } from "@/lib/cart-preview";
import { openState } from "@/lib/hours";

const TAG = `previa-${randomUUID().slice(0, 8)}`;
const ids: { users: string[]; stores: string[]; categories: string[] } = { users: [], stores: [], categories: [] };
let store: { id: string; slug: string };
let smash: string, combo: string, off: string;

async function makeStore(
  name: string,
  status: "ACTIVE" | "SUSPENDED" = "ACTIVE",
  deleted = false,
  extra: { categoryId?: string; acceptingOrders?: boolean } = {},
) {
  const owner = await db.user.create({
    data: { email: `${TAG}-${ids.users.length}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" },
    select: { id: true },
  });
  ids.users.push(owner.id);
  const category = extra.categoryId
    ? { id: extra.categoryId }
    : await db.category.findFirstOrThrow({ where: { active: true, slug: { notIn: ["farmacias", "saude"] } }, select: { id: true } });
  const s = await db.store.create({
    data: {
      slug: `${TAG}-${ids.stores.length}`,
      ownerId: owner.id,
      categoryId: category.id,
      name,
      status,
      deletedAt: deleted ? new Date() : null,
      acceptingOrders: extra.acceptingOrders ?? true,
      brandColor: "#123456",
      openingHours: JSON.stringify({ 0: [["00:00", "23:59"]], 1: [["00:00", "23:59"]], 2: [["00:00", "23:59"]], 3: [["00:00", "23:59"]], 4: [["00:00", "23:59"]], 5: [["00:00", "23:59"]], 6: [["00:00", "23:59"]] }),
      whatsapp: "18990000000",
      city: "Rinópolis",
      state: "SP",
      address: "Rua A, 1",
      neighborhood: "Centro",
    },
    select: { id: true, slug: true },
  });
  ids.stores.push(s.id);
  return s;
}

const product = (storeId: string, name: string, price: number, extra: Record<string, unknown> = {}) =>
  db.product.create({ data: { storeId, name, price, ...extra }, select: { id: true } }).then((p) => p.id);

beforeAll(async () => {
  store = await makeStore("Burguer Prévia");
  smash = await product(store.id, "Smash Duplo", 2890, { promoPrice: 2490, imageUrl: null });
  combo = await product(store.id, "Combo Família", 8990);
  off = await product(store.id, "Milkshake", 1500, { available: false });
});

afterAll(async () => {
  await db.product.deleteMany({ where: { storeId: { in: ids.stores } } });
  await db.store.deleteMany({ where: { id: { in: ids.stores } } });
  await db.user.deleteMany({ where: { id: { in: ids.users } } });
  await db.category.deleteMany({ where: { id: { in: ids.categories } } });
});

describe("getCartPreview", () => {
  it("monta loja, itens na ordem da sacola e subtotal com o preço atual", async () => {
    const p = await getCartPreview(store.id, [
      { productId: smash, qty: 2, options: [] },
      { productId: combo, qty: 1, options: [] },
    ]);
    expect(p?.store).toMatchObject({ name: "Burguer Prévia", slug: store.slug, brandColor: "#123456", acceptingOrders: true });
    // o horário vem cru: o aparelho calcula "aberto/fechado" na hora em que mostra
    expect(openState(p?.store.openingHours).open).toBe(true);
    expect(p?.items.map((i) => [i.name, i.qty])).toEqual([
      ["Smash Duplo", 2],
      ["Combo Família", 1],
    ]);
    expect(p?.items[0].emoji).toBeTruthy();
    expect(p?.subtotal).toBe(2 * 2490 + 8990);
    expect(p?.estimate).toBeNull();
    expect(p?.count).toBe(3);
    expect(p?.discreet).toBe(false);
  });

  it("mesmo produto em duas linhas (escolhas diferentes): um nome e uma foto, quantidades somadas", async () => {
    const p = await getCartPreview(store.id, [
      { productId: smash, qty: 1, options: [] },
      { productId: combo, qty: 1, options: [] },
      { productId: smash, qty: 2, options: [] },
    ]);
    expect(p?.items.map((i) => [i.name, i.qty])).toEqual([
      ["Smash Duplo", 3],
      ["Combo Família", 1],
    ]);
    expect(p?.subtotal).toBe(3 * 2490 + 8990);
  });

  it("adicional que acabou: a linha continua, sem ele, como na sacola da loja", async () => {
    const options = [{ id: "g1", name: "Extras", min: 0, max: 2, choices: [{ id: "bacon", name: "Bacon", price: 400, off: true }, { id: "ovo", name: "Ovo", price: 200 }] }];
    const id = await product(store.id, "Xis da casa", 2000, { options });
    const p = await getCartPreview(store.id, [{ productId: id, qty: 1, options: ["bacon", "ovo"] }]);
    expect([p?.count, p?.subtotal]).toEqual([1, 2200]);
  });

  it("farmácia: sem nomes nem fotos dos itens (só quantidade e total)", async () => {
    let farm = await db.category.findUnique({ where: { slug: "farmacias" }, select: { id: true } });
    if (!farm) {
      farm = await db.category.create({ data: { slug: "farmacias", name: "Farmácias" }, select: { id: true } });
      ids.categories.push(farm.id);
    }
    const f = await makeStore("Farmácia Prévia", "ACTIVE", false, { categoryId: farm.id });
    const teste = await product(f.id, "Teste de gravidez", 2000);
    const p = await getCartPreview(f.id, [{ productId: teste, qty: 2, options: [] }]);
    expect(p?.discreet).toBe(true);
    expect(p?.items).toEqual([]);
    expect(JSON.stringify(p)).not.toContain("gravidez");
    expect(p?.count).toBe(2);
    expect(p?.subtotal).toBe(4000);
  });

  it("nutricionista cadastrada em Serviços: como na farmácia", async () => {
    const s = await makeStore("Lívia Exemplo Nutricionista", "ACTIVE", false, { categoryId: (await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } })).id });
    const p = await getCartPreview(s.id, [{ productId: await product(s.id, "Consulta para diabetes", 9000), qty: 1, options: [] }]);
    expect(p).toMatchObject({ discreet: true, items: [], count: 1 });
  });

  it("pedidos pausados: a prévia avisa", async () => {
    const paused = await makeStore("Loja Pausada", "ACTIVE", false, { acceptingOrders: false });
    const b = await product(paused.id, "Bolo", 3000);
    expect((await getCartPreview(paused.id, [{ productId: b, qty: 1, options: [] }]))?.store.acceptingOrders).toBe(false);
  });

  it("some como a página pública: dono desativado ou categoria desativada", async () => {
    const banned = await makeStore("Loja Dono Banido");
    await db.user.update({ where: { id: ids.users[ids.users.length - 1] }, data: { active: false } });
    const off = await db.category.create({ data: { slug: `${TAG}-off`, name: "Desligada", active: false }, select: { id: true } });
    ids.categories.push(off.id);
    const hidden = await makeStore("Loja Categoria Off", "ACTIVE", false, { categoryId: off.id });
    const pb = await product(banned.id, "X", 100);
    const ph = await product(hidden.id, "Y", 100);
    expect(await getCartPreview(banned.id, [{ productId: pb, qty: 1, options: [] }])).toBeNull();
    expect(await getCartPreview(hidden.id, [{ productId: ph, qty: 1, options: [] }])).toBeNull();
  });

  it("item que saiu do cardápio não entra", async () => {
    const p = await getCartPreview(store.id, [
      { productId: off, qty: 1, options: [] },
      { productId: combo, qty: 1, options: [] },
    ]);
    expect(p?.items.map((i) => i.name)).toEqual(["Combo Família"]);
    expect(p?.subtotal).toBe(8990);
  });

  it("loja suspensa, apagada ou inexistente: nada", async () => {
    const suspended = await makeStore("Loja Suspensa", "SUSPENDED");
    const gone = await makeStore("Loja Apagada", "ACTIVE", true);
    expect(await getCartPreview(suspended.id, [{ productId: smash, qty: 1, options: [] }])).toBeNull();
    expect(await getCartPreview(gone.id, [{ productId: smash, qty: 1, options: [] }])).toBeNull();
    expect(await getCartPreview("nao-existe", [{ productId: smash, qty: 1, options: [] }])).toBeNull();
  });

  it("produto de outra loja não vaza para esta", async () => {
    const other = await makeStore("Outra Loja");
    const foreign = await product(other.id, "Pizza Alheia", 5000);
    const p = await getCartPreview(store.id, [{ productId: foreign, qty: 1, options: [] }]);
    expect(p?.items).toEqual([]);
  });
});
