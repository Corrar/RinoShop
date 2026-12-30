/** Acompanhamento por mês no Assistente: 1, 3, 6 ou 12 meses, preço fechado, e nenhum número escrito some. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }) }));
import { itemStory } from "@/components/painel/guide/carry";
import { START, collectPicks, parseGuide, takePlan } from "@/components/painel/guide/guide-state";
import { ItemRow } from "@/components/painel/guide/item-row";
import { MONTHLY_ONCE, readMonthly } from "@/lib/monthly";
import { cleanPlan } from "@/lib/store-guide/clean";
import { localReply } from "@/lib/store-guide/local";
import { monthAnswer, takeMonths } from "@/lib/store-guide/months";
import { pickProduct, readPick } from "@/lib/store-guide/pick";
import { readSaid } from "@/lib/store-guide/said";
import type { GuideBefore, GuidePlan, GuideReply, GuideStore, GuideTalk } from "@/lib/store-guide/types";
import { PACKS, type PackId } from "@/lib/trade-packs";

const shop = (pack: PackId): GuideStore => ({ trade: PACKS[pack].kind, category: "Serviços", service: true, health: PACKS[pack].kind === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], pack });
const plan = (r: GuideReply | null): GuidePlan => {
  if (!r || !("items" in r)) throw new Error(JSON.stringify(r));
  return r;
};
const told = (pack: PackId, story: string) => plan(localReply({ story, turns: [] }, shop(pack)));
const beforeOf = (p: GuidePlan): GuideBefore => ({ lead: p.lead, items: p.items.map((i) => ({ name: i.name, description: i.description, section: i.section, fix: i.fix, minutes: i.minutes, leadDays: i.leadDays, returnDays: i.returnDays, monthly: i.monthly, on: !i.off })), works: [], steps: [] });
const changing = (p: GuidePlan, story: string, answer: string): GuideTalk => ({ story, turns: [{ question: "", answer }], before: beforeOf(p) });
const change = (pack: PackId, story: string, answer: string) => plan(localReply(changing(told(pack, story), story, answer), shop(pack)));
const money = (i: GuidePlan["items"][number]) => (i.monthly ? Object.fromEntries((i.fix.packs ?? []).map((p) => [p.units, p.price ?? null])) : (i.fix.price ?? null));
const seen = (p: GuidePlan) => p.items.map((i) => [i.name, money(i)]);
const text = (p: GuidePlan) => p.advice.replace(/\u00a0/g, " ");
const TWO = "acompanhamento 1 mês 250, 3 meses 600";
const asked = (p: GuidePlan) => p.asks.map((a) => [a.question, a.options].flat().map((x) => x.replace(/\u00a0/g, " ")));
/** tocou numa das respostas da pergunta de duração */
const tap = (pack: PackId, story: string, n: number) => {
  const [ask] = told(pack, story).asks;
  return plan(localReply({ story, turns: [{ question: ask.question, answer: ask.options[n] }] }, shop(pack)));
};

