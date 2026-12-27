/** "Como você cobra?": o que a loja digita ⇄ o que fica gravado. */
import { describe, expect, it } from "vitest";
import { HELP } from "@/components/painel/charge/help";
import {
  basePrice, changeUnit, chargeWire, dropPack, emptyCharge, flavorTalk, lostFinishes, nameKey, packChoices, previewPrice, priceKey, readCharge, readMinimum, resolveCharge, splitNames, splitReady, stepChoices, switchMode, tierKey, turnFlavors, unitChoices,
  type ChargeForm, type ChargeProduct,
} from "@/components/painel/charge/form";
import { oneOf, stepText } from "@/components/painel/charge/price-fields";
import { readWire } from "@/components/painel/charge/wire-schema";
import type { OptionGroup } from "@/lib/cart";
import { CHARGE_MODES, chargeMode, type ChargeMode } from "@/lib/charge-mode";
import { priceText } from "@/lib/price-type";

const T = "sweets" as const;
const save = (f: ChargeForm, rest: OptionGroup[] = []) => resolveCharge(readWire(JSON.stringify(chargeWire(f, T)))!, rest);
const errors = (f: ChargeForm, rest: OptionGroup[] = []) => {
  const r = save(f, rest);
  return r.ok ? {} : r.errors;
};
const start = (mode: ChargeMode) => emptyCharge(T, mode);
const EXTRA: OptionGroup = { id: "g1", name: "Embalagem", min: 0, max: 1, choices: [{ id: "c1", name: "Caixa", price: 500 }] };

/** abre o item salvo e salva sem mexer */
function roundTrip(p: ChargeProduct) {
  const { form, rest } = readCharge(p, T);
  const r = save(form, rest);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r;
}

describe("item já salvo: abrir e salvar sem mexer não muda nada", () => {
  const items: Record<string, ChargeProduct> = {
    "preço fixo": { price: 1200, options: [] },
    "grátis": { price: 0, options: [] },
    "fixo com opções e tempo a mais": { price: 5000, priceType: "FIXED", options: [EXTRA, { id: "g2", name: "Porte", min: 1, max: 1, choices: [{ id: "p", name: "Pequeno", price: 0 }, { id: "g", name: "Grande", price: 3000, minutes: 30 }] }] },
    "zero com o preço nas opções": { price: 0, priceType: "FIXED", options: [{ id: "g2", name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "P", price: 2000 }] }] },
    "a partir de": { price: 9000, priceType: "FROM", options: [EXTRA] },
    "sob orçamento": { price: 0, priceType: "QUOTE", options: [EXTRA] },
    "sob orçamento com referência": { price: 400, priceType: "QUOTE", options: [] },
    "preço por sabor": { price: 1000, options: [{ id: "sab", name: "Cor", role: "flavor", min: 1, max: 1, choices: [{ id: "a", name: "Azul", price: 0 }, { id: "b", name: "Verde", price: 250 }] }, EXTRA] },
    "por kg": { price: 6000, measure: { unit: "kg", min: 1500, step: 250, weigh: false, serves: 10 }, options: [EXTRA] },
    "por kg com sabor e material": {
      price: 6000,
      measure: { unit: "kg", min: 1000, step: 500, weigh: true },
      options: [
        { id: "sab", name: "Sabor", role: "flavor", min: 1, max: 1, choices: [{ id: "a", name: "Brigadeiro", price: 0, per: true }, { id: "b", name: "Avelã", price: 3000, per: true }] },
        { id: "acabamento", name: "Acabamento", min: 1, max: 1, choices: [{ id: "x", name: "Chantilly", price: 0 }, { id: "y", name: "Pasta americana", price: 1500, per: true }] },
        { id: "acabamento_mais", name: "Quer adicionar?", min: 0, max: 1, choices: [{ id: "z", name: "Topo", price: 2500 }] },
        EXTRA,
      ],
    },
    "por quantidade": { price: 7500, options: [{ id: "q", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "a", name: "Meio cento", price: 0 }, { id: "b", name: "Caixa", price: 5500, units: 100 }] }, EXTRA] },
    "por quantidade com grupos de sabores": {
      price: 7500,
      options: [
        { id: "q", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "a", name: "Meio cento", price: 0 }, { id: "b", name: "Cento", price: 0 }] },
        { id: "sab", name: "Sabor", role: "flavor", min: 1, max: 1, choices: [{ id: "s1", name: "Brigadeiro", price: 0, tier: "Tradicional", by: { a: 0, b: 5500 } }, { id: "s2", name: "Avelã", price: 0, tier: "Especial", by: { a: 1500, b: 8000 } }] },
      ],
    },
  };
  for (const [name, p] of Object.entries(items))
    it(name, () => {
      const r = roundTrip(p);
      expect({ price: r.price, type: r.priceType, options: r.options, measure: r.measure }).toEqual({ price: p.price, type: p.priceType ?? "FIXED", options: p.options, measure: p.measure ?? null });
      expect(chargeMode({ ...r })).toBe(chargeMode(p));
    });
});

