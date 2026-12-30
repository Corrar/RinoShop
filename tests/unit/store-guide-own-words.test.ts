/** Preço, tempo, nome e tamanho que a pessoa escreveu nunca somem nem são trocados pela lista pronta. As frases são as da conferência, mais as vizinhas. */
import { describe, expect, it } from "vitest";
import { chargeStory, itemStory } from "@/components/painel/guide/carry";
import { emptyCharge, type ChargeForm } from "@/components/painel/charge/form";
import type { ChargeTrade } from "@/lib/charge-mode";
import { cleanPlan } from "@/lib/store-guide/clean";
import { localReply } from "@/lib/store-guide/local";
import { isAnswer, type GuideItem, type GuidePlan, type GuideReply, type GuideStore } from "@/lib/store-guide/types";
import { PACKS, type PackId } from "@/lib/trade-packs";

const shop = (pack: PackId | null, over: Partial<GuideStore> = {}): GuideStore => {
  const trade: ChargeTrade = pack ? PACKS[pack].kind : "other";
  return { trade, category: "Serviços", service: true, health: trade === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], pack, ...over };
};
const goods = (trade: ChargeTrade) => shop(null, { trade, category: "Loja", service: false });
const plan = (r: GuideReply | null): GuidePlan => {
  if (!r || !("items" in r)) throw new Error(JSON.stringify(r));
  return r;
};
const reply = (story: string, s: GuideStore) => localReply({ story, turns: [] }, s);
/** conta a história e depois escreve em "Mudar alguma coisa" */
function chat(s: GuideStore, story: string, ...more: string[]): GuidePlan {
  let p = plan(reply(story, s));
  more.forEach((_, n) => {
    const before = { lead: p.lead, items: p.items.map((i) => ({ name: i.name, description: i.description, section: i.section, fix: i.fix, minutes: i.minutes, leadDays: i.leadDays, returnDays: i.returnDays, common: i.common, on: !i.off })), works: p.works.map((w) => w.title), steps: p.steps.map((x) => x.id) };
    p = plan(localReply({ story, turns: more.slice(0, n + 1).map((answer) => ({ question: "", answer })), before }, s));
  });
  return p;
}
const look = (p: GuidePlan) => p.items.map((i) => [i.name, i.fix.mode, i.fix.price ?? 0, i.minutes]);
const sizes = (i: GuideItem) => i.fix.flavors?.items.map((x) => [x.name, x.price]);

describe("preço seguido do tempo", () => {
  it.each([
    ["aulas", "aula de violão 70 de 45 minutos", "Aula de violão", 7000, 45],
    ["idiomas", "aula de inglês 80 45 minutos", "Aula de inglês", 8000, 45],
    ["massagem", "massagem 80 de 1 hora", "Massagem", 8000, 60],
    ["massagem", "massagem 80 de meia hora", "Massagem", 8000, 30],
    ["unhas", "unha 80 de 45 minutos", "Unha", 8000, 45],
    ["cabelo", "cabelo 80 de 1 hora", "Cabelo", 8000, 60],
    ["personal", "personal 80 de 1 hora", "Personal", 8000, 60],
    ["depilacao", "depilação 60 de 30 minutos", "Depilação", 6000, 30],
    ["barbeiro", "barba 30 em 30 minutos", "Barba", 3000, 30],
    ["aulas", "aula de violão 70/45min", "Aula de violão", 7000, 45],
    ["aulas", "aula de violão - 70 - 45 min", "Aula de violão", 7000, 45],
    ["aulas", "aula de violão 70 (45 min)", "Aula de violão", 7000, 45],
  ] as [PackId, string, string, number, number][])("%s: %s", (pack, story, name, price, minutes) => {
    expect(look(plan(reply(story, shop(pack))))).toEqual([[name, "fixed", price, minutes]]);
  });

  it("o tempo sozinho também não vira a lista pronta", () => {
    expect(look(plan(reply("unha 45 minutos", shop("unhas"))))).toEqual([["Unha", "fixed", 0, 45]]);
    expect(look(plan(reply("faço massagem de 1 hora", shop("massagem"))))).toEqual([["Massagem", "fixed", 0, 60]]);
  });
  it.each(["massagem de 30 40 minutos", "massagem leva de 40 60 minutos"])("faixa de tempo não é preço: %s", (story) => {
    expect(plan(reply(story, shop("massagem"))).items.map((i) => i.fix.price ?? 0)).toEqual([0]);
  });
  it("medida e entrega continuam como eram", () => {
    expect(plan(reply("pizza 45 cm 30 minutos", goods("food"))).items[0].fix.price).toBeUndefined();
    expect(plan(reply("marmita 20, entrego em 40 min", goods("food"))).items).toMatchObject([{ name: "Marmita", fix: { price: 2000 } }]);
  });
  it("banho e tosa por um preço só é um serviço só", () => {
    expect(look(plan(reply("banho e tosa 90 de 1h30", shop("banho-tosa"))))).toEqual([["Banho e tosa", "fixed", 9000, 90]]);
  });
  it("pediu a lista e disse um preço: o preço fica", () => {
    expect(look(plan(reply("Monta minha lista. Meu corte é 40", shop("barbeiro"))))).toEqual([["Corte", "fixed", 4000, 30]]);
  });
  it("quem só diz o ofício continua com a lista pronta", () => {
    for (const [pack, story] of [["unhas", "faço unha"], ["cabelo", "cabelo"], ["aulas", "dou aula"], ["fisio", "fisioterapia"]] as [PackId, string][]) expect(plan(reply(story, shop(pack))).items.length, story).toBeGreaterThan(2);
  });
});

