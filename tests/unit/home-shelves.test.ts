import { describe, expect, it } from "vitest";
import { HOME_SHELVES, buildHomeShelves, homeTitle, isDrink, photoLabel, rankPhotos, sameThing, shelfOf, splitUnit, spread, typeOf, vitrineOf, type PhotoItem } from "@/lib/home-shelves";

let n = 0;
const item = (name: string, over: Partial<Omit<PhotoItem, "store">> & { loja?: string; aberta?: boolean; pausada?: boolean; cat?: string } = {}): PhotoItem => {
  const id = `p${n++}`;
  const { loja = "s1", aberta = false, pausada = false, cat = "outros", ...rest } = over;
  return { id, name, section: "Destaques", imageUrl: `/f/${id}.webp`, orders: 0, price: 1000, featured: false, ...rest, store: { id: loja, open: aberta, paused: pausada, category: { slug: cat } } };
};
const names = (l: PhotoItem[]) => l.map((p) => p.name);

describe("tipo e nome", () => {
  it("usa o nome e, sem pista nele, a seção do cardápio", () => {
    expect(typeOf({ name: "Porção de mini pastel", section: "Porções" })?.slug).toBe("pasteis");
    expect(typeOf({ name: "Carne", section: "Pastéis R$ 17,00" })?.slug).toBe("pasteis");
    expect(typeOf({ name: "Crepe de pizza", section: "Crepes no palito" })?.slug).toBe("crepes");
    expect(typeOf({ name: "Refrigerante lata", section: "Bebidas" })).toBeNull();
  });
  it("nome que é só o sabor segue a seção", () => {
    expect(typeOf({ name: "Pizza", section: "Pastéis R$ 17,00" })?.slug).toBe("pasteis");
    expect(photoLabel({ name: "Pizza", section: "Pastéis R$ 17,00" })).toBe("Pastel · Pizza");
    expect(typeOf({ name: "Brigadeiro", section: "Pizzas doces" })?.slug).toBe("pizzas");
    expect(typeOf({ name: "Esfiha de carne", section: "Pizzas e esfihas" })?.slug).toBe("esfihas");
    expect(typeOf({ name: "Batata frita", section: "Lanches" })?.slug).toBe("batatas");
    expect(typeOf({ name: "Refrigerante", section: "Pizzas e bebidas" })).toBeNull();
    expect(typeOf({ name: "Suco de uva", section: "Pastéis" })?.slug).toBe("sucos");
  });
  it("completa só o nome que não diz o que é", () => {
    expect(photoLabel({ name: "Carne", section: "Pastéis R$ 17,00" })).toBe("Pastel · Carne");
    expect(photoLabel({ name: "Pastel de carne", section: "Destaques" })).toBe("Pastel de carne");
    expect(photoLabel({ name: "Necessaire", section: "Destaques" })).toBe("Necessaire");
  });
  it("separa a quantidade do nome", () => {
    expect(splitUnit("Beijinho - meio cento")).toEqual({ title: "Beijinho", unit: "meio cento" });
    expect(splitUnit("Mini pão de mel - unidade")).toEqual({ title: "Mini pão de mel", unit: "cada" });
    expect(splitUnit("Prestígio (médio)")).toEqual({ title: "Prestígio", unit: "médio" });
    expect(splitUnit("Batata frita")).toEqual({ title: "Batata frita", unit: null });
    expect(splitUnit("Bolo de cento e dez")).toEqual({ title: "Bolo de cento e dez", unit: null });
  });
  it("tamanhos do mesmo produto têm a mesma chave; lojas diferentes, não", () => {
    expect(sameThing(item("Batata frita grande"))).toBe(sameThing(item("Batata frita - média")));
    expect(sameThing(item("Beijinho - cento"))).toBe(sameThing(item("Beijinho - meio cento")));
    expect(sameThing(item("Beijinho"))).not.toBe(sameThing(item("Beijinho", { loja: "s2" })));
  });
});