describe("cada jeito grava o que promete", () => {
  it("quantidade: preço cheio vira o mais barato e as diferenças", () => {
    const f = start("qty");
    f.qty.packs = [{ id: "a", name: "Meio cento", price: "75,00" }, { id: "b", name: "Cento", price: "130,00" }];
    expect(save(f)).toMatchObject({ ok: true, price: 7500, priceType: "FIXED", measure: null, options: [{ role: "pack", choices: [{ price: 0 }, { price: 5500 }] }] });
    expect(priceText(previewPrice(f, T, null)!)).toMatch(/^a partir de R\$\s75,00 o meio cento$/);
  });

  it("quantidade com grupos de sabores", () => {
    const f = turnFlavors(start("qty"), true);
    const [a, b] = f.qty.packs.map((p) => p.id);
    f.qty.tiers = [
      { key: "t1", name: "Tradicional", prices: { [a]: "75", [b]: "130" }, items: [{ id: "s1", name: "Brigadeiro" }] },
      { key: "t2", name: "Especial", prices: { [a]: "90", [b]: "155" }, items: [{ id: "s2", name: "Avelã" }] },
    ];
    const r = save(f);
    expect(r).toMatchObject({ ok: true, price: 7500 });
    expect(r.ok && r.options[1].choices.map((c) => [c.name, c.tier, c.by])).toEqual([["Brigadeiro", "Tradicional", { [a]: 0, [b]: 5500 }], ["Avelã", "Especial", { [a]: 1500, [b]: 8000 }]]);
  });

  it("kg com sabor e material", () => {
    const f = start("measure");
    f.measure = { ...f.measure, on: true, serves: 10, rows: [{ id: "a", name: "Brigadeiro", price: "60" }, { id: "b", name: "Avelã", price: "90" }], finishes: [{ id: "x", name: "Chantilly", how: "included", price: "" }, { id: "y", name: "Pasta", how: "per", price: "15" }, { id: "z", name: "Topo", how: "once", price: "25" }] };
    const r = save(f);
    expect(r).toMatchObject({ ok: true, price: 6000, measure: { unit: "kg", min: 1000, step: 500, weigh: true, serves: 10 } });
    expect(r.ok && r.options.map((g) => g.id)).toEqual(["cb_sabor", "acabamento", "acabamento_mais"]);
    expect(priceText(previewPrice(f, T, null)!)).toMatch(/^R\$\s60,00 a R\$\s90,00 o kg$/);
  });

  it("a partir de e orçamento com referência", () => {
    const f = start("from");
    f.fixed.price = "90";
    expect(save(f)).toMatchObject({ ok: true, price: 9000, priceType: "FROM" });
    expect(save({ ...start("quote"), quote: { on: true, price: "4" } })).toMatchObject({ ok: true, price: 400, priceType: "QUOTE" });
    expect(save({ ...start("quote"), quote: { on: false, price: "4" } })).toMatchObject({ ok: true, price: 0 });
  });
});