describe("contou por mês", () => {
  it.each<[PackId, string, unknown[]]>([
    ["nutri", "acompanhamento 3 meses 600", [["Acompanhamento", { 3: 60000 }]]],
    ["nutri", TWO, [["Acompanhamento", { 1: 25000, 3: 60000 }]]],
    ["nutri", "acompanhamento trimestral 600 e semestral 1100", [["Acompanhamento", { 3: 60000, 6: 110000 }]]],
    ["nutri", "3 meses de acompanhamento por 600", [["Acompanhamento", { 3: 60000 }]]],
    ["nutri", "acompanhamento 250 por mês", [["Acompanhamento", { 1: 25000 }]]],
    ["nutri", "consulta 180, retorno 80, acompanhamento 3 meses 600 e 6 meses 1000", [["Consulta", 18000], ["Retorno", 8000], ["Acompanhamento", { 3: 60000, 6: 100000 }]]],
    ["barbeiro", "corte 35, plano do mês 120", [["Corte", 3500], ["Plano do mês", { 1: 12000 }]]],
    ["fisio", "pilates 80 e pilates 3 meses 450", [["Pilates", 8000], ["Pilates por mês", { 3: 45000 }]]],
    ["personal", "treino 2x por semana 300 por mês e 3x por semana 400", [["Treino 2 vezes por semana", { 1: 30000 }], ["Treino 3 vezes por semana", { 1: 40000 }]]],
  ])("%s: %s", (pack, story, want) => expect(seen(told(pack, story))).toEqual(want));

  it("tempo que não é venda continua fora", () => {
    expect(seen(told("nutri", "atendo há 3 meses, consulta 200"))).toEqual([["Consulta", 20000]]);
    expect(takeMonths(readSaid({ story: "o retorno é em 3 meses e custa 80", turns: [] }).text).items).toEqual([]);
  });
  it("as consultas do mês viram número, e a frequência da semana fica escrita", () => {
    const a = told("nutri", "plano de 3 meses por 600 com 1 consulta por mês").items[0];
    expect([a.name, a.monthly]).toEqual(["Acompanhamento", { visits: 1 }]);
    const b = told("piscineiro", "manutenção 320 por mês, com uma visita por semana").items[0];
    expect([b.description, b.monthly]).toEqual(["Com 1 visita por semana.", { visits: null }]);
  });
  it("jeito de pagar não vira outro item", () => {
    const p = told("nutri", "acompanhamento 3 meses 600 ou 3x de 200, ou 500 à vista");
    expect(seen(p)).toEqual([["Acompanhamento", { 3: 60000 }]]);
    expect(p.items[0].description.replace(/\u00a0/g, " ")).toBe("Pode pagar em 3x de R$ 200,00 ou R$ 500,00 à vista.");
  });
  it("sem preço, a tela pergunta as durações; uma basta", () => {
    const [i] = told("nutri", "faço acompanhamento por mês").items;
    expect(i.asks.map((a) => [a.key, a.value ?? null])).toEqual([["pack:1", null], ["pack:3", null], ["pack:6", null]]);
    const got = readPick({ ...i, answers: { "pack:3": "600" } }, "health")!;
    expect(pickProduct(got, "health")).toMatchObject({ ok: true, data: { price: 60000, monthly: { visits: null } } });
    expect(pickProduct({ ...got, answers: {} }, "health").ok).toBe(false);
  });
  it.each([
    ["acompanhamento 2 meses 400", "R$ 400,00"],
    ["acompanhamento 3 meses 600, 450 e 80", "R$ 450,00"],
    ["acompanhamento 3 meses 600, 450 e 80", "R$ 80,00"],
    ["acompanhamento 3 meses 600 e 3 meses 700", "R$ 700,00"],
  ])("número sem lugar aparece no aviso: %s", (story, value) => expect(text(told("nutri", story))).toContain(value));
  it("aula com mensalidade continua curso, e loja de produto não muda", () => {
    expect(told("aulas", "aula de violão, mensalidade 200").items.some((i) => i.monthly)).toBe(false);
    const food: GuideStore = { ...shop("nutri"), trade: "food", service: false, health: false, pack: null };
    expect(plan(localReply({ story: "marmita fitness 300 por mês", turns: [] }, food)).items.some((i) => i.monthly)).toBe(false);
  });
  it("embaixo do item do cadastro, o preço de lá aparece no campo de 1 mês", () => {
    const p = told("nutri", `${itemStory({ name: "Acompanhamento", description: "", minutes: null, returns: null, price: "250" })}\n3 meses 600`);
    expect(p.items).toHaveLength(1);
    expect([p.items[0].monthly, p.items[0].asks.map((a) => [a.key, a.value]), money(p.items[0])]).toEqual([{ visits: null }, [["pack:1", 25000]], { 1: null, 3: 60000 }]);
  });
});

