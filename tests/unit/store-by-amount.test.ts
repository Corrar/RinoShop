/** Ficha do cliente por quantidade e por medida: preço de cada escolha, conta aberta em partes e textos da pesagem. */
import { describe, expect, it } from "vitest";
import { aboutNote, billOf, choicePriceText, groupHint, groupTitle, inBagText, packLine, priceRange, tierRows, totalNote, usesNewSheet, valueText, weighVerb } from "@/components/site/store/by-amount";
import { replaceLine } from "@/components/site/cart/edit-line";
import { parseOptionGroups, resolveOptions, type StoredLine } from "@/lib/cart";
import { defaultMeasure, type Measure } from "@/lib/measure";
import { money } from "@/lib/format";

const m = (reais: number) => money(Math.round(reais * 100));
const kg: Measure = { ...defaultMeasure("kg"), serves: 10 };

const bolo = {
  name: "Bolo de festa",
  price: 6000,
  promoPrice: null,
  priceType: "FIXED",
  measure: kg,
  options: parseOptionGroups([
    { id: "sab", name: "Sabor", role: "flavor", choices: [{ id: "bri", name: "Brigadeiro", price: 0, per: true }, { id: "lei", name: "Leitinho com morango", price: 1500, per: true }, { id: "ave", name: "Creme de avelã", price: 3000, per: true }] },
    { id: "acabamento", name: "Acabamento", min: 1, max: 1, choices: [{ id: "cha", name: "Chantilly", price: 0 }, { id: "pas", name: "Pasta americana", price: 1500, per: true }] },
    { id: "acabamento_mais", name: "Quer adicionar?", min: 0, max: 1, choices: [{ id: "top", name: "Topo personalizado", price: 2500 }] },
  ]),
};
const [sabor, acab, mais] = bolo.options;

const docinho = {
  name: "Docinhos de festa",
  price: 7500,
  promoPrice: null,
  priceType: "FIXED",
  measure: null,
  options: parseOptionGroups([
    { id: "qtd", name: "Quantidade", role: "pack", choices: [{ id: "meio", name: "Meio cento", price: 0, units: 50 }, { id: "cento", name: "Cento", price: 0, units: 100 }] },
    {
      id: "sab", name: "Sabor", role: "flavor",
      choices: [
        { id: "bri", name: "Brigadeiro", price: 0, tier: "Tradicional", by: { meio: 0, cento: 5500 } },
        { id: "bei", name: "Beijinho", price: 0, tier: "Tradicional", by: { meio: 0, cento: 5500 } },
        { id: "chu", name: "Churros", price: 0, tier: "Especial", by: { meio: 1500, cento: 8000 } },
      ],
    },
  ]),
};
const [qtd, sab2] = docinho.options;

const brigadeiro = {
  ...docinho,
  options: parseOptionGroups([{ id: "qtd", name: "Quantidade", role: "pack", choices: [{ id: "meio", name: "Meio cento", price: 0 }, { id: "cento", name: "Cento", price: 5500 }] }]),
};
const antigo = { ...docinho, price: 1000, options: parseOptionGroups([{ id: "g", name: "Adicionais", min: 0, max: 2, choices: [{ id: "ba", name: "Bacon", price: 400 }] }]) };

