/** Leitura dos tipos novos: compre e leve, faixas, teto, forma de pagar e de receber. */
import { describe, expect, it } from "vitest";
import { EMPTY_DEAL, applyReading, dealOf, dealReady, settled } from "@/components/painel/deal-values";
import { dealNames, dealRule, dealSaves } from "@/lib/deal";
import { fillDeal, matchGift, type DealFillResult } from "@/lib/deal-read/fill";
import { readMenu } from "@/lib/deal-read/menu";

const TODAY = "2027-01-04";
const item = (id: string, name: string, section: string, price: number) => ({ id, name, section, price });
/** sucos de 500 ml em duas seções, com um de 1 litro no meio */
const ITEMS = [
  item("h1", "Hambúrguer da casa", "Hambúrgueres", 3700),
  item("h2", "Hambúrguer duplo", "Hambúrgueres", 4100),
  item("s1", "Suco de uva 500 ml", "Sucos", 1000),
  item("s2", "Suco de laranja 500ml", "Sucos", 1000),
  item("s3", "Suco de uva 1 litro", "Sucos", 1800),
  item("v1", "SUCO VERDE 500 ML", "Naturais", 1000),
  item("v2", "Suco detox (500 ml)", "Naturais", 1100),
  item("v3", "Salada com suco 500 ml", "Naturais", 2500),
  item("r1", "Refrigerante lata", "Bebidas", 600),
  item("r2", "Refrigerante 2L", "Bebidas", 1400),
  item("a1", "Água", "Bebidas", 400),
];
const menu = readMenu(ITEMS);
const names = [...new Set(ITEMS.map((i) => i.section))];
const blank = {
  promo: true, title: "Terça do hambúrguer", note: "", days: [2], date: "", from: "", to: "", scope: "SECTIONS", sections: [1], items: [], missing: [],
  type: "NONE", value: "", minQty: 0, payQty: 0, each: false, get: "NONE", getNames: [], getSections: [], getItems: [], getQty: 0, getKind: "NONE",
  tierBy: "NONE", tiers: [], maxOff: "", payWith: [], receive: "ANY", minTotal: "", cant: [], unsure: [],
};
const run = (over: Record<string, unknown>): DealFillResult => {
  const r = fillDeal({ ...blank, ...over }, menu, TODAY);
  if (!r || "nothing" in r) throw new Error("sem leitura");
  return r;
};
const ask = (r: DealFillResult, field = "discount") => r.asks.find((a) => a.field === field)?.text ?? "";
const plain = (list: string[]) => list.map((s) => s.replace(/\u00a0/g, " "));
/** o que o formulário mostra depois da leitura */
const form = (r: DealFillResult) => applyReading(EMPTY_DEAL, r.fill, r.asks.map((a) => a.field), names, ITEMS);
/** "Na compra de qualquer hambúrguer, leve um suco de 500 ml por apenas R$ 2,99 a mais" */
const JUICE = { type: "BUY", value: "2,99", minQty: 1, each: true, get: "OTHER", getNames: ["suco de 500 ml"], getItems: [3], getQty: 1, getKind: "PRICE" };

