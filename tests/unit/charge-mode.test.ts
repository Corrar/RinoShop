import { describe, expect, it } from "vitest";
import {
  CHARGE_MODES, CHARGE_INFO, PACK_PRESETS, buildFlavors, buildMeasure, buildPacks, chargeMode, chargeOptions, chargeTrade, flavorAsk, flavorPlural, flavorWord, packError, packUnits,
  readFlavors, readMeasure, readPacks, measureError, type MeasureForm, type PackForm,
} from "@/lib/charge-mode";
import { addLine, parseOptionGroups, resolveLines, type CartProduct, type OptionGroup } from "@/lib/cart";
import { priceText, shownPrice } from "@/lib/price-type";

const nbsp = (s: string) => s.replace(/\u00a0/g, " ");
const kg = { unit: "kg" as const, min: 1000, step: 500, weigh: true, serves: 10 };
const rest: OptionGroup[] = [{ id: "emb", name: "Embalagem", min: 0, max: 1, choices: [{ id: "cx", name: "Caixa", price: 500 }] }];
/** o que o banco devolve */
const stored = (options: OptionGroup[]) => parseOptionGroups(JSON.parse(JSON.stringify(options)));

const form = (trad: [number, number], esp: [number, number]): PackForm => ({
  id: "q",
  name: "Quantidade",
  packs: [{ id: "c50", name: "Meio cento", units: 50 }, { id: "c100", name: "Cento", units: 100 }],
  flavor: {
    id: "sab",
    name: "Sabor",
    tiers: [
      { name: "Tradicional", prices: { c50: trad[0], c100: trad[1] }, items: [{ id: "f1", name: "Brigadeiro" }, { id: "f2", name: "Beijinho" }] },
      { name: "Especial", prices: { c50: esp[0], c100: esp[1] }, items: [{ id: "f3", name: "Churros" }] },
    ],
  },
  rest,
});

/** quanto o cliente paga em cada combinação */
function table(price: number, options: OptionGroup[]) {
  const p: CartProduct = { id: "p", name: "P", price, promoPrice: null, available: true, options };
  const [pack, flavor] = options;
  return flavor.choices.map((f) => pack.choices.map((q) => resolveLines(addLine([], "p", 1, "", [q.id, f.id]), new Map([["p", p]]))[0].lineTotal));
}

describe("por quantidade", () => {
  it.each([
    ["a mais barata é do primeiro grupo", [7500, 13_000], [9000, 15_500], 7500],
    ["a mais barata é do segundo grupo", [9000, 15_500], [7500, 13_000], 7500],
    ["a mais barata é o cento do segundo grupo", [9000, 8000], [7500, 7000], 7000],
  ] as const)("vai e volta sem perder: %s", (_, trad, esp, base) => {
    const f = form([...trad], [...esp]);
    const built = buildPacks(f)!;
    expect(built.price).toBe(base);
    const options = stored(built.options);
    expect(options).toEqual(built.options);
    expect(table(built.price, options)).toEqual([[...trad], [...trad], [...esp]]);
    const back = readPacks({ price: built.price, options });
    expect(back).toEqual(f);
    expect(buildPacks(back!)).toEqual(built);
  });
  it("grava como no desenho: quantidades com zero e a diferença no sabor", () => {
    const { options } = buildPacks(form([7500, 13_000], [9000, 15_500]))!;
    expect(options[0]).toMatchObject({ role: "pack", min: 1, max: 1 });
    expect(options[0].choices.map((c) => c.price)).toEqual([0, 0]);
    expect(options[1].choices[2]).toEqual({ id: "f3", name: "Churros", price: 0, tier: "Especial", by: { c50: 1500, c100: 8000 } });
    expect(options[2]).toEqual(rest[0]);
  });
  it("sem sabor: a diferença fica em cada quantidade", () => {
    const f: PackForm = { id: "q", name: "Quantidade", packs: [{ id: "a", name: "Cento", price: 13_000, units: 100 }, { id: "b", name: "Unidade", price: 200 }], flavor: null, rest: [] };
    const built = buildPacks(f)!;
    expect(built.price).toBe(200);
    expect(built.options[0].choices.map((c) => c.price)).toEqual([12_800, 0]);
    expect(readPacks({ price: 200, options: stored(built.options) })).toEqual(f);
  });
  it("grupos com o mesmo nome e preço diferente não se misturam; sem nome também não", () => {
    const f = form([7500, 13_000], [9000, 15_500]);
    f.flavor!.tiers[0].name = f.flavor!.tiers[1].name = "";
    const built = buildPacks(f)!;
    expect(readPacks({ price: built.price, options: stored(built.options) })).toEqual(f);
  });
  it("sorteio: mil tabelas de preço vão e voltam", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647);
    for (let n = 0; n < 1000; n++) {
      const f = form([1 + (rnd() % 50_000), 1 + (rnd() % 50_000)], [1 + (rnd() % 50_000), 1 + (rnd() % 50_000)]);
      const built = buildPacks(f)!;
      expect(readPacks({ price: built.price, options: stored(built.options) })).toEqual(f);
      expect(Math.min(...built.options[1].choices.flatMap((c) => Object.values(c.by!)))).toBe(0);
    }
  });
  it("falta preço ou nome: diz o quê e não grava item de graça", () => {
    const f = form([7500, 13_000], [9000, 15_500]);
    expect(packError(f)).toBeNull();
    f.flavor!.tiers[1].prices.c100 = null;
    expect(packError(f)).toBe("Coloque o preço de Cento em Especial.");
    expect(buildPacks(f)).toBeNull();
    expect(packError({ ...f, flavor: null })).toBe("Coloque o preço de Meio cento.");
    expect(packError({ ...f, packs: [] })).toBe("Coloque pelo menos uma quantidade.");
    expect(readPacks({ price: 100, options: rest })).toBeNull();
  });
  it("unidades de cada quantidade: a gravada ou a do nome", () => {
    expect(packUnits({ name: "Kit festa", units: 30 })).toBe(30);
    expect(["Cento", "Meio cento", "Dúzia", "Meia dúzia", "50 unidades", "Unidade", "Kit festa"].map((name) => packUnits({ name }))).toEqual([100, 50, 12, 6, 50, 1, null]);
    expect(PACK_PRESETS.every((p) => packUnits(p) === p.units)).toBe(true);
  });
});