describe("o ramo da loja decide o que a palavra quer dizer", () => {
  it.each([
    ["Vestido crepe", { cat: "moda" }, "vestir"],
    ["Blusa de crepe", { cat: "moda" }, "vestir"],
    ["Blusa tom pastel", { cat: "outros" }, "vestir"],
    ["Fita crepe 18mm", { cat: "casa-e-construcao" }, "casa"],
    ["Giz pastel oleoso", { cat: "outros" }, null],
    ["Paleta suína", { cat: "mercados" }, "casa"],
    ["Paleta suína", { cat: "outros" }, null],
    ["Paleta mexicana de morango", { cat: "acai-e-doces" }, "doce"],
    ["Corretivo líquido", { cat: "outros" }, null],
    ["Corretivo líquido", { cat: "beleza" }, "cuidar"],
    ["Paleta de sombras", { cat: "beleza" }, "cuidar"],
    ["Topo de bolo personalizado", { cat: "outros" }, null],
    ["Shampoo para cães", { cat: "pet" }, "pet"],
    ["Shampoo para cães", { cat: "outros" }, "pet"],
    ["Bife T-bone", { cat: "restaurantes" }, "fome"],
    ["Bife T-bone", { cat: "outros" }, null],
    ["Boné aba reta", { cat: "moda" }, "vestir"],
  ])("%s %j", (name, over, key) => {
    expect(shelfOf(item(name, over))).toBe(key);
  });
});

describe("bebida avulsa", () => {
  it.each([
    ["Copo 300ml", { section: "Açaí", cat: "acai-e-doces" }, "doce"],
    ["500 ml", { section: "Açaí", cat: "outros" }, "doce"],
    ["Creme de pentear 300ml", { cat: "beleza" }, "cuidar"],
    ["Água micelar", { cat: "beleza" }, "cuidar"],
    ["X-Bacon + refri lata", { section: "Lanches", cat: "lanches" }, "fome"],
    ["Combo família + refri 2 litros", { cat: "lanches" }, "fome"],
    ["Marmita com suco", { cat: "restaurantes" }, "fome"],
    ["Água com gás", { cat: "lanches" }, null],
    ["Coca-Cola 2L", { cat: "pizzarias", section: "Pizzas e bebidas" }, null],
    ["Kuat 2 litros", { cat: "pizzarias", section: "Pizzas e bebidas" }, null],
    ["Skol lata", { cat: "outros", section: "Bebidas" }, null],
  ])("%s", (name, over, key) => {
    expect(shelfOf(item(name, over))).toBe(key);
  });
  it("reconhece café, chá, limonada, soda, long neck, caipirinha e detox, pelo nome ou pela seção", () => {
    for (const name of ["Café", "Café com leite", "Cappuccino", "Chá gelado", "Limonada suíça", "Soda italiana", "Long neck", "Budweiser long neck", "Caipirinha", "Caipiroska de limão", "Detox verde", "Vitamina de banana"])
      expect(isDrink({ name, section: "Cardápio" }), name).toBe(true);
    for (const [name, section] of [["Laranja com acerola 500 ml", "Sucos naturais"], ["Verde", "Sucos detox fitness"], ["Milk-shake", "Bebidas"], ["Mojito", "Drinks e caipirinhas"]])
      expect(isDrink({ name, section }), name).toBe(true);
    for (const [name, section] of [["Bolo de café", "Doces"], ["Café da manhã completo", "Cestas"], ["Trufa de caipirinha", "Doces"], ["Chã de dentro", "Carnes"], ["Chá de bebê", "Kits"], ["Salada detox", "Saladas"], ["Queijo brie", "Vinhos e queijos"], ["X-Tudo + limonada", "Bebidas"]])
      expect(isDrink({ name, section }), name).toBe(false);
    // na vitrine, o sabor na seção de sucos continua suco
    expect(typeOf({ name: "Laranja", section: "Sucos" })?.slug).toBe("sucos");
  });
  it("café e chá de prateleira continuam no mercado; Chá da tarde não é bebida", () => {
    for (const name of ["Café Pilão 500 g", "Café torrado e moído", "Chá mate 250g"]) expect(shelfOf(item(name, { cat: "mercados", section: "Mercearia" })), name).toBe("casa");
    expect(isDrink({ name: "Chá da tarde", section: "Eventos" })).toBe(false);
  });
  it("batata doce não é doce", () => {
    const fit = item("Marmita fit frango com batata doce", { cat: "restaurantes" });
    expect(typeOf(fit)?.slug).toBe("marmitas");
    expect(shelfOf(fit)).toBe("fome");
    expect(shelfOf(item("Batata doce frita", { cat: "lanches" }))).toBe("fome");
  });
});

