import { describe, expect, it } from "vitest";
import { CANT } from "@/lib/deal-read/agent";
import { fillDeal, matchNamed, type DealFillResult } from "@/lib/deal-read/fill";
import { readMenu } from "@/lib/deal-read/menu";

/** segunda-feira, 4 de janeiro de 2027 */
const TODAY = "2027-01-04";
const item = (id: string, name: string, section: string) => ({ id, name, section });
const ITEMS = [
  item("p1", "Pizza calabresa", "Pizzas"),
  item("p2", "Pizza portuguesa", "Pizzas"),
  item("p3", "Esfiha de carne", "Esfiha"),
  item("p4", "Esfiha de queijo", "Esfiha"),
  item("p5", "Pastel de feira", "Salgados"),
  item("p6", "Guaraná lata", "Bebidas"),
  item("p7", "Pudim", ""),
];
const menu = readMenu(ITEMS);

/** o que o modelo manda quando a arte não diz nada além de ser promoção */
const blank = {
  promo: true, title: "", note: "", days: [], date: "", from: "", to: "", scope: "UNKNOWN", sections: [], items: [], missing: [],
  type: "NONE", value: "", minQty: 0, payQty: 0, each: false, get: "NONE", getNames: [], getSections: [], getItems: [], getQty: 0, getKind: "NONE",
  tierBy: "NONE", tiers: [], maxOff: "", payWith: [], receive: "ANY", minTotal: "", cant: [], unsure: [],
};
const run = (over: Record<string, unknown>, m = menu): DealFillResult => {
  const r = fillDeal({ ...blank, ...over }, m, TODAY);
  if (!r) throw new Error("resposta recusada");
  if ("nothing" in r) throw new Error("não achou promoção");
  return r;
};
const fields = (r: DealFillResult) => r.asks.map((a) => a.field);
const askOf = (r: DealFillResult, field: string) => r.asks.find((a) => a.field === field)?.text ?? "";
/** money() usa espaço que não quebra */
const plain = (list: string[]) => list.map((s) => s.replace(/\u00a0/g, " "));

/** segunda, na compra de 2 pizzas ganhe R$ 5 OFF, somente às segundas */
const FULL = { title: "Segunda da pizza", note: "Somente às segundas-feiras.", days: [1], scope: "SECTIONS", sections: [1], type: "FIXED", value: "5,00", minQty: 2 };

