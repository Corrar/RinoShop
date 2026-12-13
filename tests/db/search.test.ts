import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getSearchIndex, search } from "@/lib/search";
import { clearPublicCache } from "@/lib/public-cache";

const WORD = "zabumbaburguer";
let product: { id: string; name: string } | null = null;

afterAll(async () => {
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

  it("busca pelo nome de uma loja não mostra itens de outra loja", async () => {
    const r = await search("pizzaria quente");
    expect(r.stores[0]?.name).toBe("Pizzaria Quente");
    // a Pizzaria Quente não tem cardápio: as pizzas da Forno a Lenha não entram como itens
    expect(r.products.filter((p) => p.store.name !== "Pizzaria Quente")).toHaveLength(0);
    // busca genérica continua trazendo itens de todas
    expect((await search("pizza calabresa")).products.length).toBeGreaterThan(0);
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