describe("leve outro item por um preço a mais", () => {
  it("preenche tudo, com os sucos de 500 ml das duas seções, e não pergunta nada", () => {
    const r = run(JUICE);
    expect(r.fill).toMatchObject({ type: "BUY", scope: "SECTIONS", sections: ["Hambúrgueres"], minQty: 1, each: true, getScope: "ITEMS", getSections: [], getProductIds: ["s1", "s2", "v1", "v2"], getQty: 1, getKind: "PRICE", value: "2,99" });
    expect(r.asks).toEqual([]);
    expect(plain(r.found)).toEqual(expect.arrayContaining(["Levar 1 suco 500 ml por R$ 2,99", "4 itens para o cliente escolher"]));
    expect(plain(r.found)).toContain("Na compra de Hambúrgueres");
    expect(r.found.join(" ")).not.toContain("Nas seções");
  });
  it("a conta sai certa: o preço a mais é o preço do suco", () => {
    const v = form(run(JUICE));
    expect(dealReady(v)).toBe(true);
    const d = dealOf(v);
    const bag = (qty: number) => [{ productId: "h1", section: "Hambúrgueres", qty, lineTotal: 3700 * qty }, { productId: "v1", section: "Naturais", qty, lineTotal: 1000 * qty }];
    expect(dealSaves(d, bag(1))).toBe(701);
    expect(dealSaves(d, bag(2))).toBe(1402);
    expect(dealRule(d, "food", dealNames(ITEMS)).replace(/\u00a0/g, " ")).toBe("Compre 1 de Hambúrgueres e leve 1 suco 500 ml por R$ 2,99");
  });
  it("o modelo marcou as seções de suco: o tamanho escrito tira o de 1 litro e a salada", () => {
    expect(run({ ...JUICE, getItems: [], getSections: [2, 3] }).fill.getProductIds).toEqual(["s1", "s2", "v1", "v2"]);
  });
  it("sem tamanho escrito, a seção inteira continua seção", () => {
    const r = run({ ...JUICE, getNames: ["qualquer bebida"], getItems: [], getSections: [4] });
    expect(r.fill).toMatchObject({ getScope: "SECTIONS", getSections: ["Bebidas"], getProductIds: [] });
    expect(plain(r.found)).toContain("Levar 1 de Bebidas por R$ 2,99");
    // o modelo não marcou nada, mas o nome é o da seção
    expect(run({ ...JUICE, getNames: ["bebidas"], getItems: [] }).fill).toMatchObject({ getScope: "SECTIONS", getSections: ["Bebidas"] });
  });
  it("tamanho que nenhum nome do cardápio mostra vira pergunta", () => {
    const r = run({ ...JUICE, getNames: ["água de 500 ml"], getItems: [11] });
    expect(r.fill.getProductIds).toEqual(["a1"]);
    expect(ask(r)).toContain("500 ml");
  });
  it("não achou o presente: diz o nome e o formulário fica sem escolha", () => {
    const r = run({ ...JUICE, getNames: ["milk shake"], getItems: [] });
    expect(r.fill).toMatchObject({ type: "BUY", value: "2,99", getScope: "" });
    expect(ask(r)).toBe("Não achei “milk shake” no seu cardápio. Escolha o que o cliente leva.");
    expect(settled("discount", form(r))).toBe(false);
    const some = run({ ...JUICE, getNames: ["suco de 500 ml", "milk shake"] });
    expect(some.fill.getProductIds).toHaveLength(4);
    expect(ask(some)).toContain("Confira o que o cliente leva");
  });
  it("sem o preço, em dúvida ou acima do limite: pergunta e não chuta", () => {
    const none = run({ ...JUICE, value: "" });
    expect(none.fill).toMatchObject({ type: "BUY", value: "", getScope: "ITEMS" });
    expect(ask(none)).toBe("Por quanto sai o item que o cliente leva?");
    expect(dealReady(form(none))).toBe(false);
    const maybe = run({ ...JUICE, unsure: ["gift"] });
    expect(maybe.fill.getScope).toBe("");
    expect(ask(maybe)).toContain("Não ficou claro o que o cliente leva");
    expect(ask(run({ ...JUICE, getQty: 9 }))).toContain("até 5");
    expect(run({ ...JUICE, unsure: ["discount"] }).fill).not.toHaveProperty("type");
  });
  it("o presente repetido em missing não vira o que se compra", () => {
    expect(run({ ...JUICE, missing: ["Suco de 500 ml"] }).fill).toMatchObject({ scope: "SECTIONS", sections: ["Hambúrgueres"], productIds: [] });
  });
  it("serviço: corte e barba, no local", () => {
    const salon = readMenu([item("c", "Corte masculino", "Cabelo", 4000), item("b", "Barba completa", "Barba", 3000)]);
    const r = fillDeal({ ...blank, ...JUICE, getNames: ["barba"], getItems: [], value: "15", receive: "PICKUP" }, salon, TODAY, "service") as DealFillResult;
    expect(r.fill).toMatchObject({ getProductIds: ["b"], value: "15,00", receive: "PICKUP" });
    expect(r.found).toEqual(expect.arrayContaining(["Levar 1 barba completa por R$ 15", "Só no local"]));
  });
  it("uma vez por pedido", () => {
    const r = run({ ...JUICE, each: false });
    expect(r.fill.each).toBe(false);
    expect(r.found).toContain("Uma vez por pedido");
  });
});

