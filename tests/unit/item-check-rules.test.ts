import { describe, expect, it } from "vitest";
import { checkRules } from "@/lib/item-check/rules";
import { suggestMode } from "@/lib/item-check/suggest";
import { draftOf, type ItemDraft, type ItemWrong } from "@/lib/item-check/types";
import type { ChargeTrade } from "@/lib/charge-mode";

const draft = (name: string, trade: ChargeTrade, over: Partial<ItemDraft> = {}): ItemDraft => ({
  name, trade, description: "", mode: "fixed", price: 1000, unit: null, packs: [], flavors: null, groups: [], questions: [], ...over,
});
const check = (...a: Parameters<typeof draft>) => checkRules(draft(...a));
const wrong = (...a: Parameters<typeof draft>): ItemWrong => {
  const v = check(...a).verdict;
  if (v.ok) throw new Error(`devia avisar: ${a[0]}`);
  return v;
};

describe("suggestMode: o jeito pelo nome", () => {
  const cases: [string, ChargeTrade, string | null][] = [
    ["Fatias de bolo", "sweets", "fixed"], ["Fatia de torta", "food", "fixed"], ["Pedaço de bolo", "sweets", "fixed"],
    ["Brigadeiros", "sweets", "qty"], ["Brigadeiro gourmet", "sweets", "qty"], ["Salgadinhos", "food", "qty"], ["Docinhos de festa", "sweets", "qty"], ["Cento de salgados", "food", "qty"],
    ["Bolo de cenoura", "sweets", "measure"], ["Bolo decorado", "sweets", "from"], ["Bolo de casamento", "sweets", "quote"], ["Buffet para festas", "food", "quote"],
    ["Picanha (kg)", "food", "measure"], ["Queijo por 100g", "food", "measure"],
    ["Corte", "beauty", "fixed"], ["Barba", "beauty", "fixed"], ["Manicure", "beauty", "fixed"], ["Corte + Barba", "beauty", "fixed"], ["Luzes", "beauty", "from"], ["Penteado de noiva", "beauty", "quote"],
    ["Reforma de banheiro", "install", "quote"], ["Projeto arquitetônico", "project", "quote"], ["Conserto de geladeira", "install", "quote"],
    ["Pintura de parede", "install", "measure"], ["Diária de pedreiro", "install", "measure"], ["Aula particular", "other", "measure"], ["Fotos de casamento", "photo", "quote"],
    ["Camiseta básica", "fashion", "fixed"], ["Brigadeiro de colher", "sweets", null], ["Bolo 2 kg", "sweets", null], ["Cimento 50 kg", "retail", null], ["Kit Festa", "sweets", null],
    ["Prato do dia", "food", null], ["Caneca", "retail", null], ["ab", "food", null], ["", "sweets", null],
  ];
  it.each(cases)("%s (%s) → %s", (name, trade, mode) => expect(suggestMode(name, trade)?.mode ?? null).toBe(mode));
  it("a medida vem junto", () => {
    expect(suggestMode("Picanha (kg)", "food")?.unit).toBe("kg");
    expect(suggestMode("Pintura de parede", "install")?.unit).toBe("m2");
    expect(suggestMode("Bolo no pote", "sweets")?.mode).toBe("fixed");
  });
});

describe("os casos do dono", () => {
  it("fatias sob orçamento: preço fixo, confirma o preço e pergunta os sabores", () => {
    const v = wrong("Fatias de bolo", "sweets", { description: "Bolos de vários sabores", mode: "quote", price: 2300 });
    expect(v.fix.mode).toBe("fixed");
    expect(v.fix.price).toBeUndefined();
    expect(v.fix.flavors).toMatchObject({ title: "Sabor", items: [] });
    expect(v.asks.map((a) => [a.key, a.value])).toEqual([["price", 2300], ["flavors", undefined]]);
    expect(v.asks[0].label).toMatch(/^R\$\s23,00 é o preço de uma fatia\?$/);
  });
  it("brigadeiros sob orçamento: por quantidade, com 25 e cento, e até 3 sabores", () => {
    const v = wrong("Brigadeiros", "sweets", { description: "No cento, você escolhe até 3 sabores\nPedido mínimo de 25 unidades", mode: "quote", price: 0 });
    expect(v.fix.mode).toBe("qty");
    expect(v.fix.packs?.map((p) => p.units)).toEqual([25, 50, 100]);
    expect(v.fix.packs?.every((p) => p.price === undefined)).toBe(true);
    expect(v.fix.flavors).toMatchObject({ title: "Sabor", items: [], max: 3 });
    expect(v.asks.map((a) => [a.key, a.required])).toEqual([["pack:25", true], ["pack:50", false], ["pack:100", true], ["flavors", true]]);
  });
});