describe("prateleira", () => {
  it.each([
    ["Pastel de carne com queijo", {}, "fome"],
    ["Crepe de chocolate", {}, "doce"],
    ["Prestígio (médio)", { section: "Pastéis doce" }, "doce"],
    ["Brigadeiro - cento", { cat: "acai-e-doces" }, "doce"],
    ["Sérum", { cat: "beleza" }, "cuidar"],
    ["Necessaire", { cat: "beleza" }, "vestir"],
    ["Óculos de sol", { cat: "beleza" }, "vestir"],
    ["Refrigerante 2 litros", { section: "Bebidas", cat: "lanches" }, null],
    ["Suco de laranja", { cat: "lanches" }, null],
    ["Adicional", { section: "Porções", cat: "lanches" }, null],
    ["Caneta", {}, null],
  ])("%s", (name, over, key) => {
    expect(shelfOf(item(name, over))).toBe(key);
  });
});

describe("ordem", () => {
  it("intercala mantendo a ordem de cada grupo", () => {
    expect(spread(["a1", "a2", "a3", "b1", "c1", "c2"], (s) => s[0])).toEqual(["a1", "b1", "c1", "a2", "c2", "a3"]);
    expect(spread([], String)).toEqual([]);
  });
  it("loja com os pedidos pausados não passa na frente de quem está recebendo", () => {
    const list = [item("Pastel A", { orders: 9, aberta: true, pausada: true }), item("Pizza B", { loja: "s2", aberta: true })];
    expect(names(rankPhotos(list))).toEqual(["Pizza B", "Pastel A"]);
    expect(names(buildHomeShelves(list).hero)[0]).not.toBe("Pastel A");
  });

  it("loja aberta vem antes, mesmo com menos pedidos; o mais pedido abre a loja", () => {
    const list = [item("Pastel A", { orders: 9 }), item("Pizza B", { loja: "s2", aberta: true }), item("Pizza C", { loja: "s2", aberta: true, orders: 3 })];
    expect(names(rankPhotos(list))).toEqual(["Pizza C", "Pizza B", "Pastel A"]);
  });
  it("uma loja com cardápio grande não toma todas as vagas, e os tipos se revezam", () => {
    const big = [item("Pastel 1"), item("Pastel 2"), item("Pastel 3"), item("Crepe 1")];
    expect(names(rankPhotos([...big, item("Pizza X", { loja: "s2" })]))).toEqual(["Pastel 1", "Pizza X", "Crepe 1", "Pastel 2", "Pastel 3"]);
  });
  it("entre tamanhos sem diferença de pedidos, fica o mais em conta, no lugar do primeiro", () => {
    const list = [item("Beijinho - cento", { price: 13000 }), item("Beijinho - meio cento", { price: 7500 }), item("Beijinho - teste", { price: 0 })];
    expect(names(rankPhotos(list))[0]).toBe("Beijinho - meio cento");
  });
  it("o quilo não ganha do item inteiro por parecer mais em conta", () => {
    const whole = item("Bolo de cenoura", { price: 8000 });
    const kg = (price: number) => item("Bolo de cenoura", { price, unit: "kg", imageUrl: whole.imageUrl });
    expect(rankPhotos([whole, kg(6000)])).toEqual([whole]);
    const [a, b] = [kg(6000), kg(5000)];
    expect(rankPhotos([a, b])).toEqual([b]);
  });
  it("mesmo sabor em pizza e em esfiha são dois; peças com o mesmo nome e outra foto também", () => {
    const flavors = ["Calabresa", "Mussarela"];
    const menu = [...flavors.map((f) => item(f, { section: "Pizzas", price: 5000 })), ...flavors.map((f) => item(f, { section: "Esfihas", price: 700 }))];
    expect(rankPhotos(menu)).toHaveLength(4);
    expect(rankPhotos([1, 2, 3, 4].map(() => item("Vestido longo", { cat: "moda", section: "Vestidos" })))).toHaveLength(4);
    expect(rankPhotos([1, 2].map(() => item("Vestido longo", { cat: "moda", imageUrl: "/f/igual.webp" })))).toHaveLength(1);
    // o mesmo sabor em seções de tamanhos diferentes é um só
    expect(rankPhotos([item("Carne", { section: "Pastéis R$ 17,00" }), item("Carne", { section: "Pastéis pequenos" })])).toHaveLength(1);
  });
  it("fora do horário de venda vem depois do que dá para pedir agora", () => {
    const list = [item("Marmita", { aberta: true, orders: 9, off: "todos os dias, das 11:00 às 14:00" }), item("Pastel", { aberta: true }), item("Crepe", { loja: "s2" })];
    expect(names(rankPhotos(list))).toEqual(["Pastel", "Marmita", "Crepe"]);
  });
  it("mostra um tamanho só de cada produto", () => {
    expect(names(rankPhotos([item("Beijinho - cento"), item("Beijinho - meio cento", { orders: 2 })]))).toEqual(["Beijinho - meio cento"]);
  });
});