describe("matchGift", () => {
  it("acha em qualquer seção, com o tamanho escrito de outro jeito", () => {
    for (const n of ["suco de 500 ml", "Sucos 500ml", "um suco (500 ML)", "SUCO DE 500ml"]) expect(matchGift(n, menu)).toEqual(["s1", "s2", "v1", "v2"]);
    expect(matchGift("refrigerante de 2 litros", menu)).toEqual(["r2"]);
    expect(matchGift("refrigerante", menu)).toEqual(["r1", "r2"]);
  });
  it("palavra no meio do nome não é o item; número solto não acha nada", () => {
    for (const n of ["salada de fruta", "500 ml", "", "de"]) expect(matchGift(n, menu)).toEqual([]);
  });
});

describe("brinde e segundo item", () => {
  it("compre 2 e ganhe um refrigerante", () => {
    const r = run({ type: "BUY", minQty: 2, each: true, get: "OTHER", getNames: ["refrigerante lata"], getItems: [9], getQty: 1, getKind: "FREE" });
    expect(r.fill).toMatchObject({ type: "BUY", minQty: 2, getKind: "FREE", value: "", getProductIds: ["r1"] });
    expect(r.found).toContain("Ganhar 1 refrigerante lata");
    expect(r.asks).toEqual([]);
  });
  it("o segundo pela metade é nos mesmos itens", () => {
    const r = run({ type: "BUY", value: "50", minQty: 1, each: true, get: "SAME", getQty: 1, getKind: "PERCENT" });
    expect(r.fill).toMatchObject({ type: "BUY", getScope: "SAME", getSections: [], getProductIds: [], getKind: "PERCENT", value: "50", minQty: 1 });
    expect(r.found).toContain("Levar o 2º com 50% OFF");
    expect(dealSaves(dealOf(form(r)), [{ productId: "h2", section: "Hambúrgueres", qty: 2, lineTotal: 8200 }])).toBe(2050);
  });
  it("não disse como o item sai: pergunta", () => {
    const r = run({ ...JUICE, getKind: "NONE", value: "" });
    expect(ask(r)).toContain("Por quanto sai");
    expect(settled("discount", form(r))).toBe(false);
  });
});

describe("faixas", () => {
  const T = { type: "TIERS", tierBy: "QTY", tiers: [{ from: "3", kind: "PERCENT", value: "15" }, { from: "2", kind: "PERCENT", value: "10%" }] };
  it("por quantidade, em ordem", () => {
    const r = run(T);
    expect(r.fill).toMatchObject({ type: "TIERS", tierBy: "QTY", tiers: [{ from: "2", kind: "PERCENT", value: "10" }, { from: "3", kind: "PERCENT", value: "15" }], value: "", minQty: 1 });
    expect(r.asks).toEqual([]);
    expect(r.found).toContain("10% OFF levando 2 e 15% OFF levando 3");
    expect(dealReady(form(r))).toBe(true);
  });
  it("por valor: a primeira faixa não vira também pedido mínimo", () => {
    const r = run({ type: "TIERS", scope: "ALL", sections: [], tierBy: "MONEY", tiers: [{ from: "R$ 50", kind: "FIXED", value: "5" }, { from: "100", kind: "FIXED", value: "R$ 15,00" }], minTotal: "50,00" });
    expect(r.fill).toMatchObject({ tierBy: "MONEY", tiers: [{ from: "50,00", kind: "FIXED", value: "5,00" }, { from: "100,00", kind: "FIXED", value: "15,00" }], minTotal: "" });
    expect(plain(r.found)).toContain("R$ 5 OFF a partir de R$ 50 e R$ 15 OFF a partir de R$ 100");
  });
  it("faixa sem valor ou uma só: guarda o que leu e pergunta", () => {
    const r = run({ ...T, tiers: [{ from: "2", kind: "PERCENT", value: "10" }, { from: "3", kind: "PERCENT", value: "" }] });
    expect(r.fill.tiers).toHaveLength(2);
    expect(ask(r)).toContain("Faixa 2");
    expect(settled("discount", form(r))).toBe(false);
    expect(ask(run({ ...T, tiers: [{ from: "2", kind: "PERCENT", value: "10" }] }))).toContain("faixas");
    const many = run({ ...T, tiers: [2, 3, 4, 5, 6].map((n) => ({ from: String(n), kind: "PERCENT", value: String(n * 2) })) });
    expect(many.fill.tiers).toHaveLength(4);
    expect(ask(many)).toContain("até 4 faixas");
  });
});

