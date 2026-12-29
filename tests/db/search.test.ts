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

/** o índice novo, já com a alteração feita no banco (a primeira chamada pode servir o antigo enquanto refaz) */
async function freshIndex() {
  clearPublicCache();
  await getSearchIndex();
  await getSearchIndex();
}

describe("nome comum do comércio ou da profissão", () => {
  const first = async (q: string) => {
    const r = await search(q);
    return { slug: r.stores[0]?.slug, category: r.stores[0]?.category.slug, fit: r.fit };
  };

  it("lanchonete, salgadinho e parecidos acham as lojas de lanches", async () => {
    for (const q of ["lanchonete", "Lanchonetes", "salgadinho", "salgaderia", "lanchinho", "dogueria", "dogão"]) {
      const r = await search(q);
      expect(r.stores.some((s) => s.category.slug === "lanches" && s.fits), q).toBe(true);
      expect(r.fit, q).toBe(true);
    }
    expect((await first("lanchonete")).category).toBe("lanches");
  });

  it("a loja certa vem primeiro, com e sem acento", async () => {
    const cases: [string, string][] = [
      ["barbeiro", "barbearia-navalha"], ["padeiro", "padaria-pao-nosso"], ["panificadora", "padaria-pao-nosso"],
      ["churrascaria", "espetinho-do-tiao"], ["boteco", "espetinho-do-tiao"], ["petiscos", "espetinho-do-tiao"], ["choperia", "espetinho-do-tiao"],
      ["açaiteria", "acai-tropical"], ["acaiteria", "acai-tropical"], ["picolé", "acai-tropical"], ["confeiteiro", "doce-encanto-confeitaria"], ["boleira", "doce-encanto-confeitaria"],
      ["sacolão", "supermercado-bom-preco"], ["sacolao", "supermercado-bom-preco"], ["quitanda", "supermercado-bom-preco"], ["empório", "mercadinho-da-vila"],
      ["maquiadora", "studio-bela-hair"], ["oculista", "otica-visao-clara"], ["borracheiro", "auto-center-rino"], ["lava rápido", "lava-jato-brilho"], ["lava-rapido", "lava-jato-brilho"],
      ["sapataria", "passo-certo-calcados"], ["xerox", "grafica-rapida-rino"], ["cosméticos", "drogaria-saude-total"], ["marmiteria", "cantina-da-nonna"], ["quentinha", "cantina-da-nonna"],
      ["esfirra", "pizzaria-forno-a-lenha"], ["estofados", "moveis-lar-doce-lar"],
    ];
    for (const [q, slug] of cases) expect(await first(q), q).toMatchObject({ slug, fit: true });
  });

  it("com um erro de digitação também acha, e a palavra certa não ganha correção", async () => {
    for (const [q, slug] of [["lanchonet", "burguer-do-ze"], ["churascaria", "espetinho-do-tiao"], ["barbero", "barbearia-navalha"], ["padero", "padaria-pao-nosso"]]) expect((await first(q)).slug, q).toBe(slug);
    for (const q of ["petiscos", "cosméticos", "estofados"]) expect(await search(q), q).toMatchObject({ didYouMean: null, correctedFrom: null });
  });

  it("não traz loja de outro ramo", async () => {
    const slugs = async (q: string) => (await search(q)).stores.map((s) => s.slug);
    expect(await slugs("padeiro")).not.toContain("burguer-do-ze");
    expect(await slugs("churrascaria")).not.toContain("pizzaria-forno-a-lenha");
    expect(await slugs("lava rápido")).not.toContain("drogaria-saude-total");
    expect(await slugs("geladeira")).toEqual([]);
    // palavra parecida com o nome de um comércio não vira esse comércio
    for (const q of ["sacola", "gás", "lavadora"]) expect(await slugs(q), q).toEqual([]);
    // sem ninguém do ramo na cidade: segue sem loja, com o botão "Quero essa loja"
    for (const q of ["pedreiro", "vidraceiro", "serralheiro", "sushi", "brechó"]) expect(await search(q), q).toMatchObject({ stores: [], fit: false });
  });

  it("palavra curta inteira vale mais que o começo de outra: bar não é barbearia", async () => {
    for (const q of ["bar", "cerveja", "cerveja gelada"]) {
      const r = await search(q);
      expect(r.stores[0]?.category.slug, q).not.toBe("beleza");
      expect(r.categories.map((c) => c.slug), q).not.toContain("beleza");
    }
    expect((await search("bar")).stores[0]?.slug).toBe("espetinho-do-tiao");
    // digitando: "barb" ainda chega na barbearia
    expect((await search("barb")).stores[0]?.slug).toBe("barbearia-navalha");
    expect((await search("pet")).stores[0]?.slug).toBe("pet-amigo");
    expect((await search("pão")).stores[0]?.slug).toBe("padaria-pao-nosso");
  });
});

describe("anúncio de topo da busca", () => {
  let promo = "";
  beforeAll(async () => {
    // farmácia que também tem uma seção "Serviços" no cardápio
    const [ad, store] = await Promise.all([
      db.adProduct.findFirstOrThrow({ where: { type: "SEARCH_TOP" }, select: { id: true } }),
      db.store.findUniqueOrThrow({ where: { slug: "drogaria-saude-total" }, select: { id: true, products: { select: { section: true } } } }),
    ]);
    expect(store.products.some((p) => p.section === "Serviços")).toBe(true);
    const day = 86_400_000;
    promo = (await db.promotion.create({
      data: { storeId: store.id, adProductId: ad.id, title: "Anúncio de teste", days: 2, status: "ACTIVE", startsAt: new Date(Date.now() - day), endsAt: new Date(Date.now() + day), amount: 0 },
      select: { id: true },
    })).id;
    await freshIndex();
  });
  afterAll(async () => {
    await db.promotion.deleteMany({ where: { id: promo } });
    clearPublicCache();
  });

  it("não vai para o topo no que a loja não vende", async () => {
    for (const q of ["eletricista", "encanador", "serviço de eletricista", "médico"]) {
      const r = await search(q);
      expect(r.stores[0]?.slug, q).not.toBe("drogaria-saude-total");
      expect(r.stores.find((s) => s.slug === "drogaria-saude-total")?.sponsored ?? false, q).toBe(false);
    }
  });

  it("continua no topo no que ela vende, pelo ramo ou pelo item", async () => {
    for (const q of ["remédio", "farmácia", "fralda", "aferição de pressão"]) expect((await search(q)).stores[0], q).toMatchObject({ slug: "drogaria-saude-total", sponsored: true });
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