describe("advogado: a regra do preço é do atendimento, e não do que ele vende", () => {
  const s = shop("advogado");
  it.each([
    ["vendo livro 60", [["Livro", 6000]]],
    ["vendo ebook 39", [["Ebook", 3900]]],
    ["vendo camiseta 50", [["Camiseta", 5000]]],
    ["vendo livro de direito 80 e caneca 40", [["Livro de direito", 8000], ["Caneca", 4000]]],
  ] as [string, [string, number][]][])("%s", (story, want) => {
    const p = plan(reply(story, s));
    expect(p.items.map((i) => [i.name, i.fix.price])).toEqual(want);
    expect(p.advice).not.toContain("OAB");
  });
  it("consulta continua sob orçamento, com o aviso", () => {
    const p = plan(reply("consulta 300 e vendo livro 60", s));
    expect(p.items.map((i) => [i.name, i.fix.mode, i.fix.price ?? 0])).toEqual([["Consulta", "quote", 0], ["Livro", "fixed", 6000]]);
    expect(p.advice).toContain("OAB");
  });
  it("com a lista começada, o produto novo entra com o preço", () => {
    expect(chat(s, "consulta 300", "também vendo caneca 20").items.map((i) => [i.name, i.fix.mode, i.fix.price ?? 0])).toEqual([["Consulta", "quote", 0], ["Caneca", "fixed", 2000]]);
  });
  it("com a IA ligada também", () => {
    const row = (name: string, price: string) => ({ name, description: "", section: "", why: "", mode: "fixed", unit: "", price, packs: [], choices: null, minutes: 0, leadDays: 0 });
    const raw = { possible: true, message: "", heard: "", lead: "items", advice: "", service: "", asks: [], items: [row("Consulta", "300"), row("Livro", "60")], works: [], steps: [] };
    const p = plan(cleanPlan({ story: "consulta 300 e vendo livro 60", turns: [] }, s, raw));
    expect(p.items.map((i) => [i.name, i.fix.mode, i.fix.price ?? 0])).toEqual([["Consulta", "quote", 0], ["Livro", "fixed", 6000]]);
  });
});