describe("erros dizem qual campo", () => {
  it("preço faltando, ilegível, zerado e alto demais", () => {
    const f = start("qty");
    const [a, b] = f.qty.packs.map((p) => p.id);
    f.qty.packs[1].price = "5,,0";
    expect(errors(f)).toEqual({ [priceKey(a)]: "Coloque o preço de Meio cento.", [priceKey(b)]: "Preço de Cento: Valor inválido. Use o formato 12,50." });
    f.qty.packs[0].price = "0";
    f.qty.packs[1].price = "9.000.000,00";
    expect(errors(f)[priceKey(a)]).toContain("maior que zero");
    expect(errors(f)[priceKey(b)]).toContain("alto demais");
    expect(errors(start("fixed"))).toEqual({ price: "Coloque o preço." });
    expect(errors({ ...start("quote"), quote: { on: true, price: "" } })).toEqual({ price: "Coloque o preço." });
  });

  it("falta o preço de um grupo em uma quantidade", () => {
    const f = turnFlavors(start("qty"), true);
    const [a, b] = f.qty.packs.map((p) => p.id);
    f.qty.tiers = [{ key: "t1", name: "Especial", prices: { [a]: "75" }, items: [{ id: "s1", name: "Avelã" }] }];
    expect(errors(f)).toEqual({ [tierKey("t1", b)]: "Coloque o preço de Cento em Especial." });
  });

  it("preço de uma quantidade que não existe é recusado", () => {
    const f = turnFlavors(start("qty"), true);
    const prices = Object.fromEntries([...f.qty.packs.map((p) => [p.id, "10"]), ["outra", "1"]]);
    f.qty.tiers = [{ key: "t1", name: "", prices, items: [{ id: "s1", name: "Avelã" }] }];
    expect(errors(f).charge).toContain("não está mais na lista");
  });

  it("quantidade nova sem nome, com o preço já no grupo: pede o nome, no campo dela", () => {
    const f = turnFlavors(start("qty"), true);
    f.qty.packs.push({ id: "nova", name: "", price: "", own: true });
    f.qty.tiers = [{ key: "t1", name: "", prices: Object.fromEntries(f.qty.packs.map((p) => [p.id, "10"])), items: [{ id: "s1", name: "Avelã" }] }];
    expect(errors(f)).toEqual({ [nameKey("nova")]: "Dê um nome a cada quantidade." });
    // aberta e deixada em branco, sem preço: não conta e não atrapalha
    f.qty.tiers[0].prices.nova = "";
    expect(save(f)).toMatchObject({ ok: true, options: [{ choices: [{ name: "Meio cento" }, { name: "Cento" }] }, {}] });
  });

  it("nome vazio, repetido e nenhum sabor", () => {
    const f = turnFlavors(start("measure"), true);
    expect(Object.values(errors(f))).toEqual(["Coloque pelo menos um sabor, ou responda que o preço é um só."]);
    f.measure.rows = [{ id: "a", name: "Ninho", price: "10" }, { id: "b", name: "ninho ", price: "12" }, { id: "c", name: "", price: "9" }, { id: "d", name: "", price: "" }];
    expect(errors(f)).toEqual({ [nameKey("b")]: "“ninho” está repetido.", [nameKey("c")]: "Dê um nome a cada sabor." });
  });

  it("grupos demais e o mesmo id em dois lugares não somem calados", () => {
    const f = turnFlavors(start("fixed"), true);
    f.fixed.rows = [{ id: "a", name: "P", price: "10" }];
    const many = Array.from({ length: 8 }, (_, i): OptionGroup => ({ ...EXTRA, id: `g${i}`, choices: [{ id: `c${i}`, name: "x", price: 0 }] }));
    expect(errors(f, many).options).toContain("8 grupos");
    expect(errors({ ...f, fixed: { ...f.fixed, rows: [{ id: "c1", name: "P", price: "10" }] } }, [EXTRA]).charge).toContain("Recarregue");
  });
});

