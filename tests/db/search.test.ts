import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getSearchIndex, search } from "@/lib/search";
import { clearPublicCache } from "@/lib/public-cache";
import { getSearchInsights, getStoreDemand } from "@/lib/queries/admin";

const WORD = "zabumbaburguer";
let product: { id: string; name: string } | null = null;

// pizzaria sem cardápio (como a "Pizzaria Quente" publicada): o seed não tem uma, o teste cria
const BRASA = "pizzaria-brasa-teste-busca";
beforeAll(async () => {
  const forno = await db.store.findUniqueOrThrow({ where: { slug: "pizzaria-forno-a-lenha" }, select: { ownerId: true, categoryId: true } });
  await db.store.deleteMany({ where: { slug: BRASA } });
  await db.store.create({ data: { slug: BRASA, name: "Pizzaria Brasa", ownerId: forno.ownerId, categoryId: forno.categoryId } });
  clearPublicCache();
});

afterAll(async () => {
  await db.store.deleteMany({ where: { slug: BRASA } });
  clearPublicCache();
  if (product) await db.product.update({ where: { id: product.id }, data: { name: product.name } });
  await db.$disconnect();
});

describe("busca", () => {
  it("acha pizzaria por categoria, com erro de digitação e plural", async () => {
    for (const q of ["pizza", "pizzaria", "pizzas"]) {
      const r = await search(q);
      expect(r.stores.length, q).toBeGreaterThan(0);
      expect(r.stores[0].category.slug).toBe("pizzarias");
    }
    const typo = await search("pizaria");
    expect(typo.stores[0]?.category.slug).toBe("pizzarias");
  });

  it("busca pelo nome de uma loja: ela vem primeiro e não mostra itens de outra loja", async () => {
    await getSearchIndex(); // a primeira chamada pode servir o índice antigo enquanto refaz
    const r = await search("pizzaria brasa");
    expect(r.stores[0]?.name).toBe("Pizzaria Brasa");
    // a contagem de resultados é só dela; as outras pizzarias são "relacionadas"
    expect(r.total - r.relatedTotal).toBe(1);
    expect(r.relatedTotal).toBe(r.stores.filter((s) => s.related).length);
    // ela não tem cardápio: as pizzas da Forno a Lenha não entram como itens
    expect(r.products.filter((p) => p.store.name !== "Pizzaria Brasa")).toHaveLength(0);
    // nem pelas lojas relacionadas (a página de busca junta os itens delas na aba "Itens")
    expect(r.stores.filter((s) => s.name !== "Pizzaria Brasa").flatMap((s) => s.matchedProducts)).toHaveLength(0);
    // busca genérica continua trazendo itens de todas
    expect((await search("pizza calabresa")).products.length).toBeGreaterThan(0);
  });

  it("remédio de receita não aparece como item (nem com promoção gravada), mas a farmácia sim", async () => {
    const rx = await db.product.findFirstOrThrow({
      where: { requiresPrescription: true, name: { startsWith: "Losartana" } },
      select: { id: true, price: true, promoPrice: true, store: { select: { name: true } } },
    });
    await db.product.update({ where: { id: rx.id }, data: { promoPrice: rx.price - 100 } });
    try {
      clearPublicCache();
      await getSearchIndex();
      await getSearchIndex();
      const r = await search("losartana");
      expect(r.products.map((p) => p.id)).not.toContain(rx.id);
      expect(r.stores.flatMap((s) => s.matchedProducts).map((p) => p.id)).not.toContain(rx.id);
      expect(r.stores.map((s) => s.name)).toContain(rx.store.name);
    } finally {
      await db.product.update({ where: { id: rx.id }, data: { promoPrice: rx.promoPrice } });
      clearPublicCache();
    }
  });

  it("depois de uma alteração (revalidatePath), o índice é refeito e acha o produto novo", async () => {
    product = await db.product.findFirstOrThrow({ where: { available: true, store: { slug: "burguer-do-ze" } }, select: { id: true, name: true } });
    expect((await search(WORD)).products).toHaveLength(0);
    await db.product.update({ where: { id: product.id }, data: { name: `Lanche ${WORD}` } });
    clearPublicCache();
    await getSearchIndex(); // primeira chamada pode servir o índice antigo enquanto refaz
    await getSearchIndex();
    const r = await search(WORD);
    expect(r.products.map((p) => p.id)).toContain(product.id);
  });
});

describe("insights de busca", () => {
  it("ignora buscas sem sentido já gravadas", async () => {
    const rows = [
      ["tst-noise-1", "Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"],
      ["tst-noise-2", "asdfgh", "asdfgh"],
      ["tst-noise-3", "Chaveiro teste zumbido", "chaveiro teste zumbido"],
    ];
    await db.searchLog.deleteMany({ where: { id: { startsWith: "tst-noise-" } } });
    await db.searchLog.createMany({ data: rows.map(([id, query, normalized]) => ({ id, query, normalized, resultsCount: 0 })) });
    try {
      const [s, demand] = await Promise.all([getSearchInsights(1), getStoreDemand(1)]);
      const labels = demand.items.map((d) => d.label);
      const terms = [...s.top.map((t) => t.term), ...labels.map((l) => l.toLowerCase())];
      expect(labels).toContain("Chaveiro teste zumbido");
      expect(terms).not.toContain("asdfgh");
      expect(terms.some((t) => t.startsWith("aaaa"))).toBe(false);
    } finally {
      await db.searchLog.deleteMany({ where: { id: { startsWith: "tst-noise-" } } });
    }
  });
});