describe("o mesmo preço nunca serve para duas durações", () => {
  const EACH = ["Em Acompanhamento, são R$ 200,00 por mês ou pelos 3 meses?", "3 meses por R$ 600,00", "3 meses por R$ 200,00"];
  it.each(["Acompanhamento de 3 meses, 200 por mês", "acompanhamento 3 meses 200 por mês", "acompanhamento trimestral 200 mensais", "acompanhamento 200 por mês no plano de 3 meses", "acompanhamento 3 meses, mensalidade 200"])("%s: pergunta com o valor lido", (story) => {
    const p = told("nutri", story);
    expect([seen(p), asked(p)]).toEqual([[["Acompanhamento", { 3: null }]], [EACH]]);
    expect(seen(tap("nutri", story, 0))).toEqual([["Acompanhamento", { 3: 60000 }]]);
    expect(seen(tap("nutri", story, 1))).toEqual([["Acompanhamento", { 3: 20000 }]]);
    expect(tap("nutri", story, 0).asks).toEqual([]);
  });
  it("cada preço com o seu dono continua sem pergunta", () => {
    for (const [story, want] of [["acompanhamento 250 por mês, 3 meses 600", { 1: 25000, 3: 60000 }], ["acompanhamento por mês, 3 meses 600", { 3: 60000 }], ["acompanhamento 600 3 meses, 1000 6 meses", { 3: 60000, 6: 100000 }]] as const) {
      const p = told("nutri", story);
      expect([seen(p), p.asks]).toEqual([[["Acompanhamento", want]], []]);
    }
  });
  it("na resposta escrita com as palavras dela também", () => {
    const question = EACH[0];
    expect(monthAnswer({ question, answer: "é por mês" })?.prices).toEqual({ 3: 60000 });
    expect(monthAnswer({ question, answer: "pelos três" })?.prices).toEqual({ 3: 20000 });
    expect(monthAnswer({ question, answer: "3 meses 550" })?.prices).toEqual({ 3: 55000 });
    expect(monthAnswer({ question, answer: "não sei" })).toBeNull();
  });
});

describe("lista de durações e lista de preços", () => {
  it.each([
    "acompanhamento 1, 3 e 6 meses por 250, 600 e 1000",
    "acompanhamento de 1 mês, 3 meses e 6 meses: 250, 600 e 1000",
    "acompanhamento mensal, trimestral e semestral por 250, 600 e 1000",
    "acompanhamento por 250, 600 e 1000 para 1, 3 e 6 meses",
  ])("%s: do mesmo tamanho, casa pela ordem", (story) => expect(seen(told("nutri", story))).toEqual([["Acompanhamento", { 1: 25000, 3: 60000, 6: 100000 }]]));
  it("o nome com plano fica inteiro, e nada vira R$ 1,00", () => expect(seen(told("nutri", "plano fit 1, 3 e 6 meses por 250, 600 e 1000"))).toEqual([["Plano fit", { 1: 25000, 3: 60000, 6: 100000 }]]));
  it("de tamanhos diferentes, nenhum valor é escolhido: cada um é perguntado", () => {
    const p = told("nutri", "acompanhamento 1, 3 e 6 meses por 250 e 600");
    expect(seen(p)).toEqual([["Acompanhamento", { 1: null, 3: null, 6: null }]]);
    expect(asked(p)).toEqual([
      ["Em Acompanhamento, R$ 250,00 é de qual duração?", "1 mês por R$ 250,00", "3 meses por R$ 250,00", "6 meses por R$ 250,00"],
      ["Em Acompanhamento, R$ 600,00 é de qual duração?", "1 mês por R$ 600,00", "3 meses por R$ 600,00", "6 meses por R$ 600,00"],
    ]);
    expect(seen(tap("nutri", "acompanhamento 1, 3 e 6 meses por 250 e 600", 1))).toEqual([["Acompanhamento", { 1: null, 3: 25000, 6: null }]]);
  });
  it.each<[string, unknown[], string[]]>([
    ["acompanhamento 1 mês, 3 meses 600, 6 meses 1000", [["Acompanhamento", { 1: null, 3: null, 6: 100000 }]], ["Em Acompanhamento, R$ 600,00 é de qual duração?", "1 mês por R$ 600,00", "3 meses por R$ 600,00"]],
    ["acompanhamento 3 meses 600 ou 650", [["Acompanhamento", { 3: null }]], ["Em Acompanhamento, 3 meses custam R$ 600,00 ou R$ 650,00?", "3 meses por R$ 600,00", "3 meses por R$ 650,00"]],
    ["acompanhamento 3 meses de 750 por 600", [["Acompanhamento", { 3: null }]], ["Em Acompanhamento, 3 meses custam R$ 750,00 ou R$ 600,00?", "3 meses por R$ 750,00", "3 meses por R$ 600,00"]],
  ])("%s: os dois valores na pergunta", (story, items, ask) => {
    const p = told("nutri", story);
    expect([seen(p), asked(p)]).toEqual([items, [ask]]);
  });
  it.each<[string, unknown[]]>([
    ["acompanhamento 1 ano 2000", [["Acompanhamento", { 12: 200000 }]]],
    ["acompanhamento de 90 dias 600", [["Acompanhamento", { 3: 60000 }]]],
    ["acompanhamento de três meses por seiscentos", [["Acompanhamento", { 3: 60000 }]]],
    ["plano trimestral 600 à vista ou 3x de 220", [["Acompanhamento", { 3: 60000 }]]],
    ["consulta 180 e acompanhamento 3 meses", [["Consulta", 18000], ["Acompanhamento", { 3: null }]]],
    ["coloca pacote emagrecimento 1 mês 250, 3 meses 600", [["Pacote emagrecimento", { 1: 25000, 3: 60000 }]]],
    ["pacote de emagrecimento 3 meses 600", [["Emagrecimento", { 3: 60000 }]]],
  ])("%s", (story, want) => expect(seen(told("nutri", story))).toEqual(want));
  it.each(["acompanhamento 3 meses 3x de 200", "acompanhamento 3 meses a partir de 600"])("%s: o total aparece para ela conferir", (story) => {
    const [i] = told("nutri", story).items;
    expect(i.asks.map((a) => [a.key, a.value])).toEqual([["pack:3", 60000]]);
  });
});

