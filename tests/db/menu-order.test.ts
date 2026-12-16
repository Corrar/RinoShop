import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { groupBySection } from "@/lib/menu-order";
import { saveMenuOrderFor } from "@/lib/menu-order-server";

/** Usa a loja de exemplo local e devolve a ordem original no fim */
let storeId = "";
let otherProduct: { id: string; sortOrder: number } | null = null;
let before: { id: string; sortOrder: number }[] = [];

const load = () =>
  db.product.findMany({
    where: { storeId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, section: true, sortOrder: true },
  });

beforeAll(async () => {
  const store = await db.store.findUniqueOrThrow({ where: { slug: "acai-tropical" }, select: { id: true } });
  storeId = store.id;
  before = (await load()).map((p) => ({ id: p.id, sortOrder: p.sortOrder }));
  otherProduct = await db.product.findFirst({ where: { storeId: { not: storeId } }, select: { id: true, sortOrder: true } });
});

afterAll(async () => {
  for (const p of before) await db.product.update({ where: { id: p.id }, data: { sortOrder: p.sortOrder } });
});

describe("gravar a ordem do cardápio", () => {
  it("regrava a ordem das seções e dos produtos como o lojista arrumou", async () => {
    const groups = groupBySection(await load());
    expect(groups.length).toBeGreaterThan(1);
    // última seção vai para o começo, com os produtos de trás para frente
    const wanted = [groups[groups.length - 1], ...groups.slice(0, -1)].map((g, i) => (i === 0 ? [...g.items].reverse() : g.items));
    const ids = wanted.flat().map((p) => p.id);
    const changed = await saveMenuOrderFor(storeId, ids);
    expect(changed).toBe(ids.length);
    const after = await load();
    expect(after.map((p) => p.id)).toEqual(ids);
    expect(groupBySection(after)[0].section).toBe(groups[groups.length - 1].section);
    // numeração sem buraco nem repetição: a vitrine não depende do desempate por data
    expect(after.map((p) => p.sortOrder)).toEqual(ids.map((_, i) => i));
  });

  it("id de produto de outra loja não é tocado nem entra na ordem", async () => {
    expect(otherProduct).not.toBeNull();
    const ids = (await load()).map((p) => p.id);
    await saveMenuOrderFor(storeId, [otherProduct!.id, ...ids]);
    const still = await db.product.findUniqueOrThrow({ where: { id: otherProduct!.id }, select: { sortOrder: true, storeId: true } });
    expect(still.sortOrder).toBe(otherProduct!.sortOrder);
    expect(still.storeId).not.toBe(storeId);
    expect((await load()).map((p) => p.id)).toEqual(ids);
  });

  it("lista incompleta não perde produto: o que faltou continua no cardápio", async () => {
    const all = await load();
    const some = all.slice(0, 2).map((p) => p.id);
    await saveMenuOrderFor(storeId, some);
    const after = await load();
    expect(after).toHaveLength(all.length);
    expect(new Set(after.map((p) => p.sortOrder)).size).toBe(all.length);
  });

  it("lista gigante é recusada sem mexer em nada", async () => {
    const ids = (await load()).map((p) => p.id);
    await expect(saveMenuOrderFor(storeId, Array.from({ length: 5001 }, (_, i) => `x${i}`))).rejects.toThrow();
    expect((await load()).map((p) => p.id)).toEqual(ids);
  });

  it("lista vazia não bagunça: o cardápio fica na ordem que já tinha", async () => {
    const ids = (await load()).map((p) => p.id);
    await saveMenuOrderFor(storeId, []);
    expect((await load()).map((p) => p.id)).toEqual(ids);
  });
});
