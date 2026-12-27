import { describe, expect, it } from "vitest";
import {
  addLine, buildOrderMessage, choicePrice, computeTotals, lineStillSold, parseOptionGroups, removeSent, resolveLines, resolveOptions, setLineAmount, setLineNote, setLineQty,
  type CartProduct, type StoredLine,
} from "@/lib/cart";
import { replaceLine } from "@/components/site/cart/edit-line";
import { convertAmount, type Measure } from "@/lib/measure";

const nbsp = (s: string) => s.replace(/\u00a0/g, " ");
const kg: Measure = { unit: "kg", min: 1000, step: 500, weigh: true };
const cakeOptions = parseOptionGroups([
  { id: "acab", name: "Acabamento", min: 1, max: 1, choices: [{ id: "chan", name: "Chantilly", price: 0 }, { id: "pasta", name: "Pasta americana", price: 1500, per: true }] },
  { id: "extra", name: "Quer adicionar?", min: 0, max: 1, choices: [{ id: "topo", name: "Topo personalizado", price: 2500 }] },
  {
    id: "sab", name: "Sabor", role: "flavor", min: 0, max: 3,
    choices: [{ id: "brig", name: "Brigadeiro", price: 0, per: true }, { id: "leit", name: "Leitinho com morango", price: 1500, per: true }, { id: "avela", name: "Creme de avelã", price: 3000, per: true }],
  },
]);
const cake: CartProduct = { id: "bolo", name: "Bolo de festa", price: 6000, promoPrice: null, available: true, measure: kg, options: cakeOptions };
const PACK = { id: "q", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "c50", name: "Meio cento", price: 0, units: 50 }, { id: "c100", name: "Cento", price: 0, units: 100 }] };
const sweetsOptions = parseOptionGroups([
  PACK,
  {
    id: "sab", name: "Sabor", role: "flavor", min: 1, max: 1,
    choices: [
      { id: "beij", name: "Beijinho", price: 0, tier: "Tradicional", by: { c50: 0, c100: 5500 } },
      { id: "chur", name: "Churros", price: 0, tier: "Especial", by: { c50: 1500, c100: 8000 } },
    ],
  },
]);
const sweets: CartProduct = { id: "doce", name: "Docinhos", price: 7500, promoPrice: null, available: true, options: sweetsOptions };
const catalog = new Map([cake, sweets].map((p) => [p.id, p]));
const one = (l: StoredLine[], p = catalog) => resolveLines(l, p)[0];

describe("grupos com papel", () => {
  it("quantidade e sabor vêm primeiro e são escolha de 1; o resto fica como está", () => {
    expect(cakeOptions.map((g) => [g.id, g.role, g.min, g.max])).toEqual([["sab", "flavor", 1, 1], ["acab", undefined, 1, 1], ["extra", undefined, 0, 1]]);
    expect(sweetsOptions[0].choices[0]).toEqual({ id: "c50", name: "Meio cento", price: 0, units: 50 });
    expect(sweetsOptions[1].choices[1]).toEqual({ id: "chur", name: "Churros", price: 0, tier: "Especial", by: { c50: 1500, c100: 8000 } });
  });
  it("um de cada: o segundo com o mesmo papel vira grupo comum", () => {
    const g = parseOptionGroups([PACK, { ...PACK, id: "q2", min: 0, choices: [{ id: "z", name: "Z", price: 0 }] }]);
    expect(g.map((x) => x.role)).toEqual(["pack", undefined]);
    expect(g[1].min).toBe(0);
  });
  it("sabor aceita 40 escolhas; os outros, 20", () => {
    const choices = Array.from({ length: 50 }, (_, i) => ({ id: `x${i}`, name: `S${i}`, price: 0 }));
    expect(parseOptionGroups([{ id: "g", name: "Sabor", role: "flavor", min: 1, max: 1, choices }])[0].choices).toHaveLength(40);
    expect(parseOptionGroups([{ id: "g", name: "Sabor", min: 1, max: 1, choices }])[0].choices).toHaveLength(20);
  });
  it("`by` só vale no sabor, com quantidade que existe e preço certo", () => {
    const flavor = (by: unknown) => ({ id: "s", name: "Sabor", role: "flavor", choices: [{ id: "a", name: "A", price: 100, by }] });
    expect(parseOptionGroups([flavor({ c50: 1 })])[0].choices[0].by).toBeUndefined();
    expect(parseOptionGroups([flavor({ c50: 10, sumiu: 5 }), PACK])[1].choices[0].by).toEqual({ c50: 10 });
    // preço que não dá para ler: a escolha sai, em vez de ficar de graça
    for (const by of [{ c50: -1 }, { c50: 1.5 }, { c50: "x" }]) expect(parseOptionGroups([PACK, flavor(by)])).toHaveLength(1);
    expect(parseOptionGroups([{ ...PACK, role: undefined, choices: [{ id: "a", name: "A", price: 0, by: { a: 1 }, tier: "T", units: 5 }] }])[0].choices[0]).toEqual({ id: "a", name: "A", price: 0 });
  });
});

