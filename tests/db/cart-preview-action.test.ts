/** Ação da prévia da sacola: entrada validada e limitada antes de consultar o banco. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.47" }) }));

const { cartPreview } = await import("@/app/(site)/cart-reminder-actions");

const TAG = `previa-acao-${randomUUID().slice(0, 8)}`;
const ids: { user?: string; store?: string; product?: string } = {};

beforeAll(async () => {
  const owner = await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
  ids.user = owner.id;
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  const store = await db.store.create({
    data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Loja Prévia", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro" },
    select: { id: true },
  });
  ids.store = store.id;
  ids.product = (await db.product.create({ data: { storeId: store.id, name: "Bolo", price: 3000 }, select: { id: true } })).id;
});

afterAll(async () => {
  if (ids.store) await db.product.deleteMany({ where: { storeId: ids.store } });
  if (ids.store) await db.store.deleteMany({ where: { id: ids.store } });
  if (ids.user) await db.user.deleteMany({ where: { id: ids.user } });
});

describe("cartPreview", () => {
  it("devolve a prévia de uma sacola válida", async () => {
    const r = await cartPreview({ storeId: ids.store, lines: [{ productId: ids.product, qty: 2, options: [] }] });
    expect(r.ok && r.preview?.store.name).toBe("Loja Prévia");
    expect(r.ok && r.preview?.subtotal).toBe(6000);
  });

  it("loja que saiu do ar: resposta certa com prévia vazia (o cartão some)", async () => {
    expect(await cartPreview({ storeId: "loja-que-nao-existe", lines: [{ productId: ids.product, qty: 1, options: [] }] })).toEqual({ ok: true, preview: null });
  });

  it("linha com muitas escolhas (até o limite da sacola) não derruba a prévia", async () => {
    const opts = Array.from({ length: 50 }, (_, i) => `op${i}`);
    const r = await cartPreview({ storeId: ids.store, lines: [{ productId: ids.product, qty: 1, options: opts }] });
    expect(r.ok).toBe(true);
  });

  it("recusa entrada inválida sem consultar", async () => {
    expect(await cartPreview("lixo")).toEqual({ ok: false });
    expect(await cartPreview({ storeId: ids.store, lines: [] })).toEqual({ ok: false });
    expect(await cartPreview({ storeId: ids.store, lines: [{ productId: ids.product, qty: 0, options: [] }] })).toEqual({ ok: false });
    const many = Array.from({ length: 81 }, () => ({ productId: ids.product, qty: 1, options: [] }));
    expect(await cartPreview({ storeId: ids.store, lines: many })).toEqual({ ok: false });
  });
});