describe("por kg ou medida", () => {
  const f: MeasureForm = {
    measure: kg,
    price: null,
    flavor: { id: "sab", name: "Sabor", items: [{ id: "avela", name: "Creme de avelã", price: 9000 }, { id: "brig", name: "Brigadeiro", price: 6000 }, { id: "leit", name: "Leitinho com morango", price: 7500 }] },
    finishes: [{ id: "chan", name: "Chantilly", how: "included", price: 0 }, { id: "pasta", name: "Pasta americana", how: "per", price: 1500 }, { id: "topo", name: "Topo personalizado", how: "once", price: 2500 }],
    rest,
  };
  it("vai e volta sem perder, com a base no sabor mais barato", () => {
    const built = buildMeasure(f)!;
    expect(built.price).toBe(6000);
    expect(built.options.map((g) => [g.name, g.min, g.max])).toEqual([["Sabor", 1, 1], ["Acabamento", 1, 1], ["Quer adicionar?", 0, 1], ["Embalagem", 0, 1]]);
    expect(built.options[0].choices.map((c) => [c.price, c.per])).toEqual([[3000, true], [0, true], [1500, true]]);
    const options = stored(built.options);
    expect(options).toEqual(built.options);
    expect(readMeasure({ ...built, options })).toEqual(f);
  });
  it("um preço só", () => {
    const one: MeasureForm = { measure: { unit: "m", min: 1000, step: 500, weigh: false }, price: 3500, flavor: null, finishes: [], rest: [] };
    expect(buildMeasure(one)).toEqual({ price: 3500, measure: one.measure, options: [] });
    expect(readMeasure(buildMeasure(one)!)).toEqual(one);
    expect(measureError({ ...one, price: null })).toBe("Coloque o preço.");
    expect(buildMeasure({ ...one, price: 0 })).toBeNull();
    expect(readMeasure({ price: 100, measure: null, options: [] })).toBeNull();
  });
  it("só acabamento por kg, sem nada incluso, é opcional; grupo que a loja mudou fica em `rest`", () => {
    const g: MeasureForm = { ...f, finishes: [{ id: "g", name: "Glitter", how: "per", price: 500 }], rest: [] };
    const built = buildMeasure(g)!;
    expect(built.options[1]).toMatchObject({ min: 0, max: 1 });
    expect(readMeasure(built)).toEqual(g);
    const changed = { ...built, options: [built.options[0], { ...built.options[1], name: "Brilho" }] };
    const back = readMeasure(changed)!;
    expect(back.finishes).toEqual([]);
    expect(back.rest.map((x) => x.name)).toEqual(["Brilho"]);
    expect(buildMeasure(back)!.options).toEqual(changed.options);
  });
});

describe("preço fixo por sabor ou tamanho", () => {
  it("vai e volta, com minutos do serviço", () => {
    const f = { price: null, flavor: { id: "t", name: "Porte", items: [{ id: "g", name: "Grande", price: 9000, minutes: 30 }, { id: "p", name: "Pequeno", price: 5000, tier: "X" }] }, rest };
    const built = buildFlavors(f)!;
    expect(built.price).toBe(5000);
    expect(readFlavors({ price: built.price, options: stored(built.options) })).toEqual(f);
    expect(readFlavors({ price: 1200, options: rest })).toEqual({ price: 1200, flavor: null, rest });
  });
});