describe("quantidade com preço por sabor", () => {
  it("75/130 e 90/155", () => {
    const total = (...ids: string[]) => one(addLine([], "doce", 1, "", ids)).lineTotal;
    expect([total("c50", "beij"), total("c100", "beij"), total("c50", "chur"), total("c100", "chur")]).toEqual([7500, 13_000, 9000, 15_500]);
    const r = resolveOptions(sweetsOptions, ["chur", "c100"]);
    expect(r).toMatchObject({ ok: true, extra: 8000, ids: ["c100", "chur"] });
    expect(r.chosen[1]).toEqual({ id: "chur", group: "Sabor", name: "Churros", price: 8000, role: "flavor" });
    expect(choicePrice(sweetsOptions[1].choices[1], "c50")).toBe(1500);
    expect(resolveOptions(sweetsOptions, ["chur"]).ok).toBe(false);
  });
  it("2 centos: soma pela quantidade da linha", () => {
    expect(one(addLine([], "doce", 2, "", ["c100", "chur"]))).toMatchObject({ qty: 2, unitPrice: 15_500, lineTotal: 31_000 });
  });
});

describe("linha por medida", () => {
  const bag = (amount?: number, ids = ["leit", "pasta", "topo"]) => addLine([], "bolo", 1, "", ids, undefined, amount);
  it("telas 12 e 13: 2 kg = R$ 205,00 e 2,150 kg = R$ 218,50", () => {
    const l = one(bag(2000));
    expect(l).toMatchObject({ qty: 1, amount: 2000, unitPrice: 20_500, lineTotal: 20_500, listPrice: 20_500, priceType: "ABOUT" });
    expect(l.measure).toEqual({ unit: "kg", asked: 2000, amount: 2000, rate: 6000, weigh: true });
    expect(l.chosen.map((c) => c.name)).toEqual(["2 kg", "Leitinho com morango", "Pasta americana", "Topo personalizado"]);
    expect(l.chosen[1]).toEqual({ id: "leit", group: "Sabor", name: "Leitinho com morango", price: 1500, per: true, role: "flavor" });
    const exact = new Map([["bolo", { ...cake, measure: { ...kg, step: 50 } }]]);
    expect(one(bag(2150), exact).lineTotal).toBe(21_850);
    // sabor de R$ 90/kg com chantilly e topo dá os mesmos valores
    expect(one(bag(2150, ["avela", "chan", "topo"]), exact).lineTotal).toBe(21_850);
  });
  it("`extra` só tem o que soma uma vez", () => {
    expect(resolveOptions(cakeOptions, ["leit", "pasta", "topo"]).extra).toBe(2500);
  });
  it("sem quantidade guardada usa o mínimo; fora do passo sobe para a próxima", () => {
    expect(one(bag())).toMatchObject({ amount: 1000, lineTotal: 11_500 });
    expect(one(bag(1700)).amount).toBe(2000);
  });
  it("promoção vale por unidade da medida", () => {
    const promo = new Map([["bolo", { ...cake, promoPrice: 5000 }]]);
    expect(one(bag(2000, ["brig", "chan"]), promo)).toMatchObject({ lineTotal: 10_000, listPrice: 12_000 });
  });
  it("adicionar igual soma a quantidade, com teto; a observação separa", () => {
    let l = addLine(bag(2000), "bolo", 1, "", ["topo", "pasta", "leit"], undefined, 1500);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ qty: 1, amount: 3500 });
    l = addLine(l, "bolo", 1, "", ["leit", "pasta", "topo"], undefined, 500_000);
    expect(one(l).amount).toBe(500_000);
    expect(addLine(l, "bolo", 1, "sem açúcar", ["leit", "pasta", "topo"], undefined, 1000)).toHaveLength(2);
  });
  it("pedir de novo: a quantidade escrita entre as opções do pedido não atrapalha", () => {
    const l = addLine([], "bolo", 1, "", ["med_amount", "leit", "chan"], undefined, 2000);
    expect(l[0].options).toEqual(["leit", "chan"]);
    expect(one(l).amount).toBe(2000);
  });
  it("+, − e tirar", () => {
    const l = bag(2000);
    expect(setLineAmount(l, l[0].key, kg, 2500)[0].amount).toBe(2500);
    expect(setLineAmount(l, l[0].key, kg, 1000)[0].amount).toBe(1000);
    expect(setLineAmount(l, l[0].key, kg, 500)).toEqual([]);
    expect(setLineQty(l, l[0].key, 0)).toEqual([]);
  });
  it("observação igual junta as duas somando a quantidade", () => {
    const l = addLine(bag(2000), "bolo", 1, "sem açúcar", ["leit", "pasta", "topo"], undefined, 1000);
    expect(setLineNote(l, l[1].key, "")).toMatchObject([{ qty: 1, amount: 3000 }]);
  });
  it("enviado: o que entrou durante o envio fica", () => {
    const sent = bag(2000);
    expect(removeSent(sent, sent)).toEqual([]);
    expect(removeSent(addLine(sent, "bolo", 1, "", ["leit", "pasta", "topo"], undefined, 1000), sent)[0].amount).toBe(1000);
    // guardada sem quantidade e enviada pelo mínimo
    expect(removeSent(bag(), resolveLines(bag(), catalog))).toEqual([]);
  });
  it("item que deixou de ser por medida volta a contar por unidade, sem perder o adicional por kg", () => {
    const plain = new Map([["bolo", { ...cake, measure: null }]]);
    const l = one(bag(2000), plain);
    expect(l).toMatchObject({ qty: 1, lineTotal: 11_500 });
    expect("amount" in l || "measure" in l || "priceType" in l).toBe(false);
    expect(l.chosen.some((c) => c.per)).toBe(false);
  });
  it("aba antiga: a linha sem quantidade continua na sacola", () => {
    expect(lineStillSold({ options: ["leit", "chan"] }, cake)).toBe(true);
  });
  it("medida que não precisa pesar tem valor fechado", () => {
    const cloth = new Map([["t", { id: "t", name: "Tecido", price: 3333, promoPrice: null, available: true, measure: { unit: "m" as const, min: 500, step: 500, weigh: false } }]]);
    const l = one(addLine([], "t", 1, "", [], undefined, 1500), cloth);
    expect(l.lineTotal).toBe(5000);
    expect(l.priceType).toBeUndefined();
  });
});

