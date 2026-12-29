/** Loja do tipo procurado x loja que veio de carona pela categoria ou por um item (botão "Quero essa loja no Vitraa"). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const index = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/queries/public", () => ({ storeQuality: () => 1, toStoreCard: (row: object) => row }));
vi.mock("@/lib/search-index", async (original) => ({ ...(await original<object>()), getSearchIndex: async () => index.value }));

const { search } = await import("@/lib/search");
const { parseIntents } = await import("@/lib/search-text");
const { fieldTokens, mkField } = await import("@/lib/search-index");

const SERVICES = "eletricista, encanador, chaveiro, costureira, gráfica";
const BEAUTY = "salão, cabelo, barbearia, manicure, unha";
type Fake = { name: string; tags?: string[]; category: string; keywords: string; /** categoria que mistura ramos (Serviços, Outros) */ mixed?: true; items?: string[]; hood?: string; desc?: string; tagline?: string };

function setIndex(stores: Fake[]) {
  const docs = stores.map((s, i) => {
    const tags = s.tags ?? [];
    const items = s.items ?? [];
    return {
      row: { id: String(i), slug: `s${i}`, name: s.name, category: { slug: s.category, name: s.category }, ratingAvg: 0, ratingCount: 0, couponCount: 0 },
      tags,
      tagTokens: tags.map((t) => fieldTokens(t)),
      nameNorm: s.name.toLowerCase(),
      tagsNorm: tags.join(" | "),
      hasPromo: false,
      kind: new Set(fieldTokens([s.name, ...tags, ...(s.mixed ? [] : s.keywords.split(", "))])),
      fields: [
        mkField("name", s.name),
        mkField("tags", tags),
        mkField("category", s.category),
        mkField("keywords", s.keywords.split(", ")),
        mkField("product", items),
        mkField("hood", s.hood ?? ""),
        mkField("desc", s.desc ?? ""),
        mkField("tagline", s.tagline ?? ""),
      ],
      products: [],
    };
  });
  const vocab = [...new Set(docs.flatMap((d) => d.fields.flatMap((f) => f.tokens)))];
  index.value = { stores: docs, categories: [], vocab, vocabSet: new Set(vocab), words: new Map(), display: new Map(), sponsored: new Map(), popular: [] };
}
const fits = async (q: string) => Object.fromEntries((await search(q)).stores.map((s) => [s.name, s.fits]));

beforeEach(() =>
  setIndex([
    { name: "Projetos Alfa", tags: ["arquiteto", "engenheiro"], category: "Serviços", keywords: SERVICES, mixed: true },
    { name: "Pastel da Vila", tags: ["pastel", "crepes"], category: "Outros", keywords: "diversos", mixed: true, items: ["Pizza", "Pastel de queijo"], hood: "Centro" },
    { name: "Barber Beta", tags: ["barbearia", "cabelo"], category: "Beleza e Estética", keywords: BEAUTY },
    { name: "Casa Gama", category: "Construção", keywords: "tinta", items: ["Kit Chuveiro"] },
  ]),
);