describe("qual é o jeito de cobrar", () => {
  const p = (over: object = {}) => ({ priceType: "FIXED", measure: null, options: [], ...over });
  it("deduz do que está gravado; item antigo é preço fixo, a partir de ou orçamento", () => {
    expect(chargeMode(p())).toBe("fixed");
    expect(chargeMode(p({ options: rest }))).toBe("fixed");
    expect(chargeMode(p({ priceType: "FROM" }))).toBe("from");
    expect(chargeMode(p({ priceType: "QUOTE", measure: kg }))).toBe("quote");
    expect(chargeMode(p({ measure: kg }))).toBe("measure");
    expect(chargeMode(p({ options: buildPacks(form([1, 2], [3, 4]))!.options }))).toBe("qty");
  });
  it("cada ramo vê os cinco jeitos, na ordem e com os exemplos dele", () => {
    for (const trade of ["sweets", "food", "fashion", "beauty", "pet", "auto", "install", "health", "project", "photo", "retail", "other"] as const) {
      const list = chargeOptions(trade);
      expect([...list.map((o) => o.mode)].sort()).toEqual([...CHARGE_MODES].sort());
      expect(list.every((o) => o.examples && o.sample)).toBe(true);
    }
    const sweets = chargeOptions("sweets");
    expect(sweets.map((o) => o.mode)).toEqual(["qty", "measure", "fixed", "from", "quote"]);
    expect(nbsp(sweets[0].sample)).toBe("Meio cento R$ 75,00 · Cento R$ 130,00");
    expect(sweets[0].examples).toBe("Brigadeiro, salgado, lembrancinha");
    expect(chargeOptions("beauty")[0].mode).toBe("fixed");
    expect(chargeOptions("project")[0].mode).toBe("quote");
    expect(CHARGE_INFO.measure.name).toBe("Por kg ou medida");
  });
  it("ramo pela loja e a palavra do que muda o preço", () => {
    expect(chargeTrade({ categorySlug: "acai-e-doces" })).toBe("sweets");
    expect(chargeTrade({ categorySlug: "moda" })).toBe("fashion");
    expect(chargeTrade({ categorySlug: "beleza" })).toBe("beauty");
    expect(chargeTrade({ categorySlug: "servicos", serviceKind: "project" })).toBe("project");
    expect(chargeTrade({ categorySlug: "pet" })).toBe("retail");
    expect(chargeTrade({ categorySlug: "pet", offersServices: true })).toBe("pet");
    expect([flavorWord("sweets"), flavorWord("fashion"), flavorWord("pet"), flavorWord("sweets", "m")]).toEqual(["sabor", "tamanho", "porte", "tecido"]);
    expect(["sabor", "tamanho", "material", "tipo"].map(flavorPlural)).toEqual(["sabores", "tamanhos", "materiais", "tipos"]);
    expect(flavorAsk("Sabor")).toBe("Qual sabor?");
  });
});

describe("preço no cardápio", () => {
  const read = (p: { price: number; promoPrice?: number | null; measure?: unknown; options: OptionGroup[]; priceType?: string }) => nbsp(priceText(shownPrice(p)));
  it("quantidade, medida e sabores", () => {
    expect(read(buildPacks(form([7500, 13_000], [9000, 15_500]))!)).toBe("a partir de R$ 75,00 o meio cento");
    expect(read(buildPacks(form([9000, 8000], [7500, 7000]))!)).toBe("a partir de R$ 70,00 o cento");
    const cake = buildMeasure({ measure: kg, price: null, flavor: { id: "s", name: "Sabor", items: [{ id: "a", name: "A", price: 6000 }, { id: "b", name: "B", price: 9000 }] }, finishes: [], rest: [] })!;
    expect(read(cake)).toBe("R$ 60,00 a R$ 90,00 o kg");
    expect(shownPrice(cake)).toEqual({ price: 6000, promoPrice: null, priceType: "FIXED", unit: "kg", max: 9000 });
    expect(read({ ...cake, promoPrice: 5000 })).toBe("R$ 50,00 a R$ 80,00 o kg");
    expect(read({ price: 6000, measure: kg, options: [] })).toBe("R$ 60,00 o kg");
    const fixed = buildFlavors({ price: null, flavor: { id: "s", name: "Tamanho", items: [{ id: "a", name: "P", price: 2000 }, { id: "b", name: "G", price: 3000 }] }, rest: [] })!;
    expect(read(fixed)).toBe("a partir de R$ 20,00");
  });
  it("uma quantidade só, sem diferença de sabor, é preço fechado", () => {
    const one = (name: string, flavor: PackForm["flavor"] = null) => read(buildPacks({ id: "q", name: "Quantidade", packs: [{ id: "a", name, price: 7500 }], flavor, rest: [] })!);
    expect(one("Cento")).toBe("R$ 75,00 o cento");
    expect(one("Unidade")).toBe("R$ 75,00 a unidade");
    expect(one("Meia dúzia")).toBe("R$ 75,00 a meia dúzia");
    expect(one("50 unidades")).toBe("R$ 75,00 por 50 unidades");
    expect(one("Caixa com 12")).toBe("R$ 75,00 a caixa com 12");
  });
});