describe("Início", () => {
  const foods = (loja: string, k: number, o = {}) => Array.from({ length: k }, (_, i) => item(`Pastel de sabor ${i}`, { loja, ...o }));
  const sweets = (loja: string, k: number) => Array.from({ length: k }, (_, i) => item(`Brigadeiro ${i}`, { loja, cat: "acai-e-doces" }));

  it("sem foto nenhuma não inventa seção", () => {
    const h = buildHomeShelves([item("Pastel", { imageUrl: null })]);
    expect(h.hero).toEqual([]);
    expect(h.types).toEqual([]);
    expect(h.shelves).toEqual([]);
    expect(h.byStore.size).toBe(0);
  });
  it("esconde prateleira com menos de 3 produtos", () => {
    const h = buildHomeShelves([...foods("s1", 5), ...sweets("s2", 2)]);
    expect(h.shelves.map((s) => s.key)).toEqual(["fome"]);
  });
  it("topo com uma foto por loja, que não repete na prateleira logo abaixo", () => {
    const h = buildHomeShelves([...foods("s1", 6), ...sweets("s2", 6)]);
    expect(h.hero.map((p) => p.store.id).sort()).toEqual(["s1", "s2"]);
    const top = new Set(h.hero.map((p) => p.imageUrl));
    expect(h.shelves.flatMap((s) => s.items).some((p) => top.has(p.imageUrl))).toBe(false);
  });
  it("o topo passa por até 8 lojas, uma foto de cada", () => {
    const h = buildHomeShelves(Array.from({ length: 11 }, (_, i) => foods(`t${i}`, 2)).flat());
    expect(h.hero).toHaveLength(8);
    expect(new Set(h.hero.map((p) => p.store.id)).size).toBe(8);
  });
  it("loja aberta sobe no topo e nas prateleiras, mesmo que não seja de comida", () => {
    const care = ["Sérum", "Hidratante", "Batom", "Gloss"].map((x) => item(x, { loja: "s3", cat: "beleza", aberta: true }));
    const h = buildHomeShelves([...foods("s1", 5), ...care]);
    expect(h.hero[0].store.id).toBe("s3");
    expect(h.shelves[0].key).toBe("cuidar");
  });
  it("capa da loja: até 3 fotos diferentes, começando pelas que ainda não apareceram", () => {
    const h = buildHomeShelves(foods("s1", 14));
    const shown = new Set([...h.hero, ...h.shelves.flatMap((s) => s.items)].map((p) => p.imageUrl));
    const cover = h.byStore.get("s1")!;
    expect(cover).toHaveLength(3);
    expect(cover.some((p) => shown.has(p.imageUrl))).toBe(false);
    const same = [1, 2, 3].map((i) => item(`Pastel ${i}`, { loja: "s9", imageUrl: "/f/igual.webp" }));
    expect(buildHomeShelves(same).byStore.get("s9")).toHaveLength(1);
  });
  it("o título abre a página inteira só quando sobra produto", () => {
    const more = (k: number) => buildHomeShelves([...foods("s1", 4), ...sweets("s2", k)]).shelves.find((s) => s.key === "doce")!;
    expect(more(12).items).toHaveLength(8);
    expect(more(12).more).toBe(true);
    expect(buildHomeShelves([...foods("s1", 4), ...sweets("s1", 5)]).shelves.find((s) => s.key === "doce")).toMatchObject({ more: false });
  });
  it("no máximo 3 fileiras, com quem está aberto na frente", () => {
    const care = ["Sérum", "Hidratante", "Batom", "Gloss"].map((x) => item(x, { loja: "s3", cat: "beleza" }));
    const wear = [1, 2, 3, 4].map((i) => item(`Vestido ${i}`, { loja: "s4", cat: "moda", aberta: true }));
    const h = buildHomeShelves([...foods("s1", 5), ...sweets("s2", 5), ...care, ...wear]);
    expect(h.shelves).toHaveLength(HOME_SHELVES);
    expect(h.shelves.map((s) => s.key)).toEqual(["vestir", "fome", "doce"]);
  });
  it("fileira que abre com foto limpa vem antes da que só tem arte aberta; loja fechada fica por último", () => {
    const art = foods("s1", 4, { aberta: true, flyer: true });
    const care = ["Sérum", "Hidratante", "Batom", "Gloss"].map((x) => item(x, { loja: "s3", cat: "beleza", aberta: true }));
    expect(buildHomeShelves([...art, ...sweets("s2", 4), ...care]).shelves.map((s) => s.key)).toEqual(["cuidar", "fome", "doce"]);
  });
  it("foto limpa vem antes da arte com texto, sem passar loja fechada na frente da aberta", () => {
    const art = foods("s1", 4, { aberta: true, flyer: true });
    const clean = foods("s2", 3, { aberta: true });
    const shut = foods("s3", 3);
    const items = buildHomeShelves([...art, ...shut, ...clean]).shelves[0].items;
    expect(items.map((p) => p.store.id)).toEqual(["s2", "s2", "s1", "s1", "s1", "s3", "s3"]);
  });
  it("no topo, a loja aparece com a foto limpa dela; quem só tem arte com texto continua entrando", () => {
    const own = [item("Bolo A", { flyer: true, aberta: true, orders: 9 }), item("Bolo B", { aberta: true })];
    const only = [item("Pastel", { loja: "s2", flyer: true, aberta: true, orders: 20 })];
    expect(names(buildHomeShelves([...own, ...only]).hero)).toEqual(["Bolo B", "Pastel"]);
    // aberta com arte continua antes da fechada com foto limpa
    expect(names(buildHomeShelves([item("Crepe", { loja: "s3" }), ...only]).hero)).toEqual(["Pastel", "Crepe"]);
    // produto fora do horário não ganha do que dá para pedir agora só por ter foto limpa
    expect(names(buildHomeShelves([item("Pastel 1", { flyer: true, aberta: true }), item("Marmita", { aberta: true, off: "no almoço" })]).hero)).toEqual(["Pastel 1"]);
  });
  it("capa começa pelo que a loja mais tem, um de cada tipo, e suco por último", () => {
    const menu = [...[1, 2, 3, 4].map((i) => item(`Suco ${i}`)), ...[1, 2, 3, 4, 5, 6].map((i) => item(`Pastel ${i}`)), item("Crepe 1"), item("Crepe 2"), item("Batata frita")];
    expect(buildHomeShelves(menu).byStore.get("s1")!.map((p) => typeOf(p)?.slug)).toEqual(["pasteis", "crepes", "batatas"]);
  });
  it("loja de beleza abre a capa com cosmético, mesmo com mais óculos", () => {
    const shop = [...[1, 2, 3].map((i) => item(`Óculos de sol ${i}`, { cat: "beleza" })), item("Body splash", { cat: "beleza" }), item("Sérum facial", { cat: "beleza" })];
    expect(buildHomeShelves(shop).byStore.get("s1")!.map((p) => typeOf(p)?.slug)).toEqual(["perfumaria", "pele", "oculos"]);
  });
  it("garrafa de água só vira capa se faltar foto", () => {
    const water = [1, 2, 3].map((i) => item(`Água ${i}`, { loja: "s1", orders: 9 }));
    const cover = buildHomeShelves([...water, ...foods("s1", 14)]).byStore.get("s1")!;
    expect(cover.some((p) => p.name.startsWith("Água"))).toBe(false);
    const odd = [1, 2, 3].map((i) => item(`Marca nova ${i}`, { section: "Bebidas", cat: "lanches", orders: 9 }));
    expect(buildHomeShelves([...odd, ...foods("s1", 14)]).byStore.get("s1")!.some((p) => p.name.startsWith("Marca"))).toBe(false);
    expect(buildHomeShelves(water).byStore.get("s1")).toHaveLength(3);
  });
  it("escolha pela foto só aparece com 3 tipos ou mais", () => {
    expect(buildHomeShelves([item("Pastel 1"), item("Crepe 1")]).types).toEqual([]);
    const h = buildHomeShelves([item("Pastel 1"), item("Crepe 1"), item("Suco de uva")]);
    expect(buildHomeShelves([item("Sérum", { loja: "s4", cat: "beleza", aberta: true }), item("Pastel 1"), item("Suco de uva")]).types.map((t) => t.label)).toEqual(["Pastéis", "Sucos", "Pele"]);
    expect(h.types.map((t) => t.label).sort()).toEqual(["Crepes", "Pastéis", "Sucos"]);
  });
});