describe("a loja é do tipo procurado?", () => {
  it("palavra-chave de categoria que mistura ramos não basta: chaveiro mostra o engenheiro, mas não é ele", async () => {
    expect(await fits("chaveiro")).toMatchObject({ "Projetos Alfa": false });
    expect(await fits("eletricista")).toMatchObject({ "Projetos Alfa": false });
  });

  it("palavra escrita certo não vira erro de digitação de um item (chaveiro x chuveiro)", async () => {
    expect((await fits("chaveiro"))["Casa Gama"]).not.toBe(true);
  });

  it("vender pizza não faz da pastelaria uma pizzaria", async () => {
    expect(await fits("pizzaria")).toEqual({ "Pastel da Vila": false });
    for (const q of ["pizza", "piza", "pizza centro"]) expect((await fits(q))["Pastel da Vila"], q).toBe(false);
  });

  it("nome, tags, categoria, bairro e item à venda contam", async () => {
    expect(await fits("engenheiro")).toMatchObject({ "Projetos Alfa": true });
    expect(await fits("serviços")).toMatchObject({ "Projetos Alfa": true });
    expect(await fits("barbearia")).toMatchObject({ "Barber Beta": true });
    expect(await fits("pastel de queijo")).toMatchObject({ "Pastel da Vila": true });
    expect(await fits("centro")).toMatchObject({ "Pastel da Vila": true });
  });

  it("todas as palavras precisam casar: padaria no Centro não é qualquer loja do Centro", async () => {
    expect((await fits("padaria centro"))["Pastel da Vila"]).not.toBe(true);
  });

  it("loja cadastrada como pizzaria: achou", async () => {
    setIndex([{ name: "Pizzaria Delta", category: "Outros", keywords: "diversos", mixed: true }]);
    expect(await fits("pizza")).toEqual({ "Pizzaria Delta": true });
    expect(await fits("pizzaria")).toEqual({ "Pizzaria Delta": true });
  });

  it("loja do ramo sem a palavra no nome: a categoria já diz, então não pede", async () => {
    const one = async (q: string, store: Fake) => {
      setIndex([store]);
      return (await fits(q))[store.name];
    };
    const market = { name: "Compre Bem", category: "Mercados", keywords: "mercado, supermercado, açougue, carne" };
    const pharmacy = { name: "Farma Vida", category: "Farmácias", keywords: "farmacia, drogaria, remedio" };
    const snacks = { name: "Trailer do Beto", category: "Lanches", keywords: "lanche, hamburguer, burger", items: ["Hambúrguer artesanal"] };
    const garage = { name: "Oficina do João", category: "Automotivo", keywords: "mecanica, mecânico, oficina, posto, combustivel" };
    const build = { name: "Depósito São José", category: "Casa e Construção", keywords: "material de construcao, tinta, cimento" };
    for (const [q, store] of [
      ["supermercado", market], ["açougue", market], ["drogaria", pharmacy], ["remédio", pharmacy],
      ["hambúrguer", snacks], ["hamburgueria", snacks], ["mecânica", garage], ["posto de gasolina", garage],
      ["material de construção", build], ["almoço", { name: "Tempero da Vó", category: "Restaurantes", keywords: "comida, almoco, marmita" }],
      ["sorvete", { name: "Gelados", category: "Açaí e Doces", keywords: "acai, sorvete, doce", items: ["Sorvete de casquinha"] }],
      ["chaveiro", { name: "Oficina 1", tags: ["chaveiro"], category: "Serviços", keywords: SERVICES, mixed: true }],
    ] as [string, Fake][]) expect(await one(q, store), q).toBe(true);
  });

  it("ter “serviços” no nome não diz qual serviço", async () => {
    setIndex([{ name: "Silva Engenharia e Serviços", category: "Serviços", keywords: SERVICES, mixed: true }]);
    expect(await fits("eletricista")).toEqual({ "Silva Engenharia e Serviços": false });
    expect(await fits("serviços")).toEqual({ "Silva Engenharia e Serviços": true });
  });

  it("mesma família de palavra, dois ramos na busca e descrição: a loja certa não gera o botão", async () => {
    const service = (name: string, tags: string[] = []): Fake => ({ name, tags, category: "Serviços", keywords: "eletricista, encanador, chaveiro, costureira, gráfica, contabilidade, frete, mudança", mixed: true });
    const agro: Fake = { name: "Campo Forte", category: "Agro e Rural", keywords: "agropecuaria, veterinaria" };
    const pizzeria: Fake = { name: "Forno X", category: "Pizzarias", keywords: "pizza, esfiha", items: ["Hambúrguer", "Sorvete"] };
    const pet: Fake = { name: "Amigo Fiel", tags: ["veterinário"], category: "Pet Shop", keywords: "pet, cachorro, veterinario" };
    for (const [q, store] of [
      ["veterinária", pet], ["clínica veterinária", pet],
      ["costureira", service("Ateliê de Costura da Maria")], ["costureira", service("João Costureiro")],
      ["contabilidade", service("Escritório Contábil Silva")], ["contabilidade", service("Silva Contadores")],
      ["eletricista", service("Silva Instalações", ["reparos elétricos"])],
      ["gráfica", service("Copy Center", ["impressão", "xerox"])], ["frete", service("Carreto do Zé")],
      ["frete e mudança", service("Mudanças do João")], ["eletricista e encanador", service("João Eletricista")],
      ["pizza e hambúrguer", pizzeria], ["pizzaria e sorveteria", pizzeria],
      ["pizzaria", { name: "Cantina Bella", category: "Restaurantes", keywords: "comida", desc: "Restaurante e pizzaria com forno a lenha", items: ["Pizza Calabresa"] }],
      ["hamburgueria", { name: "Trailer do Beto", category: "Restaurantes", keywords: "comida", desc: "Hamburgueria artesanal" }],
    ] as [string, Fake][]) {
      setIndex([store, agro]);
      expect((await fits(q))[store.name], `${q} / ${store.name}`).toBe(true);
    }
  });

  it("“serviço de chaveiro”: a palavra serviço não aprova o engenheiro", async () => {
    expect((await fits("serviço de chaveiro"))["Projetos Alfa"]).toBe(false);
  });

  it("descrição que só cita pizza não faz da pastelaria uma pizzaria", async () => {
    setIndex([{ name: "Pastel da Vila", category: "Outros", keywords: "diversos", mixed: true, desc: "Pastel, pizza e crepe", items: ["Pizza"] }]);
    expect(await fits("pizzaria")).toEqual({ "Pastel da Vila": false });
  });

  it("bairro no nome da loja não conta como ramo: chaveiro no centro", async () => {
    setIndex([
      { name: "Projetos Alfa", category: "Serviços", keywords: SERVICES, mixed: true, hood: "Centro" },
      { name: "Mercado Centro", category: "Mercados", keywords: "mercado", hood: "Centro" },
    ]);
    expect(Object.values(await fits("chaveiro centro"))).not.toContain(true);
    expect(await fits("centro")).toEqual({ "Projetos Alfa": true, "Mercado Centro": true });
  });

  it("o mesmo serviço com outro nome, ou dito só na chamada e nos itens: achou", async () => {
    const all = "eletricista, encanador, chaveiro, costureira, gráfica, contabilidade, frete, mudança";
    const service = (name: string, more: Partial<Fake> = {}): Fake => ({ name, category: "Serviços", keywords: all, mixed: true, ...more });
    for (const [q, store] of [
      ["mudança", service("Fretes do João", { tags: ["frete", "carreto"] })], ["mudança", service("Carreto do Zé")],
      ["frete", service("Mudanças Silva")], ["frete", service("Transportadora Silva")], ["frete", service("Silva Transportes")],
      ["costureira", service("Ateliê da Cida")], ["costureira", service("Cida", { tagline: "Costura e reforma de roupas" })],
      ["costureira", service("Consertos de Roupas da Cida")], ["costureira", service("Dona Cida", { items: ["Barra de calça", "Costura sob medida"] })],
      ["contabilidade", service("Escritório Modelo", { tagline: "Serviços contábeis para sua empresa" })],
      ["gráfica", service("Copiadora Central", { tags: ["xerox", "cópia"] })], ["gráfica", service("Rino Comunicação Visual", { tags: ["banner", "adesivo"] })],
      ["gráfica", service("Impressos Rino")], ["eletricista", service("Silva Instalações Elétricas")],
      ["hamburgueria", { name: "Burguer House", category: "Restaurantes", keywords: "comida", items: ["Hambúrguer Clássico"] }],
    ] as [string, Fake][]) {
      setIndex([store]);
      expect((await fits(q))[store.name], `${q} / ${store.name}`).toBe(true);
    }
  });

  it("três caronas no bairro escondem o chaveiro de outro bairro da lista, mas ele existe", async () => {
    const service = (name: string, hood: string): Fake => ({ name, category: "Serviços", keywords: SERVICES, mixed: true, hood });
    const riders = ["Alfa Engenharia", "Escritório Modelo", "Beta Projetos"].map((n) => service(n, "Centro"));
    setIndex([...riders, service("Chaveiro do Tião", "Vila Nova")]);
    expect((await search("chaveiro centro")).fit).toBe(true);
    setIndex(riders);
    expect((await search("chaveiro centro")).fit).toBe(false);
  });

  it("nome de profissão acha o ramo dela; farmácia não é médico", async () => {
    const bakery: Fake = { name: "Pão Quente", category: "Padarias", keywords: "pao, padaria, salgado", items: ["Pão francês"] };
    const burger: Fake = { name: "Trailer do Beto", category: "Lanches", keywords: "lanche, hamburguer", items: ["Lanche no pão"] };
    const pharmacy: Fake = { name: "Drogaria Vida e Saúde", category: "Farmácias", keywords: "farmacia, medicamento" };
    const clinic: Fake = { name: "Clínica Modelo", category: "Saúde", keywords: "clinica, medico" };
    setIndex([bakery, burger, pharmacy, clinic]);
    expect(await fits("padeiro")).toEqual({ "Pão Quente": true });
    expect((await fits("lanchonete"))["Trailer do Beto"]).toBe(true);
    expect((await fits("médico"))["Clínica Modelo"]).toBe(true);
    expect((await fits("médico"))["Drogaria Vida e Saúde"]).not.toBe(true);
    // ninguém do ramo na cidade: o botão "Quero essa loja" continua aparecendo
    expect((await search("pedreiro")).fit).toBe(false);
    setIndex([burger, pharmacy]);
    expect((await search("padeiro")).fit).toBe(false);
  });

  it("bar não é barbearia: sem bar na cidade o pedido continua valendo, e o anúncio dela não vai para o topo", async () => {
    const barber: Fake = { name: "Barber Beta", tags: ["barbearia"], category: "Beleza e Estética", keywords: BEAUTY };
    const pub: Fake = { name: "Espetinho do Porto", tags: ["bar"], category: "Lanches", keywords: "lanche" };
    setIndex([barber]);
    expect((await search("bar")).fit).toBe(false);
    expect((await search("barb")).fit).toBe(true);
    setIndex([barber, pub]);
    (index.value as { sponsored: Map<string, string> }).sponsored.set("0", "anuncio");
    const r = await search("bar");
    expect(r.fit).toBe(true);
    expect(r.stores[0]).toMatchObject({ name: "Espetinho do Porto" });
    expect(r.stores.some((s) => s.sponsored)).toBe(false);
    expect((await search("barbearia")).stores[0]).toMatchObject({ name: "Barber Beta", sponsored: true });
  });

  it("frete grátis é entrega, não o ramo de fretes", () => {
    expect(parseIntents("frete grátis")).toMatchObject({ rest: "", intents: { delivery: true } });
    expect(parseIntents("pizza com frete grátis").rest).toBe("pizza");
    expect(parseIntents("frete").rest).toBe("frete");
  });
});
