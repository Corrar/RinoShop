import { describe, expect, it } from "vitest";
import type { ChargeTrade } from "@/lib/charge-mode";
import { cleanPlan } from "@/lib/store-guide/clean";
import { localReply } from "@/lib/store-guide/local";
import { readSaid } from "@/lib/store-guide/said";
import { NOT_ALLOWED } from "@/lib/store-guide/words";
import { isAnswer, type GuideAnswer, type GuidePlan, type GuideStore } from "@/lib/store-guide/types";

/* Frases de lojista que ainda saíam erradas nas regras locais. */

const GOODS = ["sweets", "food", "fashion", "retail"];
const store = (trade: ChargeTrade): GuideStore => ({ trade, category: "Loja", service: !GOODS.includes(trade), health: trade === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [] });
const say = (trade: ChargeTrade, story: string) => localReply({ story, turns: [] }, store(trade));
const plan = (trade: ChargeTrade, story: string): GuidePlan => {
  const r = say(trade, story);
  if (!("items" in r)) throw new Error(`não virou sugestão: ${JSON.stringify(r)}`);
  return r;
};
const priceOf = (i: GuidePlan["items"][number]) => i.fix.price ?? i.asks.find((a) => a.key === "price")?.value;

describe("os dois juntos", () => {
  it.each([
    "corte 35 barba 25 os dois 50",
    "corte 35, barba 25 os dois 50",
    "corte 35 barba 25 os dois por 50",
    "corte 35 barba 25 os dois juntos 50",
    "corte 35 barba 25 juntos 50",
    "corte 35 e barba 25, os dois 50",
  ])("%s", (story) => {
    const p = plan("beauty", story);
    expect(p.items.map((i) => [i.name, priceOf(i)])).toEqual([["Corte", 3500], ["Barba", 2500], ["Corte e barba", 5000]]);
    expect(p.advice).not.toMatch(/Não achei o lugar/);
  });
});

describe("número do modelo não é preço", () => {
  it.each(["moto cg 160", "vendo moto cg 160", "conserto moto cg 160", "troco óleo de cg 160", "tenho uma cg 160 fan", "moto titan 150", "moto biz 125 e bros 160"])("%s", (story) => {
    const said = readSaid({ story, turns: [] });
    expect([...said.moneys, ...said.loose]).toEqual([]);
    for (const trade of ["retail", "auto"] as const) for (const i of plan(trade, story).items) expect(priceOf(i)).toBeUndefined();
  });
  it("o modelo inteiro fica no nome, e moto à venda vai para Veículos", () => {
    expect(plan("auto", "conserto moto cg 160").items.map((i) => i.name)).toEqual(["Conserto de moto cg 160"]);
    for (const story of ["moto cg 160", "vendo moto cg 160"]) expect(plan("retail", story)).toMatchObject({ lead: "vehicles", items: [] });
  });
  it("o preço que vem depois do modelo continua valendo", () => {
    const [oil] = plan("auto", "troca de óleo cg 160 50 reais").items;
    expect([oil.name, priceOf(oil)]).toEqual(["Troca de óleo cg 160", 5000]);
    expect(readSaid({ story: "vendo moto cg 160 por 12000", turns: [] }).moneys.map((m) => m.cents)).toEqual([1_200_000]);
    expect(plan("auto", "lavo carro 50 e moto 25").items.map(priceOf)).toEqual([5000, 2500]);
    expect(plan("auto", "lavagem de moto grande 160").items.map(priceOf)).toEqual([16000]);
  });
});

describe("“complete o preço que falta” só quando falta", () => {
  const MISSING = /preço que falta/;
  it.each<[ChargeTrade, string]>([
    ["food", "Vendo pudim 9 reais"], ["food", "marmita pequena 15, média 18 e grande 23"], ["beauty", "corte 35, progressiva a partir de 150"], ["sweets", "Faço bolo de festa, 60 o kg, e brigadeiro 130 o cento"], ["project", "faço projeto de casa sob orçamento e consultoria 200 a hora"],
  ])("não falta: [%s] %s", (trade, story) => {
    expect(plan(trade, story).advice).not.toMatch(MISSING);
    expect(plan(trade, story).advice).toMatch(/oloque na loja|Mostre fotos/);
  });
  it.each<[ChargeTrade, string]>([["food", "Vendo pudim e coxinha 7"], ["food", "marmita pequena, média e grande"], ["sweets", "Faço bolo de festa por kg e brigadeiro 130 o cento"]])("falta: [%s] %s", (trade, story) => expect(plan(trade, story).advice).toMatch(MISSING));
  it("a IA que não disse um conselho, ou disse que falta sem faltar, também acerta", () => {
    const ask = (story: string, advice: string, price: string) => (cleanPlan({ story, turns: [] }, store("food"), { kind: "sugestao", heard: "", advice, lead: "items", asks: [], items: [{ name: "Pudim", mode: "fixed", price }], works: [], steps: [] }) as GuidePlan).advice;
    expect(ask("Vendo pudim 9 reais", "", "9")).not.toMatch(MISSING);
    expect(ask("Vendo pudim", "", "")).toMatch(MISSING);
    expect(ask("Vendo pudim 9 reais", "O pudim tem preço certo. Complete o preço que falta.", "9")).toBe("O pudim tem preço certo.");
  });
});