describe("por kg", () => {
  it("a conta da tela aprovada: 2 kg de leitinho com pasta americana e topo", () => {
    const { chosen } = resolveOptions(bolo.options, ["lei", "pas", "top"]);
    const bill = billOf(bolo, chosen, 2000);
    expect(bill).toEqual({ rows: [{ label: `2 kg × ${m(90)}`, value: 18_000 }, { label: "Topo personalizado", value: 2500 }], total: 20_500 });
    expect(priceRange(bolo, ["lei", "pas", "top"], 2000)).toEqual({ lo: 20_500, hi: 20_500 });
  });
  it("as partes sempre somam o total, mesmo com centavo quebrado", () => {
    const p = { ...bolo, price: 3333 };
    for (const amount of [1000, 1500, 2150, 333]) {
      const { chosen } = resolveOptions(p.options, ["lei", "pas", "top"]);
      const b = billOf(p, chosen, amount);
      expect(b.rows.reduce((s, r) => s + r.value, 0)).toBe(b.total);
    }
  });
  it("em gramas diz de quanto é o preço", () => {
    const p = { ...bolo, price: 590, measure: defaultMeasure("100g"), options: [] };
    expect(billOf(p, [], 3000)).toEqual({ rows: [{ label: `300 g × ${m(5.9)} /100 g`, value: 1770 }], total: 1770 });
  });
  it("preço de cada escolha", () => {
    expect(sabor.choices.map((c) => choicePriceText(bolo, sabor, c, null))).toEqual([`${m(60)} /kg`, `${m(75)} /kg`, `${m(90)} /kg`]);
    expect(acab.choices.map((c) => choicePriceText(bolo, acab, c, null))).toEqual(["", `+ ${m(15)} /kg`]);
    expect(choicePriceText(bolo, mais, mais.choices[0], null)).toBe(`+ ${m(25)}`);
  });
  it("com promoção, o sabor mostra o preço que vale", () => {
    expect(choicePriceText({ ...bolo, promoPrice: 5000 }, sabor, sabor.choices[1], null)).toBe(`${m(65)} /kg`);
  });
  it("títulos e dicas", () => {
    expect(bolo.options.map((g) => [groupTitle(g), groupHint(bolo, g, null)])).toEqual([["Qual sabor?", "Cada sabor tem seu preço por kg"], ["Acabamento", "Escolha 1 opção"], ["Quer adicionar?", "Escolha até 1 opção"]]);
  });
  it("sem o sabor escolhido, o botão mostra o menor valor com +", () => {
    const r = priceRange(bolo, ["cha"], 2000);
    expect(r).toEqual({ lo: 12_000, hi: 18_000 });
    expect(valueText(bolo, r)).toBe(`${m(120)}+`);
    expect(valueText(bolo, { lo: 20_500, hi: 20_500 })).toBe(`≈\u00a0${m(205)}`);
    expect(valueText({ ...bolo, measure: { ...kg, weigh: false } }, { lo: 20_500, hi: 20_500 })).toBe(m(205));
  });
});

describe("por quantidade", () => {
  /** grupos de preço do sabor, com o preço das linhas de cada um */
  const tiers = (pack: string | null) => tierRows(docinho, sab2, pack).map((t) => [t.name, ...new Set(t.choices.map((c) => choicePriceText(docinho, sab2, c, pack)))]);
  it("o preço do sabor muda com a quantidade", () => {
    expect(tierRows(docinho, sab2, "cento").map((t) => [t.name, t.choices.map((c) => c.name)])).toEqual([
      ["Tradicional", ["Brigadeiro", "Beijinho"]],
      ["Especial", ["Churros"]],
    ]);
    expect(tiers("cento")).toEqual([["Tradicional", m(130)], ["Especial", m(155)]]);
    expect(tiers("meio")).toEqual([["Tradicional", m(75)], ["Especial", m(90)]]);
    expect(groupHint(docinho, sab2, "cento")).toBe("Preço do cento");
    expect(groupHint(docinho, sab2, "meio")).toBe("Preço do meio cento");
  });
  it("antes de escolher a quantidade, o sabor mostra a partir de quanto", () => {
    expect(tiers(null)).toEqual([["Tradicional", `a partir de ${m(75)}`], ["Especial", `a partir de ${m(90)}`]]);
    expect(groupHint(docinho, sab2, null)).toBe("O preço muda com a quantidade");
  });
  it("mesmo nome de grupo com preço diferente não se mistura", () => {
    const g = parseOptionGroups([{ id: "s", name: "Sabor", role: "flavor", choices: [{ id: "a", name: "A", price: 0, tier: "X" }, { id: "b", name: "B", price: 500, tier: "X" }] }])[0];
    expect(tierRows({ ...docinho, options: [g] }, g, null)).toHaveLength(2);
  });
  it("sem sabor: unidades e quanto sai cada uma", () => {
    const g = brigadeiro.options[0];
    expect(groupTitle(g)).toBe("Quantos você quer?");
    expect(g.choices.map((c) => [packLine(brigadeiro, c), choicePriceText(brigadeiro, g, c, null)])).toEqual([
      [`50 unidades · ${m(1.5)} cada`, m(75)],
      [`100 unidades · ${m(1.3)} cada`, m(130)],
    ]);
    // com sabor o valor de cada um depende dele: só as unidades
    expect(qtd.choices.map((c) => packLine(docinho, c))).toEqual(["50 unidades", "100 unidades"]);
  });
  it("o nome que já é a quantidade não se repete embaixo", () => {
    const line = (name: string, options = brigadeiro.options) => packLine({ ...brigadeiro, options }, { id: "x", name, price: 0, units: 25 });
    expect(line("25 unidades")).toBe(`${m(3)} cada`);
    expect(line("25 un.")).toBe(`${m(3)} cada`);
    expect(line("Bandeja")).toBe(`25 unidades · ${m(3)} cada`);
    expect(line("25 unidades", docinho.options)).toBe("");
  });
  it("faixa enquanto falta escolher", () => {
    expect(priceRange(docinho, [], 1)).toEqual({ lo: 7500, hi: 15_500 });
    expect(priceRange(docinho, ["cento"], 1)).toEqual({ lo: 13_000, hi: 15_500 });
    expect(priceRange(docinho, ["cento", "chu"], 1)).toEqual({ lo: 15_500, hi: 15_500 });
    expect(valueText(docinho, { lo: 31_000, hi: 31_000 })).toBe(m(310));
  });
});

