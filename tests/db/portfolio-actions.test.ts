/**
 * Painel › Trabalhos realizados: criar, editar, apagar e reordenar (só a própria loja).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

import { deletePortfolioItem, movePortfolioItem, savePortfolioItem } from "@/app/painel/trabalhos/actions";

const img = (n: number) => `/api/uploads/${String(n).padStart(8, "0")}-0000-4000-8000-000000000000.webp`;
let storeId = "";
let otherStoreId = "";
let saved: { serviceKind: string | null };
let ownProduct = "";
let foreignProduct = "";

async function load() {
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true, extraCategory: true } })) as unknown as Record<string, unknown> };
}
function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ kind: "GALLERY", title: "Lavagem completa", details: "", description: "", images: JSON.stringify([img(1)]), productId: "", ...fields })) fd.set(k, v);
  return fd;
}
/** salva; o sucesso termina em redirect (lança NEXT_REDIRECT) */
async function save(fields: Record<string, string>) {
  try {
    const r = await savePortfolioItem(null, form(fields));
    if (!r) throw new Error("a ação devolveu nada");
    return r;
  } catch (e) {
    if ((e as Error).message === "NEXT_REDIRECT") return { ok: true as const };
    throw e;
  }
}
const mine = () => db.portfolioItem.findMany({ where: { storeId }, orderBy: { sortOrder: "asc" } });

beforeAll(async () => {
  const s = await db.store.findUniqueOrThrow({ where: { slug: "cantina-da-nonna" } });
  storeId = s.id;
  saved = { serviceKind: s.serviceKind };
  const other = await db.store.findUniqueOrThrow({ where: { slug: "burguer-do-ze" } });
  otherStoreId = other.id;
  ownProduct = (await db.product.findFirstOrThrow({ where: { storeId }, select: { id: true } })).id;
  foreignProduct = (await db.product.findFirstOrThrow({ where: { storeId: otherStoreId }, select: { id: true } })).id;
});
beforeEach(async () => {
  await db.portfolioItem.deleteMany({ where: { storeId: { in: [storeId, otherStoreId] } } });
  await db.store.update({ where: { id: storeId }, data: { serviceKind: null } });
  await load();
});
afterAll(async () => {
  await db.portfolioItem.deleteMany({ where: { storeId: { in: [storeId, otherStoreId] } } });
  await db.store.update({ where: { id: storeId }, data: saved });
  await db.$disconnect();
});

describe("savePortfolioItem", () => {
  it("cria no fim da ordem e liga ao serviço da própria loja", async () => {
    expect((await save({ title: "Primeiro" })).ok).toBe(true);
    expect((await save({ title: "Segundo", productId: ownProduct })).ok).toBe(true);
    const rows = await mine();
    expect(rows.map((r) => r.title)).toEqual(["Primeiro", "Segundo"]);
    expect(rows[1].sortOrder).toBeGreaterThan(rows[0].sortOrder);
    expect(rows[1].productId).toBe(ownProduct);
  });

  it("antes e depois: as fotos chegam em before e after", async () => {
    const fd = form({ kind: "BEFORE_AFTER", before: img(1), after: img(2) });
    fd.delete("images");
    try {
      await savePortfolioItem(null, fd);
    } catch (e) {
      if ((e as Error).message !== "NEXT_REDIRECT") throw e;
    }
    const [row] = await mine();
    expect(row.kind).toBe("BEFORE_AFTER");
    expect(row.images).toEqual([img(1), img(2)]);
    const half = form({ kind: "BEFORE_AFTER", before: img(1), after: "" });
    half.delete("images");
    const r = await savePortfolioItem(null, half);
    expect(r?.ok).toBe(false);
    expect(r?.errors?.images?.[0]).toBe("Envie a foto de antes e a de depois.");
  });

  it("limite de 30 trabalhos", async () => {
    await db.portfolioItem.createMany({ data: Array.from({ length: 30 }, (_, i) => ({ storeId, title: `T${i}`, images: [img(1)], sortOrder: i })) });
    const r = await save({ title: "Mais um" });
    expect(r.ok).toBe(false);
    expect(r.message).toBe("Você chegou ao limite de 30 trabalhos.");
    expect(await db.portfolioItem.count({ where: { storeId } })).toBe(30);
  });

  it("loja de saúde: antes e depois recusado", async () => {
    await db.store.update({ where: { id: storeId }, data: { serviceKind: "health" } });
    await load();
    const r = await save({ kind: "BEFORE_AFTER", images: JSON.stringify([img(1), img(2)]) });
    expect(r.ok).toBe(false);
    expect("errors" in r && r.errors?.kind?.[0]).toMatch(/saúde/i);
    expect(await db.portfolioItem.count({ where: { storeId } })).toBe(0);
  });

  it("serviço de outra loja e foto de outro site são recusados", async () => {
    const a = await save({ productId: foreignProduct });
    expect(a.ok).toBe(false);
    expect("errors" in a && a.errors?.productId).toBeTruthy();
    const b = await save({ images: JSON.stringify(["https://exemplo.com/x.jpg"]) });
    expect(b.ok).toBe(false);
    expect("errors" in b && b.errors?.images).toBeTruthy();
    expect(await db.portfolioItem.count({ where: { storeId } })).toBe(0);
  });

  it("edita o próprio trabalho; o de outra loja não muda", async () => {
    const own = await db.portfolioItem.create({ data: { storeId, title: "Velho", images: [img(1)] } });
    const foreign = await db.portfolioItem.create({ data: { storeId: otherStoreId, title: "Alheio", images: [img(1)] } });
    expect((await save({ id: own.id, title: "Novo" })).ok).toBe(true);
    expect((await db.portfolioItem.findUniqueOrThrow({ where: { id: own.id } })).title).toBe("Novo");
    const r = await save({ id: foreign.id, title: "Invadido" });
    expect(r.ok).toBe(false);
    expect((await db.portfolioItem.findUniqueOrThrow({ where: { id: foreign.id } })).title).toBe("Alheio");
  });
});

describe("deletePortfolioItem e movePortfolioItem", () => {
  it("apaga só o da própria loja", async () => {
    const own = await db.portfolioItem.create({ data: { storeId, title: "A", images: [img(1)] } });
    const foreign = await db.portfolioItem.create({ data: { storeId: otherStoreId, title: "B", images: [img(1)] } });
    await deletePortfolioItem(foreign.id);
    await deletePortfolioItem(own.id);
    expect(await db.portfolioItem.findUnique({ where: { id: own.id } })).toBeNull();
    expect(await db.portfolioItem.findUnique({ where: { id: foreign.id } })).not.toBeNull();
  });

  it("troca a posição com o vizinho; o primeiro não sobe", async () => {
    const [a, b, c] = await Promise.all(
      ["A", "B", "C"].map((title, i) => db.portfolioItem.create({ data: { storeId, title, images: [img(1)], sortOrder: i } })),
    );
    await movePortfolioItem(b.id, "up");
    expect((await mine()).map((r) => r.title)).toEqual(["B", "A", "C"]);
    await movePortfolioItem(b.id, "up");
    expect((await mine()).map((r) => r.title)).toEqual(["B", "A", "C"]);
    await movePortfolioItem(a.id, "down");
    expect((await mine()).map((r) => r.title)).toEqual(["B", "C", "A"]);
    expect(c.id).toBeTruthy();
  });
});