describe("mudança na sugestão", () => {
  it.each<[string, string, unknown[]]>([
    [TWO, "o de 3 meses agora é 650", [["Acompanhamento", { 1: 25000, 3: 65000 }]]],
    [TWO, "coloca 6 meses 1000", [["Acompanhamento", { 1: 25000, 3: 60000, 6: 100000 }]]],
    [TWO, "tira o de 1 mês", [["Acompanhamento", { 3: 60000 }]]],
    [`consulta 180. ${TWO}`, "acompanhamento 3 meses 650, consulta 200", [["Consulta", 20000], ["Acompanhamento", { 1: 25000, 3: 65000 }]]],
    [`consulta 180. ${TWO}`, "tira o acompanhamento", [["Consulta", 18000]]],
    ["consulta 200", "coloca acompanhamento 3 meses 600", [["Consulta", 20000], ["Acompanhamento", { 3: 60000 }]]],
  ])("%s + %s", (story, answer, want) => expect(seen(change("nutri", story, answer))).toEqual(want));
  it.each<[string, string, string[]]>([
    ["acompanhamento 6 meses 1000", "acompanhamento 6 meses 200 por mês", ["Em Acompanhamento, são R$ 200,00 por mês ou pelos 6 meses?", "6 meses por R$ 1.200,00", "6 meses por R$ 200,00"]],
    ["acompanhamento 6 meses 1000", "3 meses 600 ou 650", ["Em Acompanhamento, 3 meses custam R$ 600,00 ou R$ 650,00?", "3 meses por R$ 600,00", "3 meses por R$ 650,00"]],
  ])("%s + %s: pergunta, e o toque muda", (story, answer, want) => {
    const p = change("nutri", story, answer);
    expect([money(p.items[0]), asked(p)]).toEqual([{ 6: 100000 }, [want]]);
    const months = Number(want[1].split(" ")[0]);
    const next = plan(localReply({ story, turns: [{ question: "", answer }, { question: p.asks[0].question, answer: p.asks[0].options[0] }], before: beforeOf(p) }, shop("nutri")));
    expect(money(next.items[0])).toEqual({ 6: 100000, [months]: months === 6 ? 120000 : 60000 });
    expect(next.asks).toEqual([]);
  });
  it("as duas listas na mudança casam pela ordem", () => expect(seen(change("nutri", "acompanhamento 6 meses 900", "1, 3 e 6 meses por 250, 600 e 1000"))).toEqual([["Acompanhamento", { 1: 25000, 3: 60000, 6: 100000 }]]));
  it("aumento de uma duração não vira o preço dela", () => {
    const p = change("nutri", `consulta 180. ${TWO}`, "aumenta o acompanhamento de 3 meses em 50");
    expect(seen(p)).toEqual([["Consulta", 18000], ["Acompanhamento", { 1: 25000, 3: 60000 }]]);
    expect(p.advice).toContain("Escreva o preço novo de cada duração");
  });
});