describe("trocar de jeito", () => {
  it("leva os sabores sem o preço e guarda o que estava na outra parte", () => {
    const f = turnFlavors(start("measure"), true);
    f.measure.rows = [{ id: "a", name: "Ninho", price: "60" }];
    const q = switchMode(f, "qty");
    expect(q.qty).toMatchObject({ on: true, tiers: [{ items: [{ id: "a", name: "Ninho" }], prices: {} }] });
    expect(switchMode(q, "measure").measure.rows).toEqual(f.measure.rows);
    expect(switchMode(f, "fixed").fixed).toMatchObject({ on: true, rows: [{ name: "Ninho", price: "" }] });
    expect(switchMode(start("fixed"), "qty").qty.on).toBe(false);
  });

  it("sair do kg diz quais materiais ficaram para trás", () => {
    const f = start("measure");
    f.measure.finishes = [{ id: "x", name: "Chantilly", how: "included", price: "" }, { id: "z", name: "Topo ", how: "once", price: "25" }, { id: "w", name: "", how: "per", price: "" }];
    expect(lostFinishes(f)).toEqual([]);
    expect(lostFinishes(switchMode(f, "fixed"))).toEqual(["Chantilly", "Topo"]);
    // sob orçamento não tem preço de material para perder
    expect(lostFinishes(switchMode(f, "quote"))).toEqual(["Chantilly", "Topo"]);
    expect(lostFinishes(start("fixed"))).toEqual([]);
  });

  it("fixo e a partir de dividem o mesmo preço", () => {
    const f = start("fixed");
    f.fixed.price = "12";
    expect(save(switchMode(f, "from"))).toMatchObject({ price: 1200, priceType: "FROM" });
  });

  it("sair da medida ou da quantidade tira a medida e o grupo", () => {
    const { form, rest } = readCharge({ price: 6000, measure: { unit: "kg", min: 1000, step: 500, weigh: true }, options: [EXTRA] }, T);
    const f = switchMode(form, "fixed");
    f.fixed.price = "10";
    expect(save(f, rest)).toMatchObject({ ok: true, measure: null, options: [EXTRA] });
  });
});