describe("os contrários", () => {
  it.each([["Bolo de casamento", "sweets"], ["Bolo decorado", "sweets"], ["Festa infantil", "food"], ["Reforma completa", "install"], ["Projeto de interiores", "project"]] as [string, ChargeTrade][])("%s por R$ 1,00 vira orçamento", (name, trade) => {
    const v = wrong(name, trade, { price: 100 });
    expect(v.fix.mode).toBe("quote");
    expect(v.fix.price).toBeUndefined();
    expect(v.reason).toContain("R$ 1,00");
  });
  it.each([["Picanha (kg)", "food", "", "kg"], ["Aula particular", "other", "Valor por hora", "hora"], ["Pintura", "install", "R$ 10,00 o m²", "m2"], ["Diária de pedreiro", "install", "", "diaria"]] as [string, ChargeTrade, string, string][])("%s com preço fixo vira por medida", (name, trade, description, unit) => {
    const v = wrong(name, trade, { description });
    expect(v.fix).toMatchObject({ mode: "measure", unit, price: 1000 });
  });
  it("100 g cobrado como unidade: confirma o preço", () => {
    const v = wrong("Queijo minas 100g", "food");
    expect(v.fix).toMatchObject({ mode: "measure", unit: "100g" });
    expect(v.asks[0]).toMatchObject({ key: "price", value: 1000 });
  });
  it("“a partir de” escrito com preço fixo", () => expect(wrong("Troca de tela (a partir de)", "other").fix).toEqual({ mode: "from", price: 1000 }));
  it("tamanhos com preço só na descrição", () => {
    const v = wrong("Açaí", "food", { description: "300 ml R$ 12,00\n500 ml R$ 18,00", price: 1200 });
    expect(v.fix).toEqual({ mode: "fixed", flavors: { title: "Tamanho", max: 1, items: [{ name: "300 ml", price: 1200 }, { name: "500 ml", price: 1800 }] } });
    expect(v.asks).toEqual([]);
  });
  it("sabores escritos na descrição viram lista, sem perguntar", () => {
    const v = wrong("Bolo no pote", "sweets", { description: "Sabores: ninho, prestígio e maracujá" });
    expect(v.fix.mode).toBe("fixed");
    expect(v.fix.flavors?.items.map((i) => i.name.toLowerCase())).toEqual(["ninho", "prestígio", "maracujá"]);
    expect(v.asks).toEqual([]);
  });
  it("pedido mínimo com preço por unidade", () => {
    const v = wrong("Brigadeiro", "sweets", { description: "Pedido mínimo de 25 unidades", price: 150 });
    expect(v.fix.mode).toBe("qty");
    expect(v.asks.map((a) => a.key)).toContain("pack:25");
    // 1,50 é de um ou dos 25? só a loja sabe
    expect(v.asks.find((a) => a.key === "pack:25")?.value).toBeUndefined();
  });
});

describe("o que está certo não vira aviso", () => {
  const ok: [string, ChargeTrade, Partial<ItemDraft>][] = [
    ["Bolo de casamento", "sweets", { mode: "quote", price: 0 }], ["Bolo decorado", "sweets", { mode: "quote", price: 15000 }], ["Mesa de festa", "sweets", { mode: "quote", price: 0 }],
    ["Docinhos para casamento", "sweets", { mode: "quote", price: 0 }], ["Projeto residencial", "project", { mode: "quote", price: 0 }], ["Conserto de máquina", "install", { mode: "quote", price: 0 }],
    ["Reforma", "install", { mode: "quote", price: 0 }], ["Cesta básica", "retail", { description: "23 itens" }], ["Cesta de café da manhã", "retail", { mode: "from" }],
    ["Kit Festa", "sweets", { price: 8990 }], ["Cento de brigadeiro", "sweets", { price: 12000 }], ["Bolo decorado 2 kg", "sweets", { price: 18000 }], ["Avaliação gratuita", "health", { price: 0 }],
    ["Cimento 50 kg", "retail", {}], ["Banner 1x1 m", "retail", {}], ["Corte + Barba", "beauty", {}], ["Bala", "sweets", { price: 50 }], ["Chiclete", "retail", { price: 100 }],
    ["Combo Família", "food", { description: "2 pizzas grandes e 1 refrigerante" }], ["Aula de inglês", "other", { description: "Com hora marcada" }], ["Pizza calabresa", "food", { description: "A partir das 18h" }],
    ["Brigadeiros", "sweets", { mode: "qty", price: 0, packs: [{ name: "Cento", units: 100, price: 12000 }], groups: [{ name: "Sabor", max: 3, choices: ["Ninho", "Coco"] }], description: "Vários sabores" }],
  ];
  it.each(ok)("%s (%s)", (name, trade, over) => expect(check(name, trade, over).verdict).toEqual({ ok: true }));
  it("orçamento estranho mas não claro vai para a IA", () => expect(check("Torta especial da casa", "sweets", { mode: "quote", price: 4000 })).toEqual({ verdict: { ok: true }, doubtful: true }));
  it("item comum não gasta IA", () => expect(check("Café expresso", "food").doubtful).toBe(false));
});