describe("Explicar o meu caso: o que ela escreve embaixo", () => {
  const from = (name: string, price: string, minutes: number | null = null) => itemStory({ name, description: "", minutes, returns: null, price });
  const corte = (extra: string) => reply(`${from("Corte", "50", 30)}\n${extra}`, shop("barbeiro"));
  it.each(["P 40 M 50 G 60", "P é 40, M é 50 e G é 60", "quero por tamanho: P 40, M 50 e G 60"])("tamanhos com preço: %s", (extra) => {
    const { items } = plan(corte(extra));
    expect(items).toMatchObject([{ name: "Corte", minutes: 30, asks: [] }]);
    expect(sizes(items[0])).toEqual([["P", 4000], ["M", 5000], ["G", 6000]]);
  });
  it("tamanho por extenso, e nas outras lojas", () => {
    expect(sizes(plan(corte("pequeno 40, médio 50 e grande 60")).items[0])).toEqual([["Pequeno", 4000], ["Médio", 5000], ["Grande", 6000]]);
    const marmita = plan(reply(`${from("Marmita", "20")}\nP 18 M 22 G 25`, goods("food")));
    expect(sizes(marmita.items[0])).toEqual([["P", 1800], ["M", 2200], ["G", 2500]]);
    expect(marmita.advice).not.toContain("Não achei o lugar");
    expect(sizes(plan(reply(`${from("Banho", "50", 60)}\nP 40, M 50 e G 70`, shop("banho-tosa"))).items[0])).toEqual([["P", 4000], ["M", 5000], ["G", 7000]]);
    expect(sizes(plan(reply(`${from("Vestido", "100")}\nP 100, M 120 e G 140`, goods("fashion"))).items[0])).toEqual([["P", 10_000], ["M", 12_000], ["G", 14_000]]);
  });
  it.each([["agora é 60", 6000], ["quero mudar o preço para 60", 6000], ["de 50 para 60", 6000], ["vou cobrar 45 reais", 4500]] as [string, number][])("o preço novo entra: %s", (extra, price) => {
    const p = plan(corte(extra));
    expect(look(p)).toEqual([["Corte", "fixed", price, 30]]);
    expect(p.advice).not.toContain("Não achei o lugar");
  });
  it.each([["no sábado custa 60", "60,00"], ["para criança 30", "30,00"], ["P 40", "40,00"]])("preço de outra coisa não toma o lugar do dela, e é dito: %s", (extra, said) => {
    const p = plan(corte(extra));
    expect(look(p)).toEqual([["Corte", "fixed", 5000, 30]]);
    expect(p.advice).toContain(said);
  });
  it("a taxa de entrega não vira o preço", () => {
    expect(look(plan(corte("entrega 10 reais")))).toEqual([["Corte", "fixed", 5000, 30]]);
  });
  it.each(["Não sei como cobrar", "qual o melhor jeito de cobrar isso?", "não sei quanto cobrar", "não sei se cobro por hora ou preço fechado", "me ajuda"])("a dúvida sem resposta certa devolve o item: %s", (extra) => {
    expect(look(plan(corte(extra)))).toEqual([["Corte", "fixed", 5000, 30]]);
  });
  it.each(["sob orçamento", "não quero mostrar o preço", "sem mostrar o preço"])("vira o jeito de cobrar: %s", (extra) => {
    const p = plan(corte(extra));
    expect(look(p)).toEqual([["Corte", "quote", 0, 30]]);
    expect(p.items[0].asks).toEqual([]);
    expect(p.advice).toContain("50,00");
  });
  it("o valor de partida que o aviso ensina funciona", () => {
    expect(look(chat(shop("barbeiro"), `${from("Corte", "50", 30)}\nsob orçamento`, "a partir de R$ 50,00"))).toEqual([["Corte", "from", 5000, 30]]);
  });
  it("sob orçamento continua sob orçamento quando ela muda outra coisa", () => {
    expect(chat(shop("barbeiro"), `${from("Corte", "50", 30)}\nsob orçamento`, "coloca barba 25").items.map((i) => [i.name, i.fix.mode])).toEqual([["Corte", "quote"], ["Barba", "fixed"]]);
  });
  it("pergunta com resposta certa ainda é respondida", () => {
    const r = corte("como coloco foto?");
    expect(isAnswer(r) && r.topics).toContain("foto-ajustar");
  });
});