describe("total aproximado", () => {
  it("≈ na linha e no total da mensagem, com a quantidade escrita", () => {
    const lines = resolveLines(addLine([], "bolo", 1, "", ["leit", "pasta", "topo"], undefined, 2000), catalog);
    const totals = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null });
    expect(totals).toMatchObject({ total: 20_500, estimate: "ABOUT", count: 1 });
    const msg = nbsp(buildOrderMessage({ storeName: "Doceria", lines, totals, mode: "PICKUP", customer: { name: "Ana" }, payment: "PIX" }));
    expect(msg).toContain("1x Bolo de festa — ≈ R$ 205,00");
    expect(msg).toContain("2 kg, Leitinho com morango, Pasta americana, Topo personalizado");
    expect(msg).toContain("*Total: ≈ R$ 205,00*");
    expect(msg).toContain("_Valor aproximado: o total certo sai quando a loja pesar ou medir._");
  });
  it("sob orçamento com valor de referência não soma nada, nem por medida", () => {
    const quote = new Map([["o", { id: "o", name: "Mesa de festa", price: 40_000, promoPrice: 30_000, available: true, priceType: "QUOTE", measure: kg }]]);
    const lines = resolveLines(addLine([], "o", 2), quote);
    expect(lines[0]).toMatchObject({ qty: 2, unitPrice: 0, listPrice: 0, lineTotal: 0, priceType: "QUOTE" });
    expect(lines[0].measure).toBeUndefined();
    expect(computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null })).toMatchObject({ total: 0, estimate: "QUOTE" });
  });
});