describe("pequenas contas da tela", () => {
  it("o preço escrito vai para a primeira linha e volta", () => {
    const f = start("fixed");
    f.fixed.price = "12";
    const on = turnFlavors(f, true);
    expect(on.fixed.rows[0].price).toBe("12");
    const blank = { ...on, fixed: { ...on.fixed, price: "", rows: [{ id: "a", name: "A", price: "20" }, { id: "b", name: "B", price: "9,50" }] } };
    expect(turnFlavors(blank, false).fixed.price).toBe("9,50");
    expect(basePrice(blank)).toBe(950);
  });

  it("tirar uma quantidade tira o preço dela dos grupos", () => {
    const f = turnFlavors(start("qty"), true).qty;
    const [a, b] = f.packs.map((p) => p.id);
    const q = dropPack({ ...f, tiers: [{ ...f.tiers[0], prices: { [a]: "1", [b]: "2" } }] }, a);
    expect(q.packs.map((p) => p.id)).toEqual([b]);
    expect(q.tiers[0].prices).toEqual({ [b]: "2" });
  });

  it("medida: trocar volta aos padrões e a gravada fora da lista continua lá", () => {
    const m = { ...start("measure").measure, price: "60", serves: 10, min: 3000 };
    expect(changeUnit(m, "m")).toMatchObject({ unit: "m", min: 1000, price: "60", weigh: false });
    expect(changeUnit(m, "m").serves).toBeUndefined();
    expect(changeUnit(m, "kg")).toBe(m);
    expect(unitChoices("beauty", "l")).toContain("l");
    expect(stepChoices({ unit: "kg", step: 300 })).toContain(300);
  });

  it("separar sabores: a vírgula de um número não divide", () => {
    expect(splitNames("Brigadeiro, beijinho ;  Doce  de leite")).toEqual(["Brigadeiro", "beijinho", "Doce de leite"]);
    expect(splitNames("Refri 1,5 litro")).toEqual(["Refri 1,5 litro"]);
    expect(splitNames("Refri 1,5 litro, Água 0,5 L")).toEqual(["Refri 1,5 litro", "Água 0,5 L"]);
    expect(splitNames("12,50 m")).toEqual(["12,50 m"]);
    // numeração de roupa e calçado continua sendo uma lista
    expect(splitNames("36,38,40")).toEqual(["36", "38", "40"]);
    expect(splitNames("36,38")).toEqual(["36", "38"]);
    expect(splitNames("P,M,G")).toEqual(["P", "M", "G"]);
    expect(splitNames(" , ")).toEqual([]);
    // enquanto digita, espera o que vem depois da vírgula de um número
    for (const wait of ["Refri", "Refri 1", "Refri 1,", "Refri 1,5", "Refri 1,5 litro", "36,38"]) expect(splitReady(wait), wait).toBe(false);
    for (const go of ["Refri,", "Refri 1,5 litro,", "Coca 2, ", "1;", "P,M"]) expect(splitReady(go), go).toBe(true);
  });

  it("outro pedido mínimo: vale o que deu para ler inteiro; o resto diz o limite", () => {
    expect(readMinimum("kg", "1,5")).toEqual({ min: 1500 });
    expect(readMinimum("100g", "1.500")).toEqual({ min: 15_000 });
    expect(readMinimum("kg", "1500")).toEqual({ error: "Use kg. Para 1.500 g, escreva 1,5." });
    // passa do maior pedido que o servidor aceita
    expect(readMinimum("kg", "700")).toEqual({ error: "Use kg. Para 700 g, escreva 0,7." });
    expect(readMinimum("m", "700")).toEqual({ error: "O pedido mínimo vai até 500 metros." });
    expect(readMinimum("m", "0")).toEqual({ error: "Escreva um número maior que zero." });
    expect(readMinimum("m", "")).toEqual({});
  });

  it("textos", () => {
    expect(stepText("kg", 500)).toBe("de meio em meio kg");
    expect(stepText("kg", 250)).toBe("de 250 em 250 g");
    expect(stepText("hora", 500)).toBe("de meia em meia hora");
    expect(stepText("100g", 1000)).toBe("de 100 em 100 g");
    expect(oneOf("100g")).toBe("100 g");
    expect(flavorTalk("Cor").other).toBe("Outra opção");
    expect(flavorTalk("Sabor").other).toBe("Outro sabor");
    expect(packChoices("sweets", [{ name: "Cento" }])).toEqual(["Unidade", "Dúzia", "Meio cento"]);
  });

  it("prévia mostra o que já dá e não inventa preço", () => {
    for (const mode of CHARGE_MODES) expect(previewPrice(start(mode), T, null) === null, mode).toBe(mode !== "quote");
    const f = start("qty");
    f.qty.packs[1].price = "130";
    expect(priceText(previewPrice(f, T, null)!)).toMatch(/130,00 o cento$/);
  });

  it("origem do item novo é sempre igual (o rascunho compara com ela)", () => {
    expect(emptyCharge(T, "fixed")).toEqual(emptyCharge(T, "fixed"));
  });
});

describe("me ajude a escolher", () => {
  it("toda resposta leva a um jeito, e os cinco são alcançáveis", () => {
    const found = new Set(HELP.flatMap((s) => s.answers.map((a) => a.go)).filter((g) => g !== "next"));
    expect([...found].sort()).toEqual([...CHARGE_MODES].sort());
    expect(HELP.at(-1)!.answers.every((a) => a.go !== "next")).toBe(true);
    expect(HELP.length).toBeLessThanOrEqual(3);
  });
});

describe("envio estragado", () => {
  it("não passa", () => {
    const good = chargeWire(start("fixed"), T);
    for (const bad of ["", "{", "null", JSON.stringify({ ...good, mode: "x" }), JSON.stringify({ ...good, flavorId: "a b" }), JSON.stringify({ ...good, mode: "qty" })]) expect(readWire(bad), bad).toBeNull();
    expect(readWire(JSON.stringify(good))).toEqual(good);
  });
});
