/** Prévia da sacola esperando (cartão do início): loja, itens com foto e subtotal do catálogo atual. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getCartPreview } from "@/lib/cart-preview";

const TAG = `previa-${randomUUID().slice(0, 8)}`;
const ids: { users: string[]; stores: string[] } = { users: [], stores: [] };
let store: { id: string; slug: string };
let smash: string, combo: string, off: string;

async function makeStore(name: string, status: "ACTIVE" | "SUSPENDED" = "ACTIVE", deleted = false) {
  const owner = await db.user.create({
    data: { email: `${TAG}-${ids.users.length}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" },
    select: { id: true },
  });
  ids.users.push(owner.id);
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  const s = await db.store.create({
    data: {
      slug: `${TAG}-${ids.stores.length}`,
      ownerId: owner.id,
      categoryId: category.id,
      name,
      status,
      deletedAt: deleted ? new Date() : null,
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
});

describe("getCartPreview", () => {
  it("monta loja, itens na ordem da sacola e subtotal com o preço atual", async () => {
    const p = await getCartPreview(store.id, [
      { productId: smash, qty: 2, options: [] },
      { productId: combo, qty: 1, options: [] },
    ]);
    expect(p?.store).toMatchObject({ name: "Burguer Prévia", slug: store.slug, brandColor: "#123456", open: true });
    expect(p?.items.map((i) => [i.name, i.qty])).toEqual([
      ["Smash Duplo", 2],
      ["Combo Família", 1],
    ]);
    expect(p?.items[0].emoji).toBeTruthy();
    expect(p?.subtotal).toBe(2 * 2490 + 8990);
    expect(p?.estimate).toBeNull();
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