describe("teto, pagar e receber", () => {
  const P = { type: "PERCENT", value: "20" };
  it("20% até R$ 15, no Pix, na retirada", () => {
    const r = run({ ...P, maxOff: "15", payWith: ["PIX"], receive: "PICKUP" });
    expect(r.fill).toMatchObject({ type: "PERCENT", value: "20", maxOff: "15,00", payWith: ["PIX"], receive: "PICKUP" });
    expect(plain(r.found)).toEqual(expect.arrayContaining(["Desconto de até R$ 15,00", "Só no Pix e na retirada"]));
    expect(r.asks).toEqual([]);
  });
  it("todas as formas é o mesmo que nenhuma condição; forma inventada some", () => {
    expect(run({ ...P, payWith: ["PIX", "CARD", "CASH"] }).fill.payWith).toEqual([]);
    expect(run({ ...P, payWith: ["VALE", "CASH"] }).fill.payWith).toEqual(["CASH"]);
  });
  it("teto estragado ou em desconto que não é % vira pergunta", () => {
    expect(ask(run({ ...P, maxOff: "muito" }))).toContain("desconto máximo");
    const fixed = run({ type: "FIXED", value: "5", maxOff: "15" });
    expect(fixed.fill.maxOff).toBe("");
    expect(ask(fixed)).toContain("%");
  });
  it("entrega grátis: na entrega é o normal; na retirada não faz sentido", () => {
    const ok = run({ type: "DELIVERY", receive: "DELIVERY" });
    expect(ok.fill).toMatchObject({ type: "DELIVERY", receive: "" });
    expect(ok.asks).toEqual([]);
    const no = run({ type: "DELIVERY", receive: "PICKUP" });
    expect(no.fill).not.toHaveProperty("type");
    expect(ask(no)).toContain("retirada");
  });
  it("em dúvida, não preenche a condição e pergunta", () => {
    const r = run({ ...P, payWith: ["PIX"], receive: "PICKUP", unsure: ["condition"] });
    expect(r.fill).toMatchObject({ payWith: [], receive: "" });
    expect(ask(r)).toContain("no Pix e na retirada");
  });
});

describe("resposta estragada nos campos novos", () => {
  it("não cai nem inventa", () => {
    const r = run({ type: "BUY", value: {}, get: 3, getNames: "suco", getSections: [99, "1"], getItems: { a: 1 }, getQty: "x", getKind: "GRATIS", tiers: "2", maxOff: [], payWith: "PIX", receive: 1 });
    expect(r.fill).toMatchObject({ type: "BUY", getScope: "", getQty: 1, payWith: [], receive: "", maxOff: "" });
    expect(ask(r)).toContain("Escolha o que o cliente leva");
    expect(() => run({ type: "TIERS", tierBy: "X", tiers: [null, 3, { from: {} }] })).not.toThrow();
  });
  it("milhares de nomes não travam", () => {
    const big = readMenu(Array.from({ length: 3000 }, (_, i) => item(`i${i}`, `Produto número ${i}`, `Seção ${i % 60}`, 100)));
    const start = performance.now();
    fillDeal({ ...blank, ...JUICE, getNames: Array.from({ length: 3000 }, (_, i) => `Coisa ${i}`) }, big, TODAY);
    expect(performance.now() - start).toBeLessThan(1500);
  });
  it("nenhum texto com travessão", () => {
    const all = [run(JUICE), run({ ...JUICE, value: "", getNames: ["x"], getItems: [], maxOff: "a" }), run({ type: "TIERS" })].flatMap((r) => [...r.found, ...r.asks.map((a) => a.text)]);
    for (const t of all) expect(t).not.toMatch(/[—–]/);
  });
});