describe("a loja mudou o jeito de vender com o item na sacola", () => {
  const plain: CartProduct = { id: "queijo", name: "Queijo", price: 3000, promoPrice: null, available: true };
  const soldBy = (measure: Measure | null) => new Map([["queijo", { ...plain, measure }]]);
  const grams: Measure = { unit: "100g", min: 1000, step: 1000, weigh: true };
  const bag = (unit?: "kg" | "100g" | "hora", amount = 3000) => addLine([], "queijo", 1, "", [], undefined, amount, unit);

  it("3 unidades não viram 1 kg calado: a sacola pede para conferir", () => {
    const stored = addLine([], "queijo", 3);
    const l = one(stored, soldBy(kg));
    expect(l).toMatchObject({ qty: 1, amount: 1000, needsAmount: true });
    // conferiu (mesmo sem mudar o número): segue
    const ok = one(setLineAmount(stored, stored[0].key, kg, 1000), soldBy(kg));
    expect(ok).toMatchObject({ amount: 1000, unit: "kg" });
    expect(ok.needsAmount).toBeUndefined();
  });
  it("2 kg não viram 1 unidade calado", () => {
    const stored = bag("kg", 2000);
    expect(one(stored, soldBy(null))).toMatchObject({ qty: 1, lineTotal: 3000, needsAmount: true });
    const fixed = setLineQty(stored, stored[0].key, 2);
    expect(fixed[0]).toEqual({ key: "queijo", productId: "queijo", qty: 2, note: "" });
    expect(one(fixed, soldBy(null)).needsAmount).toBeUndefined();
  });
  it("300 g continuam 300 g quando passa a vender por kg (e ao contrário)", () => {
    expect(one(bag("100g"), soldBy({ ...kg, min: 100, step: 100 }))).toMatchObject({ amount: 300, unit: "kg", lineTotal: 900 });
    expect(one(bag("100g"), soldBy({ ...kg, min: 100, step: 100 })).needsAmount).toBeUndefined();
    expect(one(bag("kg", 1500), soldBy(grams))).toMatchObject({ amount: 15_000, unit: "100g" });
    // 300 g abaixo do mínimo novo: vai para o mínimo, e avisa
    expect(one(bag("100g"), soldBy(kg))).toMatchObject({ amount: 1000, needsAmount: true });
  });
  it("medidas que não se convertem voltam ao mínimo e avisam", () => {
    expect(one(bag("hora"), soldBy(kg))).toMatchObject({ amount: 1000, needsAmount: true });
    expect(convertAmount(3000, "hora", "kg")).toBeNull();
  });
  it("sacola antiga, sem a medida guardada, segue valendo como está", () => {
    const l = one(bag(), soldBy(grams));
    expect(l).toMatchObject({ amount: 3000, unit: "100g" });
    expect(l.needsAmount).toBeUndefined();
  });
  it("somar com a linha de outra medida converte antes", () => {
    expect(addLine(bag("100g"), "queijo", 1, "", [], undefined, 1000, "kg")[0]).toMatchObject({ amount: 1300, unit: "kg" });
  });
  it("medida estragada: sai de venda, nunca vai por unidade a preço de kg", () => {
    expect(resolveLines(addLine([], "queijo", 2), soldBy({ unit: "arroba", min: 1, step: 1 } as unknown as Measure))).toEqual([]);
  });
});

describe("editar um item da sacola", () => {
  const ids = ["leit", "pasta", "topo"];
  const it2 = { productId: "bolo", qty: 1, note: "", options: ["brig", "pasta", "topo"], amount: 2000, unit: "kg" as const };
  it("dois toques em Salvar não dobram o peso", () => {
    const l = addLine([], "bolo", 1, "", ids, undefined, 2000, "kg");
    const once = replaceLine(l, l[0].key, it2);
    expect(once).toHaveLength(1);
    expect(replaceLine(once, l[0].key, it2)).toEqual(once);
  });
  it("igual a outra linha: as duas se juntam", () => {
    const l = addLine(addLine([], "bolo", 1, "", ids, undefined, 2000, "kg"), "bolo", 1, "", it2.options, undefined, 1000, "kg");
    expect(replaceLine(l, l[0].key, it2)).toMatchObject([{ amount: 3000 }]);
  });
});