describe("item novo com a lista na tela", () => {
  it.each([
    ["aula de violão 70 e aula de canto 80", "coloca aula de piano", ["Aula de violão", "Aula de canto", "Aula de piano"]],
    ["aula de violão 70", "adiciona aula de canto", ["Aula de violão", "Aula de canto"]],
  ])("%s, depois %s", (story, more, names) => {
    expect(chat(shop("aulas"), story, more).items.map((i) => i.name)).toEqual(names);
  });
  it("o nome do ofício também entra como ela escreveu", () => {
    expect(chat(shop("massagem"), "drenagem 90", "coloca massagem").items.map((i) => i.name)).toEqual(["Drenagem", "Massagem"]);
  });
  it("com um item só, o número sozinho é o preço dele", () => {
    expect(chat(shop("barbeiro"), "corte 40", "agora é 60").items.map((i) => [i.name, i.fix.price])).toEqual([["Corte", 6000]]);
  });
});

describe("não aparece onde?", () => {
  it.each([
    ["nutri", "as consultas não aparecem na agenda", "agenda"],
    ["cabelo", "os itens não aparecem na comanda", "impressora"],
    ["cabelo", "os itens não aparecem no pedido impresso", "impressora"],
    ["barbeiro", "os serviços não aparecem na promoção", "promocao"],
    ["barbeiro", "meus serviços não aparecem para importar", "cardapio-inteiro"],
    ["nutri", "meus serviços não aparecem na loja", "loja-nao-aparece"],
    ["nutri", "meus serviços sumiram", "loja-nao-aparece"],
  ] as [PackId, string, string][])("%s: %s", (pack, story, topic) => {
    const r = reply(story, shop(pack));
    expect(isAnswer(r) && r.topics[0]).toBe(topic);
  });
});

describe("o cadastro manda o jeito de cobrar junto", () => {
  const charge = (over: Partial<ChargeForm["fixed"]>, quote: Partial<ChargeForm["quote"]> = {}) => {
    const f = emptyCharge("beauty", "fixed");
    return { fixed: { ...f.fixed, ...over }, quote: { ...f.quote, ...quote } };
  };
  const row = (name: string, price: string) => ({ id: name, name, price });
  const send = (name: string, ...way: Parameters<typeof chargeStory>) => plan(reply(`${itemStory({ name, description: "", minutes: null, returns: null, ...chargeStory(...way) })}\n`, shop("cabelo"))).items.map((i) => [i.name, i.fix.mode, i.fix.price ?? 0, i.asks.length]);
  it("a partir de, sob orçamento e fixo", () => {
    expect(send("Escova progressiva", "from", charge({ price: "200" }))).toEqual([["Escova progressiva", "from", 20_000, 0]]);
    expect(send("Mega hair", "quote", charge({}))).toEqual([["Mega hair", "quote", 0, 0]]);
    expect(send("Corte", "quote", charge({}))).toEqual([["Corte", "quote", 0, 0]]);
    expect(send("Corte", "fixed", charge({ price: "50" }))).toEqual([["Corte", "fixed", 5000, 0]]);
    expect(send("Mega hair", "quote", charge({}, { on: true, price: "800" }))).toEqual([["Mega hair", "from", 80_000, 0]]);
  });
  it("um preço para cada opção: vai o menor", () => {
    const rows = [row("Longo", "300"), row("Curto", "1.200,00"), row("Médio", "250"), row("Franja", "")];
    expect(chargeStory("from", charge({ on: true, rows }))).toEqual({ mode: "from", price: "250" });
    expect(chargeStory("fixed", charge({ on: true, rows }))).toEqual({ mode: "from", price: "250" });
    expect(chargeStory("fixed", charge({ on: true, rows: [row("Curto", "")] }))).toEqual({ mode: "fixed", price: "" });
  });
  it("sem jeito escolhido, ou curso, não inventa", () => {
    for (const mode of [null, "course", "qty", "measure"] as const) expect(chargeStory(mode, charge({ price: "50" }))).toEqual({ price: "" });
  });
});
