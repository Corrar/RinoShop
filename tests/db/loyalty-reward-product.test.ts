/**
 * Produto do prêmio do cartão fidelidade (precisa de DATABASE_URL com o seed).
 * Cria produtos de teste na "acai-tropical" e apaga tudo no fim.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getRewardProduct, listRewardProducts } from "@/lib/loyalty-server";

let store: { id: string; loyaltyRewardType: string; loyaltyRewardProductId: string | null };
let other: { id: string };
const created: string[] = [];

async function newProduct(storeId: string, data: { price?: number; promoPrice?: number | null; available?: boolean; priceType?: string; stock?: number | null }) {
  const p = await db.product.create({
    data: {
      storeId,
      name: "Prêmio teste",
      price: data.price ?? 1500,
      promoPrice: data.promoPrice ?? null,
      available: data.available ?? true,
      priceType: data.priceType ?? "FIXED",
      stock: data.stock ?? null,
    },
    select: { id: true },
  });
  created.push(p.id);
  return p.id;
}

beforeAll(async () => {
  store = await db.store.findUniqueOrThrow({
    where: { slug: "acai-tropical" },
    select: { id: true, loyaltyRewardType: true, loyaltyRewardProductId: true },
  });
  other = await db.store.findFirstOrThrow({ where: { id: { not: store.id } }, select: { id: true } });
});

afterAll(async () => {
  await db.store.update({
    where: { id: store.id },
    data: { loyaltyRewardType: store.loyaltyRewardType, loyaltyRewardProductId: store.loyaltyRewardProductId },
  });
  await db.product.deleteMany({ where: { id: { in: created } } });
});

describe("getRewardProduct", () => {
  it("usa o preço de promoção quando é menor", async () => {
    const id = await newProduct(store.id, { price: 1500, promoPrice: 1200 });
    expect(await getRewardProduct(store.id, id)).toMatchObject({ id, name: "Prêmio teste", price: 1200, usable: true });
  });
  it("ignora promoção maior que o preço", async () => {
    const id = await newProduct(store.id, { price: 1500, promoPrice: 1800 });
    expect(await getRewardProduct(store.id, id)).toMatchObject({ price: 1500, usable: true });
  });
  it("indisponível, 'a partir de' ou sem estoque não pode ser usado", async () => {
    for (const data of [{ available: false }, { priceType: "FROM" }, { stock: 0 }]) {
      const id = await newProduct(store.id, data);
      expect(await getRewardProduct(store.id, id)).toMatchObject({ id, usable: false });
    }
  });
  it("estoque positivo pode", async () => {
    const id = await newProduct(store.id, { stock: 3 });
    expect(await getRewardProduct(store.id, id)).toMatchObject({ usable: true });
  });
  it("produto de outra loja ou sem id: null", async () => {
    const id = await newProduct(other.id, {});
    expect(await getRewardProduct(store.id, id)).toBeNull();
    expect(await getRewardProduct(store.id, null)).toBeNull();
    expect(await getRewardProduct(store.id, "nao-existe")).toBeNull();
  });
});

describe("listRewardProducts", () => {
  it("só lista os que podem ser prêmio, da própria loja", async () => {
    const ok = await newProduct(store.id, {});
    const off = await newProduct(store.id, { available: false });
    const outra = await newProduct(other.id, {});
    const ids = (await listRewardProducts(store.id)).map((p) => p.id);
    expect(ids).toContain(ok);
    expect(ids).not.toContain(off);
    expect(ids).not.toContain(outra);
  });
});

describe("produto do prêmio apagado", () => {
  it("zera o produto do prêmio da loja (SetNull)", async () => {
    const id = await newProduct(store.id, {});
    await db.store.update({ where: { id: store.id }, data: { loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: id } });
    await db.product.delete({ where: { id } });
    const s = await db.store.findUniqueOrThrow({ where: { id: store.id }, select: { loyaltyRewardType: true, loyaltyRewardProductId: true } });
    expect(s).toEqual({ loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: null });
  });
});