describe("resposta exagerada do modelo", () => {
  it("milhares de nomes que a loja não tem não travam o servidor", () => {
    const big = readMenu(Array.from({ length: 3000 }, (_, i) => item(`i${i}`, `Produto número ${i}`, `Seção ${i % 60}`)));
    const start = performance.now();
    const r = run({ ...FULL, missing: Array.from({ length: 3000 }, (_, i) => `Coisa ${i}`) }, big);
    expect(fields(r)).toContain("scope");
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe("arte completa", () => {
  it("preenche tudo e não pergunta nada", () => {
    const r = run(FULL);
    expect(r.fill).toEqual({
      title: "Segunda da pizza", description: "Somente às segundas-feiras.", when: "WEEK", days: [1], day: "", timed: false,
      scope: "SECTIONS", sections: ["Pizzas"], productIds: [], type: "FIXED", value: "5,00", minQty: 2, each: false, minTotal: "",
      // o que a arte não diz fica sem condição
      maxOff: "", payWith: [], receive: "",
    });
    expect(r.asks).toEqual([]);
    expect(plain(r.found)).toEqual(["Toda segunda", "Na seção Pizzas", "R$ 5,00 de desconto levando 2"]);
  });

  it("cada tipo de desconto", () => {
    expect(run({ ...FULL, type: "PAY", value: "", minQty: 3, payQty: 2 })).toMatchObject({ fill: { type: "PAY", minQty: 3, payQty: 2, value: "", each: false }, found: expect.arrayContaining(["Leve 3, pague 2"]) });
    const price = run({ ...FULL, type: "PRICE", value: "R$ 30", minQty: 2 });
    expect(price.fill).toMatchObject({ type: "PRICE", value: "30,00", minQty: 2 });
    expect(plain(price.found)).toContain("2 por R$ 30,00");
    const one = run({ ...FULL, type: "PRICE", value: "9,90", minQty: 0 });
    expect(one.fill).toMatchObject({ type: "PRICE", value: "9,90", minQty: 1 });
    expect(plain(one.found)).toContain("Cada item por R$ 9,90");
    expect(run({ ...FULL, type: "PERCENT", value: "20%", minQty: 0 })).toMatchObject({ fill: { type: "PERCENT", value: "20", minQty: 1 }, found: expect.arrayContaining(["20% de desconto"]) });
    expect(run({ ...FULL, each: true })).toMatchObject({ fill: { type: "FIXED", each: true } });
    // "a cada N" só existe no desconto em R$
    expect(run({ ...FULL, type: "PERCENT", value: "10", each: true }).fill.each).toBe(false);
  });

  it("entrega grátis sem dizer os itens vale para a loja toda", () => {
    const r = run({ title: "Entrega grátis", days: [3], type: "DELIVERY", minTotal: "R$ 40" });
    expect(r.fill).toMatchObject({ type: "DELIVERY", value: "", scope: "ALL", minTotal: "40,00", minQty: 1 });
    expect(r.asks).toEqual([]);
    expect(plain(r.found)).toEqual(["Toda quarta", "Na loja toda", "Entrega grátis", "Pedido mínimo de R$ 40,00"]);
  });
});

describe("dias e horário", () => {
  it("um dia só", () => {
    expect(run({ ...FULL, days: [], date: TODAY }).fill).toMatchObject({ when: "DAY", day: TODAY, days: [] });
    // sexta, 08/01/2027
    expect(run({ ...FULL, days: [5], date: "2027-01-08" })).toMatchObject({ fill: { when: "DAY", day: "2027-01-08" }, asks: [] });
  });

  it("não chuta: sem dia, dia duvidoso, data que passou, que não existe ou que não bate", () => {
    const none = run({ ...FULL, days: [] });
    expect(none.fill).not.toHaveProperty("when");
    expect(none.fill).not.toHaveProperty("days");
    expect(fields(none)).toEqual(["days"]);
    const maybe = run({ ...FULL, days: [5], unsure: ["days"] });
    expect(maybe.fill).not.toHaveProperty("days");
    expect(askOf(maybe, "days")).toContain("sexta");
    expect(askOf(run({ ...FULL, days: [], date: "2027-01-03" }), "days")).toBe("O dia 03/01 já passou. Escolha quando vale.");
    expect(fields(run({ ...FULL, days: [], date: "2027-02-31" }))).toEqual(["days"]);
    const clash = run({ ...FULL, days: [4], date: "2027-01-08" });
    expect(askOf(clash, "days")).toBe("O dia 08/01 cai em sexta, mas está escrito quinta. Escolha o dia certo.");
    expect(clash.fill).not.toHaveProperty("day");
    // o modelo mandou dia que não existe na semana
    expect(fields(run({ ...FULL, days: [9, "1"] }))).toEqual(["days"]);
  });

  it("horário completo, só o começo e estragado", () => {
    expect(run({ ...FULL, from: "18:00", to: "22:30" })).toMatchObject({ fill: { timed: true, from: "18:00", to: "22:30" }, asks: [], found: expect.arrayContaining(["Das 18:00 às 22:30"]) });
    expect(run({ ...FULL, from: "19h", to: "24:00" }).fill).toMatchObject({ timed: true, from: "19:00", to: "00:00" });
    const start = run({ ...FULL, from: "18h30", to: "" });
    expect(start.fill).toMatchObject({ timed: true, from: "18:30", to: "" });
    expect(start.asks).toEqual([{ field: "time", text: "Começa às 18:30. Até que horas vale?" }]);
    expect(run({ ...FULL, from: "", to: "14:00" })).toMatchObject({ fill: { timed: true, from: "", to: "14:00" }, asks: [{ field: "time", text: "Termina às 14:00. A partir de que horas vale?" }] });
    const bad = run({ ...FULL, from: "99:00", to: "x" });
    expect(bad.fill).not.toHaveProperty("timed");
    expect(fields(bad)).toEqual(["time"]);
    expect(fields(run({ ...FULL, from: "18:00", to: "18:00" }))).toEqual(["time"]);
  });
});

describe("o que participa", () => {
  it("nome escrito diferente do cardápio: plural, acento e maiúscula", () => {
    expect(matchNamed("ESFIHAS", menu)).toEqual({ sections: ["Esfiha"], productIds: [] });
    expect(matchNamed("Pizza", menu)).toEqual({ sections: ["Pizzas"], productIds: [] });
    expect(matchNamed("guarana lata", menu)).toEqual({ sections: [], productIds: ["p6"] });
    // sem seção com o nome, os itens que começam por ele
    expect(matchNamed("pastéis", menu)).toEqual({ sections: [], productIds: ["p5"] });
    expect(matchNamed("queijo", menu)).toBeNull();
    expect(matchNamed("esfihas abertas", menu)).toBeNull();
    expect(matchNamed("  ", menu)).toBeNull();
  });

  it("o modelo não achou na lista, mas o cardápio tem", () => {
    const r = run({ ...FULL, scope: "SECTIONS", sections: [], missing: ["esfihas"] });
    expect(r.fill).toMatchObject({ scope: "SECTIONS", sections: ["Esfiha"] });
    expect(r.asks).toEqual([]);
  });

  it("item que a loja não tem: preenche o resto e diz o nome", () => {
    const r = run({ ...FULL, scope: "ITEMS", sections: [], missing: ["Sorvete"] });
    expect(r.fill).not.toHaveProperty("scope");
    expect(r.asks).toEqual([{ field: "scope", text: "Não achei “Sorvete” no seu cardápio. Escolha o que participa." }]);
    const some = run({ ...FULL, missing: ["Sorvete"] });
    expect(some.fill).toMatchObject({ scope: "SECTIONS", sections: ["Pizzas"] });
    expect(some.asks).toEqual([{ field: "scope", text: "Não achei “Sorvete” no seu cardápio. Confira o que participa." }]);
  });

  it("itens por número; número fora da lista não vira item", () => {
    expect(run({ ...FULL, scope: "ITEMS", sections: [], items: [1, 6, 6] })).toMatchObject({ fill: { scope: "ITEMS", productIds: ["p1", "p6"], sections: [] }, found: expect.arrayContaining(["Em 2 itens escolhidos"]) });
    expect(run({ ...FULL, scope: "ITEMS", sections: [], items: [7] }).found).toContain("Só em Pudim");
    const out = run({ ...FULL, sections: [99, 0, -1, "1"], items: [] });
    expect(out.fill).not.toHaveProperty("scope");
    expect(fields(out)).toEqual(["scope"]);
  });

  it("seção e item juntos viram a lista de itens, que é o que o formulário aceita", () => {
    expect(run({ ...FULL, sections: [2], items: [6] }).fill).toMatchObject({ scope: "ITEMS", sections: [], productIds: ["p3", "p4", "p6"] });
  });

  it("não disse o que participa, ou ficou em dúvida: pergunta", () => {
    const none = run({ ...FULL, scope: "UNKNOWN", sections: [] });
    expect(none.fill).not.toHaveProperty("scope");
    expect(fields(none)).toEqual(["scope"]);
    const maybe = run({ ...FULL, unsure: ["scope"] });
    expect(maybe.fill).not.toHaveProperty("scope");
    expect(askOf(maybe, "scope")).toContain("Pizzas");
    expect(run({ ...FULL, scope: "ALL", sections: [] }).fill).toMatchObject({ scope: "ALL", sections: [], productIds: [] });
    // "loja toda" e uma lista ao mesmo tempo não combinam
    expect(fields(run({ ...FULL, scope: "ALL" }))).toEqual(["scope"]);
  });

  it("nome da arte com truque de texto não sai do tamanho", () => {
    const r = run({ ...FULL, sections: [], missing: [`Sorvete\n\u0000${"x".repeat(300)}`] });
    expect(askOf(r, "scope").length).toBeLessThan(130);
    expect(askOf(r, "scope")).not.toMatch(/[\n\u0000]/);
  });
});

describe("desconto que não dá para saber", () => {
  it.each([
    ["sem valor", { type: "FIXED", value: "" }],
    ["valor estragado", { type: "FIXED", value: "abc" }],
    ["negativo", { type: "PRICE", value: "-5" }],
    ["alto demais", { type: "FIXED", value: "9999999999" }],
    ["% acima de 100", { type: "PERCENT", value: "150" }],
    ["% quebrado", { type: "PERCENT", value: "12,5" }],
    ["paga mais do que leva", { type: "PAY", minQty: 2, payQty: 3 }],
    ["leva sem dizer quanto paga", { type: "PAY", minQty: 3, payQty: 0 }],
    ["tipo que não existe", { type: "BRINDE" }],
    ["em dúvida (até 30%)", { type: "PERCENT", value: "30", unsure: ["discount"] }],
  ])("%s", (_n, over) => {
    const r = run({ ...FULL, ...over });
    for (const k of ["type", "value", "payQty", "each"]) expect(r.fill).not.toHaveProperty(k);
    expect(fields(r)).toEqual(["discount"]);
    expect(r.fill).toMatchObject({ days: [1], sections: ["Pizzas"] });
  });

  it("quantidade em dúvida ou acima do que o app aceita", () => {
    for (const over of [{ unsure: ["minQty"] }, { minQty: 50 }]) {
      const r = run({ ...FULL, ...over });
      expect(r.fill).toMatchObject({ type: "FIXED", value: "5,00" });
      expect(r.fill).not.toHaveProperty("minQty");
      expect(fields(r)).toEqual(["minQty"]);
    }
  });

  it("pedido mínimo estragado não entra", () => {
    const r = run({ ...FULL, minTotal: "muito" });
    expect(r.fill).not.toHaveProperty("minTotal");
    expect(fields(r)).toEqual(["discount"]);
  });
});

describe("o que o app não faz", () => {
  it.each([
    ["COMBO", "combo"],
    ["TWO_DISCOUNTS", "dois descontos"],
    ["RAFFLE", "sorteio"],
  ])("%s: diz que não dá e não finge que entendeu", (why, words) => {
    const r = run({ ...FULL, cant: [why] });
    for (const k of ["type", "value", "minQty"]) expect(r.fill).not.toHaveProperty(k);
    expect(fields(r)).toEqual(["discount"]);
    expect(askOf(r, "discount").toLowerCase()).toContain(words);
    expect(r.fill).toMatchObject({ title: "Segunda da pizza", days: [1] });
  });

  it.each([["food", "Cardápio"], ["service", "Serviços"], ["fashion", "Peças"], ["retail", "Produtos"]] as const)("combo em loja %s: manda para %s, o nome que está no menu", (kind, area) => {
    const r = fillDeal({ ...blank, ...FULL, cant: ["COMBO"] }, menu, TODAY, kind) as DealFillResult;
    expect(askOf(r, "discount")).toContain(`Cadastre o combo em ${area} ou`);
  });

  it("condição que o app não confere: preenche e avisa que vale para todos", () => {
    const r = run({ ...FULL, cant: ["PAYMENT", "PAYMENT", "inventado"] });
    expect(r.fill).toMatchObject({ type: "FIXED", value: "5,00" });
    expect(r.asks).toHaveLength(1);
    expect(askOf(r, "discount")).toContain("Pix, cartão e dinheiro");
  });

  it("período de datas pergunta os dias; toda semana com fim avisa para pausar", () => {
    const r = run({ ...FULL, days: [], cant: ["PERIOD"] });
    expect(r.fill).not.toHaveProperty("when");
    expect(fields(r)).toEqual(["days"]);
    const week = run({ ...FULL, cant: ["PERIOD"] });
    expect(week.fill).toMatchObject({ when: "WEEK", days: [1] });
    expect(askOf(week, "days")).toContain("pause");
  });

  it("mais de uma promoção na arte: uma pergunta por campo, no máximo", () => {
    const r = run({ ...FULL, title: "", cant: ["SEVERAL", "PAYMENT", "LIMIT", "OTHER"], minTotal: "x" });
    expect(new Set(fields(r)).size).toBe(r.asks.length);
    expect(askOf(r, "title")).toContain("mais de uma promoção");
  });
});

describe("textos", () => {
  it("nome e observação limpos e no tamanho do formulário", () => {
    const r = run({ ...FULL, title: `  Festa\u0000 da\n\npizza ${"muito boa ".repeat(20)}`, note: "n".repeat(500) });
    expect(r.fill.title).toMatch(/^Festa da pizza muito boa/);
    expect(r.fill.title!.length).toBeLessThanOrEqual(60);
    expect(r.fill.title).not.toMatch(/\s$/);
    expect(r.fill.description!.length).toBeLessThanOrEqual(200);
    const none = run({ ...FULL, title: " " });
    expect(none.fill).not.toHaveProperty("title");
    expect(none.asks).toEqual([{ field: "title", text: "Dê um nome para a promoção." }]);
  });

  it("nenhum texto pronto usa travessão", () => {
    const every = CANT.flatMap((c) => run({ ...FULL, cant: [c] }).asks.map((a) => a.text));
    expect(every.length).toBeGreaterThanOrEqual(CANT.length);
    for (const t of every) expect(t).not.toMatch(/[—–]/);
  });
});

describe("não é promoção ou resposta estragada", () => {
  it("diz que não achou", () => {
    for (const raw of [{ ...blank, promo: false }, { ...FULL, ...blank, promo: false, title: "Cardápio" }, { ...blank, title: "Bom dia" }])
      expect(fillDeal(raw, menu, TODAY)).toEqual({ nothing: true, message: expect.stringContaining("Não achei uma promoção") });
  });

  it("formato errado vira null; campo errado vira pergunta, sem cair", () => {
    for (const raw of [null, undefined, "oi", 3, [], {}, { promo: "sim" }]) expect(fillDeal(raw, menu, TODAY)).toBeNull();
    const r = run({ title: 5, note: {}, days: "1", date: 7, from: [], to: null, scope: 1, sections: "1", items: {}, missing: [3, null], type: "FIXED", value: 5, minQty: "2", payQty: null, each: "sim", minTotal: {}, cant: "GIFT", unsure: null });
    // número no lugar do texto ainda é um valor
    expect(r.fill).toMatchObject({ type: "FIXED", value: "5,00", each: false });
    expect(fields(r).sort()).toEqual(["days", "scope", "title"]);
  });
});