describe("ficha nova só para o jeito novo", () => {
  it("item antigo, com ou sem adicionais, segue na ficha de sempre", () => {
    expect([antigo, { ...antigo, options: [] }].map(usesNewSheet)).toEqual([false, false]);
    expect([bolo, docinho, brigadeiro, { ...bolo, options: [] }].map(usesNewSheet)).toEqual([true, true, true, true]);
  });
});

describe("textos da pesagem", () => {
  it("diz o que vai ser pesado quando dá para saber pelo nome", () => {
    expect(totalNote("Bolo de festa", "kg")).toBe("O total certo sai quando o bolo for pesado. A loja confirma com você antes de cobrar.");
    expect(totalNote("Torta de limão", "kg")).toContain("quando a torta for pesada.");
    expect(totalNote("Chocotone", "kg")).toContain("quando o item for pesado.");
    expect(totalNote("Película", "m2")).toContain("quando a loja medir.");
    expect(totalNote("Faxina", "hora")).toContain("quando o serviço terminar.");
  });
  it("item simples: uma frase só", () => {
    expect(aboutNote("Bolo de cenoura", "kg")).toBe("O bolo é pesado quando fica pronto. A loja confirma o total com você antes de cobrar.");
    expect(aboutNote("Costela", "kg")).toContain("A costela é pesada quando fica pronta.");
    expect(aboutNote("Piso", "m2")).toContain("A loja mede antes de fechar o valor.");
  });
  it("a sacola usa o verbo do que tem dentro", () => {
    const line = (unit: Measure["unit"], done = false) => ({ measure: { unit, asked: 1000, amount: 1000, rate: 1, weigh: true, ...(done ? { done } : {}) } });
    expect(weighVerb([line("kg"), {}])).toBe("pesar");
    expect(weighVerb([line("m2")])).toBe("medir");
    expect(weighVerb([line("kg"), line("m")])).toBe("pesar ou medir");
    expect(weighVerb([line("hora")])).toBe("fechar o tempo");
    expect(weighVerb([line("kg", true), {}])).toBeNull();
  });
  it("quanto já está na sacola", () => {
    expect(inBagText([{ qty: 1, measure: { unit: "kg", asked: 2000, amount: 2000, rate: 1, weigh: true } }, { qty: 1, measure: { unit: "kg", asked: 1500, amount: 1500, rate: 1, weigh: true } }])).toBe("3,5 kg");
    expect(inBagText([{ qty: 2 }, { qty: 1 }])).toBe("3");
  });
});

describe("replaceLine: editar um item da sacola", () => {
  const lines: StoredLine[] = [
    { key: "a", productId: "a", qty: 1, note: "" },
    { key: "bolo|bri,cha", productId: "bolo", qty: 1, note: "", options: ["bri", "cha"], amount: 2000 },
    { key: "c", productId: "c", qty: 3, note: "" },
  ];
  it("troca as escolhas sem mudar o lugar nem somar com o que era", () => {
    const next = replaceLine(lines, "bolo|bri,cha", { productId: "bolo", qty: 1, note: "", options: ["ave", "cha"], amount: 1500 });
    expect(next.map((l) => [l.productId, l.amount])).toEqual([["a", undefined], ["bolo", 1500], ["c", undefined]]);
    expect(next[1].options).toEqual(["ave", "cha"]);
  });
  it("nada mudou nas escolhas: fica a quantidade nova, não a soma", () => {
    expect(replaceLine(lines, "bolo|bri,cha", { productId: "bolo", qty: 1, note: "", options: ["bri", "cha"], amount: 3000 })[1].amount).toBe(3000);
  });
  it("ficou igual a outra linha: junta as duas", () => {
    const two = [...lines, { key: "bolo|ave,cha", productId: "bolo", qty: 1, note: "", options: ["ave", "cha"], amount: 1000 }];
    const next = replaceLine(two, "bolo|bri,cha", { productId: "bolo", qty: 1, note: "", options: ["ave", "cha"], amount: 1500 });
    expect(next).toHaveLength(3);
    expect(next.find((l) => l.productId === "bolo")?.amount).toBe(2500);
  });
  it("a linha já saiu da sacola: entra de novo", () => {
    expect(replaceLine([], "x", { productId: "bolo", qty: 1, note: "", options: ["bri"], amount: 1000 })).toHaveLength(1);
  });
});
