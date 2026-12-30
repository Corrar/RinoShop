/** Assistente em loja de roupa: "Colocar na loja" cria a peça com 1 unidade de cada tamanho. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/billing", () => ({ getStoreLimits: async () => ({ maxProducts: null, maxCoupons: null }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, updateTag: () => {} }));

import { addGuideItems } from "@/app/painel/assistente/actions";
import { localReply } from "@/lib/store-guide/local";
import type { GuidePick, GuidePlan } from "@/lib/store-guide/types";
import { sizeSummary, variantAxes } from "@/lib/variants";
import { loadVariants, sellAtCounter } from "@/lib/variants-server";

let ownerId = "";
let storeId = "";
const cats: Record<string, string> = {};
const as = async (category: string) => {
  await db.store.update({ where: { id: storeId }, data: { categoryId: cats[category] } });
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
};
/** a conversa e as marcas da tela, com o preço que a pessoa completou */
const picks = (story: string, trade: "fashion" | "retail", price: string): GuidePick[] =>
  (localReply({ story, turns: [] }, { trade, service: false, health: false, sellsVehicles: false, category: "moda", sections: [], existing: [], existingIds: [] }) as GuidePlan).items.map((i) => ({
    name: i.name, description: i.description, section: i.section, fix: i.fix, asks: i.asks, answers: (i.asks.some((a) => a.key === "price") ? { price } : {}) as Record<string, string>, minutes: i.minutes, leadDays: i.leadDays,
  }));
const rows = () => db.product.findMany({ where: { storeId }, orderBy: { sortOrder: "asc" } });

beforeAll(async () => {
  for (const slug of ["moda", "presentes"]) cats[slug] = (await db.category.upsert({ where: { slug }, update: {}, create: { slug, name: slug } })).id;
  ownerId = (await db.user.create({ data: { name: "Boutique da Praça", email: `assistente-peca-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: `assistente-peca-${randomUUID().slice(0, 8)}`, ownerId, categoryId: cats.moda, name: "Boutique da Praça" } })).id;
});
beforeEach(() => db.product.deleteMany({ where: { storeId } }));
afterAll(async () => {
  if (storeId) await db.store.deleteMany({ where: { id: storeId } });
  if (ownerId) await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("addGuideItems em loja de roupa", () => {
  it("vestido, blusa e calça do P ao GG: eixo, 1 de cada e a soma certa", async () => {
    await as("moda");
    expect(await addGuideItems({ picks: [...picks("Vendo vestido, blusa e calça do P ao GG", "fashion", "89,90"), ...picks("Vendo bolsa 90", "fashion", "")], asService: null })).toEqual({ ok: true, added: 4, skipped: [] });
    const made = await rows();
    const grids = await loadVariants(made.map((p) => p.id));
    expect(made.map((p) => [p.name, p.stock, p.price])).toEqual([["Vestido", 4, 8990], ["Blusa", 4, 8990], ["Calça", 4, 8990], ["Bolsa", null, 9000]]);
    for (const p of made.slice(0, 3)) {
      expect(variantAxes(p.options).size).not.toBeNull();
      expect(sizeSummary(p.options, grids.get(p.id)!)).toEqual(["P", "M", "G", "GG"].map((name) => ({ name, qty: 1 })));
    }
    expect(grids.has(made[3].id)).toBe(false);

    // o "Vendi" já funciona, e o segundo P não existe
    const [dress] = made;
    const p = { s: variantAxes(dress.options).size!.choices[0].id, c: "" };
    const shop = me.store as { id: string; slug: string };
    expect(await sellAtCounter(shop, dress.id, p)).toMatchObject({ ok: true, left: 0, stock: 3 });
    expect(await sellAtCounter(shop, dress.id, p)).toMatchObject({ ok: false, code: "GONE" });
  });

  it("tocar duas vezes não repete a peça nem as quantidades", async () => {
    await as("moda");
    const same = picks("Vendo vestido do P ao GG", "fashion", "89,90");
    await addGuideItems({ picks: same, asService: null });
    expect(await addGuideItems({ picks: same, asService: null })).toEqual({ ok: true, added: 0, skipped: ["Vestido"] });
    const [p] = await rows();
    expect(await db.productVariant.count({ where: { product: { storeId } } })).toBe(4);
    expect(p.stock).toBe(4);
  });

  it("loja de outro ramo fica como antes: sem quantidade", async () => {
    await as("presentes");
    await addGuideItems({ picks: picks("Vendo camiseta do P ao GG por 40", "retail", "40"), asService: null });
    const [p] = await rows();
    expect(p.stock).toBeNull();
    expect(variantAxes(p.options).size).toBeNull();
    expect(await db.productVariant.count({ where: { productId: p.id } })).toBe(0);
  });
});