describe("com a IA", () => {
  const row = (name: string, mode: string, over: object = {}) => ({ name, description: "", section: "", why: "O cliente escolhe a duração.", mode, unit: "", price: "", packs: [], choices: null, minutes: 0, leadDays: 0, ...over });
  const raw = (items: object[]) => ({ possible: true, message: "", heard: "Entendi o seu caso.", lead: "items", advice: "Confira.", service: "", asks: [], items, works: [], steps: [], orders: [] });
  const pack = (units: number, price: string) => ({ name: units === 1 ? "1 mês" : `${units} meses`, units, price });
  const ai = (story: string, items: object[]) => plan(cleanPlan({ story, turns: [] }, shop("nutri"), raw(items)));

  it("lê as durações com o preço escrito", () => {
    const p = ai(TWO, [row("Acompanhamento", "qty", { packs: [pack(1, "250"), pack(3, "600")] })]);
    expect([seen(p), p.items[0].monthly, p.items[0].asks]).toEqual([[["Acompanhamento", { 1: 25000, 3: 60000 }]], { visits: null }, []]);
  });
  it("preço trocado ou inventado não passa, e a duração esquecida entra", () => {
    expect(seen(ai(TWO, [row("Acompanhamento", "qty", { packs: [pack(1, "600"), pack(3, "999")] })]))).toEqual([["Acompanhamento", { 1: 25000, 3: 60000 }]]);
    const [i] = ai("acompanhamento por mês", [row("Acompanhamento", "qty", { packs: [pack(3, "600")] })]).items;
    expect([money(i), i.asks.every((a) => a.value == null)]).toEqual([{ 3: null }, true]);
  });
  it("o que a IA deixou de fora entra pelas regras", () =>
    expect(seen(ai("consulta 180 e acompanhamento 3 meses 600", [row("Consulta", "fixed", { price: "180" })]))).toEqual([["Consulta", 18000], ["Acompanhamento", { 3: 60000 }]]));
  it("a leitura dela vale quando a regra ficou em dúvida, e ela confere", () => {
    const p = ai("Acompanhamento de 3 meses, 200 por mês", [row("Acompanhamento", "qty", { packs: [pack(3, "600")] })]);
    expect([p.items[0].asks.map((a) => [a.key, a.value]), asked(p).map((a) => a[0])]).toEqual([[["pack:3", 60000]], ["Em Acompanhamento, são R$ 200,00 por mês ou pelos 3 meses?"]]);
    const q = ai("acompanhamento 1, 3 e 6 meses por 250 e 1000", [row("Acompanhamento", "qty", { packs: [pack(1, "250"), pack(3, ""), pack(6, "1000")] })]);
    expect(q.items[0].asks.map((a) => [a.key, a.value ?? null])).toEqual([["pack:1", 25000], ["pack:3", null], ["pack:6", 100000]]);
  });
  it.each(["acompanhamento 1, 3 e 6 meses por 250, 600 e 1000", "acompanhamento de 1 mês, 3 meses e 6 meses: 250, 600 e 1000"])("lista com lista: %s", (story) =>
    expect(seen(ai(story, [row("Acompanhamento", "qty", { packs: [pack(1, "250"), pack(3, "600"), pack(6, "1000")] })]))).toEqual([["Acompanhamento", { 1: 25000, 3: 60000, 6: 100000 }]]));
  it("a resposta à pergunta de duração vale com a IA também", () => {
    const story = "consulta 180, acompanhamento 3 meses 200 por mês";
    const [ask] = told("nutri", story).asks;
    const talk: GuideTalk = { story, turns: [{ question: ask.question, answer: ask.options[0] }] };
    const p = plan(cleanPlan(talk, shop("nutri"), raw([row("Consulta", "fixed", { price: "180" }), row("Acompanhamento", "qty", { packs: [pack(3, "200")] })])));
    expect([seen(p), p.asks]).toEqual([[["Consulta", 18000], ["Acompanhamento", { 3: 60000 }]], []]);
  });
  it("duas frequências são dois itens, cada um com o seu preço", () => {
    const story = "treino 2x por semana 300 por mês e 3x por semana 400";
    const items = [row("Treino 2x por semana", "qty", { packs: [pack(1, "300")] }), row("Treino 3x por semana", "qty", { packs: [pack(1, "400")] })];
    expect(seen(plan(cleanPlan({ story, turns: [] }, shop("personal"), raw(items))))).toEqual([["Treino 2x por semana", { 1: 30000 }], ["Treino 3x por semana", { 1: 40000 }]]);
    expect(seen(plan(cleanPlan({ story, turns: [] }, shop("personal"), raw(items.slice(1)))))).toEqual([["Treino 3x por semana", { 1: 40000 }], ["Treino 2 vezes por semana", { 1: 30000 }]]);
  });
  it("com dois parecidos e sem certeza, vale o preço da IA, para conferir", () => {
    const story = "treino online 3 meses 500 e treino presencial 3 meses 900";
    const p = plan(cleanPlan({ story, turns: [] }, shop("personal"), raw([row("Treino a distância", "qty", { packs: [pack(3, "500")] }), row("Treino presencial", "qty", { packs: [pack(3, "900")] })])));
    expect(p.items[1].fix.packs?.[0].price).toBe(90000);
    expect(p.items[0].asks.map((a) => a.value)).toEqual([50000]);
  });
  it("o mesmo valor em dois itens não esconde o que a IA esqueceu", () =>
    expect(seen(ai("consulta 600 e acompanhamento 3 meses 600", [row("Consulta", "fixed", { price: "600" })]))).toEqual([["Consulta", 60000], ["Acompanhamento", { 3: 60000 }]]));
  it("duração que não existe é dita com o valor", () => {
    const p = ai("acompanhamento 2 meses 400", [row("Acompanhamento", "qty", { packs: [pack(2, "400")] })]);
    expect(text(p)).toContain("2 meses por R$ 400,00");
    expect(p.items[0].fix.packs?.every((x) => [1, 3, 6, 12].includes(x.units))).toBe(true);
  });
  it("na mudança, vale o pedido novo e o resto fica", () => {
    const first = told("nutri", TWO);
    const p = plan(cleanPlan(changing(first, TWO, "o de 3 meses agora é 650"), shop("nutri"), raw([row("Acompanhamento", "qty", { packs: [pack(1, "250"), pack(3, "650")] })])));
    expect(seen(p)).toEqual([["Acompanhamento", { 1: 25000, 3: 65000 }]]);
  });
  it("pacote de sessões continua por quantidade", () => {
    const [i] = ai("pacote 10 sessões 800", [row("Sessão", "qty", { packs: [{ name: "10 sessões", units: 10, price: "800" }] })]).items;
    expect([i.monthly ?? null, i.fix.packs]).toEqual([null, [{ name: "10 sessões", units: 10, price: 80000 }]]);
  });
});