describe("draftOf", () => {
  it("lê o que está no banco", () => {
    const d = draftOf({ name: " Pão ", description: null, price: 1800, priceType: "FIXED", measure: { unit: "kg", min: 100, step: 100 }, options: [] }, "food");
    expect(d).toMatchObject({ name: "Pão", description: "", mode: "measure", unit: "kg", price: 1800 });
  });
});

describe("textos que enganam: nenhum aviso claro", () => {
  const tricky: [string, ChargeTrade, Partial<ItemDraft>][] = [
    ["Vestido longo", "fashion", { description: "Pix: R$ 90,00\nCartão: R$ 100,00", price: 9000 }],
    ["Tênis", "fashion", { description: "À vista R$ 200,00 / Parcelado R$ 220,00", price: 20000 }],
    ["Bolsa", "fashion", { description: "Entrega grátis a partir de R$ 50,00", price: 5000 }],
    ["Bolsa de praia", "fashion", { description: "Entrega grátis a partir de R$ 80,00", price: 5000 }],
    ["Caneca lisa", "retail", { description: "Desconto a partir de 10 unidades", price: 2500 }],
    ["Copo", "retail", { description: "No atacado, a partir de 50 unidades, chame a loja", price: 900 }],
    ["Frango inteiro", "food", { description: "R$ 30,00 o kg, em média 1,5 kg", price: 4500 }],
    ["Salão para eventos", "other", { description: "Hora extra: R$ 100,00 a hora", price: 80000 }],
    ["Visita para orçamento", "install", { price: 0 }], ["Orçamento sem compromisso", "install", { price: 0 }], ["Avaliação", "health", { price: 0, description: "Orçamento na hora" }],
    ["Bolo decorado", "sweets", { price: 0, groups: [{ name: "Tamanho", max: 1, choices: ["1 kg", "2 kg"] }] }],
    ["Prato executivo", "food", { description: "Segunda R$ 20,00\nSexta R$ 25,00", price: 2000 }],
    ["Água mineral 500 ml", "food", { price: 300 }], ["Doce de leite 500 g", "food", {}], ["Camiseta personalizada", "fashion", { mode: "quote", price: 0 }],
    ["Massagem relaxante", "health", { description: "Sessão de 1 hora, com hora marcada" }], ["Corte infantil", "beauty", { description: "Atendemos por hora marcada" }],
    ["Pizza grande", "food", { description: "Borda recheada R$ 8,00\nExtra queijo R$ 5,00", price: 5000 }],
    ["Aluguel de mesa", "other", { description: "Retirada no dia da festa" }], ["Entrega de gás 13 kg", "retail", { price: 11000 }],
  ];
  it.each(tricky)("%s", (name, trade, over) => expect(check(name, trade, over).verdict).toEqual({ ok: true }));
  it("“a partir de” com o preço do próprio item continua claro", () => expect(wrong("Escova", "beauty", { description: "A partir de R$ 50,00", price: 5000 }).fix).toEqual({ mode: "from", price: 5000 }));
  it("preço por kg igual ao do item continua claro", () => expect(wrong("Costela assada", "food", { description: "R$ 70,00 o kg", price: 7000 }).fix).toMatchObject({ mode: "measure", unit: "kg", price: 7000 }));
});
