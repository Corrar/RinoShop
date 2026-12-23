/**
 * Painel › Fidelidade › Aviso perto da loja: "estou na loja" marca o ponto exato.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));

import { markStoreSpot } from "@/app/painel/fidelidade/actions";

const TAG = `ponto-vt-${randomUUID().slice(0, 8)}`;
let storeId = "";
let ownerId = "";
const spot = () => db.store.findUniqueOrThrow({ where: { id: storeId }, select: { latitude: true, longitude: true, geocodedAt: true } });

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Ponto", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: category.id, name: "Ponto Vitest", address: "Rua A, 1", city: "Rinópolis", state: "SP" } })).id;
});
beforeEach(async () => {
  await db.store.update({ where: { id: storeId }, data: { latitude: null, longitude: null, geocodedAt: null } });
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId } })) as unknown as Record<string, unknown> };
});
afterAll(async () => {
  await db.store.delete({ where: { id: storeId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("markStoreSpot", () => {
  it("ponto bom, na cidade da loja: grava", async () => {
    expect((await markStoreSpot(-21.7241, -50.71986, 12)).ok).toBe(true);
    const s = await spot();
    expect(s.latitude).toBeCloseTo(-21.7241, 5);
    expect(s.longitude).toBeCloseTo(-50.71986, 5);
    expect(s.geocodedAt).toBeInstanceOf(Date);
  });
  it("sinal fraco, outra cidade e valor inválido são recusados sem mexer no ponto", async () => {
    expect((await markStoreSpot(-21.7241, -50.71986, 900)).message).toContain("sinal");
    expect((await markStoreSpot(-23.55, -46.63, 10)).message).toContain("Rinópolis");
    expect((await markStoreSpot(Number.NaN, 0, 10)).ok).toBe(false);
    expect((await spot()).latitude).toBeNull();
  });
  it("loja sem endereço público: pede o endereço antes", async () => {
    me = { store: { ...me.store, address: " " } };
    expect((await markStoreSpot(-21.7241, -50.71986, 12)).message).toContain("endereço");
    expect((await spot()).latitude).toBeNull();
  });
});