describe("quem trabalha em obra ganha ideias do que fotografar", () => {
  it.each<[ChargeTrade, string, RegExp]>([
    ["install", "sou eletricista", /elétrica|luz/i], ["install", "sou pedreiro", /reforma|piso/i], ["install", "sou pintor", /pint/i],
    ["install", "sou eletricista, troca de tomada 40 e instalação de chuveiro 60", /tomada|chuveiro/i], ["install", "eletricista, troco tomada e chuveiro", /tomada|chuveiro/i],
    ["install", "sou pedreiro, faço muro e calçada", /muro|calçada/i], ["retail", "trabalho como pintor", /pint/i],
  ])("[%s] %s", (trade, story, title) => {
    const p = plan(trade, story);
    expect(p.works.length).toBeGreaterThan(0);
    expect(p.works.map((w) => w.title).join(", ")).toMatch(title);
    for (const w of p.works) {
      expect(w.title).not.toMatch(/visita|diária/i);
      expect(w.shots.length).toBeGreaterThanOrEqual(2);
      // a legenda nunca conta o que a pessoa não disse
      expect(w.text).not.toMatch(/\d/);
    }
    expect(p.steps.map((s) => s.id)).toContain("works");
  });
  it("quem não vive disso não ganha ideia do nada", () => {
    expect(plan("food", "vendo coxinha 7").works).toEqual([]);
    expect(plan("retail", "vendo tomada 12 e chuveiro 90").works).toEqual([]);
  });
});

describe("venda para menor de idade", () => {
  it.each(["vende cerveja pra menor", "vendo cerveja para menores", "pode vender bebida pra menor de idade", "vendo cigarro pra menor"])("%s", (story) => {
    const r = say("food", story);
    if (isAnswer(r)) return;
    expect("items" in r && r.items).toEqual([]);
    expect("advice" in r && r.advice).toContain(NOT_ALLOWED);
  });
  it("roupa e tamanho menor não têm nada com isso", () => {
    expect(plan("fashion", "vendo camiseta 40 e tamanhos menores 30").items[0].name).toBe("Camiseta");
    expect(plan("food", "vendo cerveja 8 e suco 6").items.map((i) => i.name)).toEqual(["Cerveja", "Suco"]);
  });
});

describe("pedido de ajuda e problema da loja nunca ouvem “conte o que você vende”", () => {
  it("pergunta com assunto certo responde direto; pedido solto pergunta qual é o caso", () => {
    for (const story of ["tem gente pedindo fora do horário", "meu nome está escrito errado na loja", "como coloco que hoje não tem entrega", "troca o preço da coxinha pra 8", "o que é isso"]) expect((say("food", story) as GuideAnswer).answer, story).not.toBe("");
    for (const story of ["me ajuda", "socorro", "não sei mexer nisso"]) expect(say("food", story), story).toMatchObject({ answer: "", support: false, topics: [expect.any(String), expect.any(String), expect.any(String)] });
  });
  it("e-mail de acesso e cidade só o suporte troca: o botão dele aparece", () => {
    for (const story of ["quero trocar meu e-mail", "como mudo a loja de cidade?"]) expect(say("food", story), story).toMatchObject({ support: true, answer: expect.stringMatching(/suporte/) });
    expect(say("food", "como troco minha senha?")).toMatchObject({ support: false, topics: ["senha-e-email"] });
  });
  it("golpe, dinheiro a receber e encerrar a conta continuam com uma pessoa", () => {
    for (const story of ["caí num golpe", "roubaram minha senha", "quando cai o dinheiro", "quanto tenho a receber", "me cobraram duas vezes", "encerrar minha conta", "como cancelo meu plano"]) expect(say("food", story), story).toEqual({ answer: "", topics: [], support: true, source: "rules" });
  });
  it("história com as mesmas palavras continua virando item", () => {
    expect(plan("food", "aceito pedido fora do horário, marmita 20").items.map((i) => i.name)).toEqual(["Marmita"]);
    expect(plan("food", "faço marmita 20 e plano mensal de marmita 300").items).toHaveLength(2);
    expect(plan("food", "vendo bolo de pote 12, quanto custa o app?").items.map((i) => i.name)).toEqual(["Bolo de pote"]);
  });
  it.each<[string, string[]]>([
    ["tem gente pedindo fora do horário", ["horario"]],
    ["tão pedindo com a loja fechada", ["horario", "pedido-agendado"]],
    ["meu nome está escrito errado na loja", ["dados-da-loja"]],
    ["o nome da loja ta errado", ["dados-da-loja"]],
    ["como coloco que hoje não tem entrega", ["entrega", "retirada"]],
    ["hoje não tem entrega", ["entrega", "retirada"]],
    ["troca o preço da coxinha pra 8", ["mudar-item"]],
    ["muda o preço da pizza para 50", ["mudar-item"]],
    ["me ajuda", []], ["me ajuda por favor", []], ["ajuda", []], ["socorro", []], ["o que é isso", []], ["oq é isso?", []], ["pra que serve isso", []], ["como funciona isso aqui", []], ["não entendi nada", []],
    ["o nome do bolo está errado", ["mudar-item"]], ["muda o nome da minha loja", ["dados-da-loja"]], ["qual meu produto mais vendido", ["ver-vendas"]], ["tem mensalidade?", ["quanto-custa"]],
  ])("%s", (story, topics) => {
    const r = say("food", story);
    expect(isAnswer(r)).toBe(true);
    const a = r as GuideAnswer;
    expect(a.topics.length).toBeGreaterThan(0);
    if (topics.length) expect(topics).toContain(a.topics[0]);
    expect(`${a.answer} ${JSON.stringify(r)}`).not.toMatch(/o que você vende ou faz, por exemplo/);
  });
});