describe("tela e gravação", () => {
  const p = told("nutri", `${TWO}, com 1 consulta por mês`);
  const s = takePlan(START, { story: TWO, turns: [] }, p);
  const html = renderToStaticMarkup(createElement(ItemRow, { item: p.items[0], edit: s.edits[p.items[0].id], trade: "health", errors: {}, onEdit: () => {} })).replace(/&nbsp;|\u00a0/g, " ");
  it("mostra as durações e que nada se repete", () => {
    for (const x of ["Durações", "1 mês", "3 meses", "R$ 600,00", MONTHLY_ONCE]) expect(html).toContain(x);
    expect(html).not.toMatch(/Quantidades|mensalidade|assinatura/i);
  });
  it("o item vai para a loja como por mês, com o preço fechado", () => {
    const got = collectPicks(s);
    if (!got.ok) throw new Error(JSON.stringify(got));
    const made = pickProduct(readPick(JSON.parse(JSON.stringify(got.picks[0])), "health")!, "health");
    if (!made.ok) throw new Error(JSON.stringify(made.errors));
    expect([made.data.monthly, made.data.price]).toEqual([{ visits: 1 }, 25000]);
    expect(readMonthly({ price: made.data.price, options: made.data.options, monthly: made.data.monthly })).not.toBeNull();
  });
  it("volta da aba guardada ainda por mês; dado estranho não passa", () => {
    const saved = (monthly: unknown) => JSON.stringify({ ...s, plan: { ...p, items: [{ ...p.items[0], monthly }] } });
    const open = (raw: string) => parseGuide(raw).plan?.items[0]?.monthly ?? null;
    expect([open(saved({ visits: 1 })), open(saved({ visits: 900 })), open(saved("x"))]).toEqual([{ visits: 1 }, { visits: null }, null]);
  });
  it("loja de produto nunca recebe item por mês", () => expect(readPick({ ...p.items[0], answers: {} }, "food")?.monthly ?? null).toBeNull());
});