describe("título da fileira", () => {
  it("doce muda com a hora; os outros não", () => {
    expect([6, 11.9, 12, 17.9, 18, 23, 2].map((h) => homeTitle("doce", h * 60))).toEqual([
      "Para adoçar o dia", "Para adoçar o dia", "Doce da tarde", "Doce da tarde", "Para adoçar a noite", "Para adoçar a noite", "Para adoçar a noite",
    ]);
    expect([9, 20].map((h) => homeTitle("cuidar", h * 60))).toEqual(["Hora de se cuidar", "Hora de se cuidar"]);
    expect(homeTitle("fome", 0)).toBe("Bateu a fome");
  });
});

describe("página da vitrine", () => {
  const all = [item("Carne", { section: "Pastéis R$ 17,00" }), item("Pastel de queijo"), item("Crepe de queijo"), item("Prestígio", { section: "Pastéis doce" })];
  it("por prateleira e por tipo", () => {
    expect(names(vitrineOf(all, "fome")!.items).sort()).toEqual(["Carne", "Crepe de queijo", "Pastel de queijo"]);
    expect(names(vitrineOf(all, "pasteis")!.items)).toEqual(["Pastel de queijo", "Carne", "Prestígio"]);
  });
  it("endereço desconhecido não existe", () => {
    expect(vitrineOf(all, "constructor")).toBeNull();
    expect(vitrineOf(all, "")).toBeNull();
  });
});
