/** O que a visita às telas do Assistente mostrou, com as frases que a pessoa escreveu. Lojas inventadas, sem IA. */
import { describe, expect, it, vi } from "vitest";
import { cleanPlan } from "@/lib/store-guide/clean";
import { DEED_KEEP } from "@/lib/store-guide/deeds/check";
import { readDeeds } from "@/lib/store-guide/deeds/read";
import type { DeedAsk, DeedPlace, DeedRead } from "@/lib/store-guide/deeds/types";
import { handleGuide } from "@/lib/store-guide/handle";
import { knownItems, makeItem } from "@/lib/store-guide/item";
import { localReply } from "@/lib/store-guide/local";
import type { GuideAnswer, GuidePlan, GuideReply, GuideStore, GuideTalk } from "@/lib/store-guide/types";
import { barbeiro, brief, doces, item, nutri, place } from "./deeds-kit";

vi.mock("server-only", () => ({}));

const goods = { serves: false, agenda: false, timed: false };
const mercado = place([item("Arroz 5 kg", 28.9), item("Leite 1 l", 5.49), item("Café 500 g", 17.9), item("Óleo 900 ml", 7.49)], goods);
const bolos = place([item("Bolo de cenoura", 40), item("Bolo de chocolate", 45), item("Coxinha", 7), item("Torta de limão", 70)], goods);
const vazia = place([], goods);
const KIND = {
  nutri: { trade: "health", category: "Saúde", pack: "nutri", service: true, health: true, discreet: true, clients: true, month: { course: false, monthly: true } },
  barbeiro: { trade: "beauty", category: "Beleza", pack: "barbeiro", service: true, health: false },
  mercado: { trade: "retail", category: "Mercado", service: false, health: false },
  doces: { trade: "sweets", category: "Doces", service: false, health: false },
} as const;
const storeOf = (p: DeedPlace, kind: keyof typeof KIND): GuideStore => ({ sellsVehicles: false, sections: [], existing: p.items.map((i) => i.name), existingIds: p.items.map((i) => i.id), ...KIND[kind] });
async function send(p: DeedPlace, kind: keyof typeof KIND, talk: Partial<GuideTalk> | string): Promise<GuideReply | { error: string }> {
  const body = typeof talk === "string" ? { story: talk, turns: [] } : { turns: [], ...talk };
  const r = await handleGuide({ id: "u", role: "MERCHANT" }, { length: 500, read: async () => body }, {
    enabled: () => false, active: async () => true, tries: async () => true, shop: async () => storeOf(p, kind), deeds: async () => p, limit: async () => true, back: async () => {}, ask: async () => null, clean: cleanPlan, local: localReply,
  });
  return r.json;
}
const orders = async (p: DeedPlace, kind: keyof typeof KIND, text: string): Promise<DeedRead> => {
  const r = await send(p, kind, text);
  if (!("orders" in r)) throw new Error(`não virou ordem: ${JSON.stringify(r).slice(0, 300)}`);
  return r.orders;
};
const planOf = async (p: DeedPlace, kind: keyof typeof KIND, talk: Partial<GuideTalk> | string) => {
  const r = await send(p, kind, talk);
  if (!("items" in r)) throw new Error(`não virou sugestão: ${JSON.stringify(r).slice(0, 300)}`);
  return r as GuidePlan;
};
const answerOf = async (p: DeedPlace, kind: keyof typeof KIND, text: string) => {
  const r = await send(p, kind, text);
  if (!("answer" in r)) throw new Error(`não virou resposta: ${JSON.stringify(r).slice(0, 300)}`);
  return r as GuideAnswer;
};
const packs = (plan: GuidePlan) => Object.fromEntries((plan.items[0]?.fix.packs ?? []).map((x) => [x.units, x.price]));
const nb = (s: string) => s.replaceAll("\u00a0", " ");

describe("o preço da unidade e o do cento", () => {
  it.each([
    ["coxinha 2,50 o cento 200", 250, 20000],
    ["brigadeiro 2,50 o cento 200", 250, 20000],
    ["coxinha 3 reais o cento 220 reais", 300, 22000],
    ["brigadeiro o cento 200 a unidade 2,50", 250, 20000],
    ["coxinha 2,50 a unidade o cento 200", 250, 20000],
    ["coxinha 2,50, o cento 200", 250, 20000],
    ["coxinha 2,50 e o cento 200", 250, 20000],
  ])("%s", async (story, one, hundred) => expect(packs(await planOf(vazia, "doces", story))).toMatchObject({ 1: one, 100: hundred }));
  it("com meio cento no meio, cada valor vem depois do nome dele", async () => {
    expect(packs(await planOf(vazia, "doces", "coxinha 2,50 meio cento 110 o cento 200"))).toMatchObject({ 1: 250, 50: 11000, 100: 20000 });
  });
  it("o valor antes de o cento continua sendo do cento", async () => {
    expect(packs(await planOf(vazia, "doces", "coxinha 80 o cento"))[100]).toBe(8000);
    const two = await planOf(vazia, "doces", "coxinha 80 o cento e brigadeiro 90 o cento");
    expect(two.items.map((i) => i.fix.packs?.find((x) => x.units === 100)?.price)).toEqual([8000, 9000]);
  });
  it("cento mais barato que a unidade nunca é preenchido: pergunta", () => {
    const made = makeItem({ name: "Coxinha", description: "", section: "", why: "", trade: "sweets", mode: "qty", packs: [{ units: 1, price: 20000 }, { units: 100, price: 250 }], about: "", saysUnit: false, saysQty: true, known: knownItems({ existing: [], existingIds: [] }) });
    expect(made.fix.packs?.map((x) => x.price ?? null)).toEqual([null, null, null]);
    expect(made.asks.map((a) => a.value ?? null)).toEqual([null, null, null]);
  });
});

const asksOf = (r: DeedRead) => r.asks.map((a: DeedAsk) => nb(`${a.question}${a.why ? ` (${a.why})` : ""}`));
describe("diferença grande no preço, sem verbo", () => {
  const BIG = "A diferença é grande, por isso perguntei.";
  it.each([
    ["arroz 2990", mercado, "mercado", "Arroz 5 kg vai de R$ 28,90 para R$ 2.990,00. É isso mesmo?", "R$ 29,90"],
    ["consulta 2000", nutri, "nutri", "Consulta vai de R$ 180,00 para R$ 2.000,00. É isso mesmo?", null],
    ["consulta 20", nutri, "nutri", "Consulta vai de R$ 180,00 para R$ 20,00. É isso mesmo?", null],
  ] as const)("%s", async (text, p, kind, question, cents) => {
    const r = await orders(p, kind, text);
    expect(r.deeds).toEqual([]);
    expect(asksOf(r)).toEqual([`${question} (${BIG})`]);
    const labels = r.asks[0].options.map((o) => nb(o.label));
    if (cents) expect(labels).toContain(`Mudar para ${cents}`);
    else expect(labels).toHaveLength(2);
    expect(labels.at(-1)).toBe(DEED_KEEP);
  });
  it("com verbo também oferece o valor com centavos", async () => {
    const r = await orders(mercado, "mercado", "muda o arroz para 2990");
    expect(r.asks[0].options.map((o) => nb(o.label))).toContain("Mudar para R$ 29,90");
  });
  it("diferença pequena segue sem aviso", async () => expect(asksOf(await orders(nutri, "nutri", "consulta 200"))).toEqual(["Consulta: mudar de R$ 180,00 para R$ 200,00?"]));
  it("vários de uma vez: o que tem diferença grande é perguntado à parte", async () => {
    const r = await orders(nutri, "nutri", "agora a consulta 200 e o retorno 900");
    expect(r.asks.some((a) => nb(a.question).startsWith("Retorno vai de R$ 80,00 para R$ 900,00"))).toBe(true);
  });
});

describe("conta em cima do preço, com mais de um item", () => {
  it.each(["aumenta os bolos 10%", "sobe bolos 5 reais"])("%s: uma pergunta só, com o antes e o depois dos dois", async (text) => {
    const r = await orders(bolos, "doces", text);
    expect(r.deeds).toEqual([]);
    expect(r.asks).toHaveLength(1);
    expect(r.asks[0].lines?.map((l) => l.title)).toEqual(["Bolo de cenoura", "Bolo de chocolate"]);
    expect(r.asks[0].options[0].deeds).toHaveLength(2);
    expect(r.asks[0].options.at(-1)!.label).toBe(DEED_KEEP);
  });
  it("no singular pergunta qual, e cada botão faz o que diz", async () => {
    const r = await orders(bolos, "doces", "aumenta bolo 5");
    expect(r.asks).toHaveLength(1);
    expect(r.asks[0].options.filter((o) => /^Bolo/.test(o.label)).map((o) => o.deeds)).toMatchObject([[{ kind: "price", to: 4500, sure: true }], [{ kind: "price", to: 5000, sure: true }]]);
  });
  it("nenhum botão de nenhuma pergunta fica sem fazer nada", () => {
    for (const text of ["aumenta bolo 5", "sobe o bolo 10%", "abaixa o bolo 5", "bolo 50", "aumenta os bolos 10%"]) {
      const r = readDeeds(text, bolos);
      for (const a of r?.asks ?? []) for (const o of a.options) expect(o.href || o.deeds?.length || o.label === DEED_KEEP, `${text}: ${o.label}`).toBeTruthy();
    }
  });
});

describe("ordem curta", () => {
  it.each([["leite 6", mercado, "mercado", "?Mudar|Deixar como está"], ["bolo 75", bolos, "doces", "?Bolo de cenoura|Bolo de chocolate|Ver meus itens|Deixar como está"]] as const)("%s", async (text, p, kind, want) => {
    expect(brief(await orders(p, kind, text), p)).toBe(want);
  });
  it("sem número continua pedindo um pouco mais", async () => {
    for (const t of ["oi", "leite", "75"]) expect(await send(vazia, "mercado", t)).toMatchObject({ error: expect.stringContaining("Conte um pouco mais") });
  });
});

describe("5kg e 5 kg são a mesma coisa", () => {
  it.each([["arroz 5kg 30", "Arroz 5 kg"], ["cafe 500g 19", "Café 500 g"], ["oleo 900ml 8", "Óleo 900 ml"], ["leite 1l 6", "Leite 1 l"], ["muda o arroz 5kg para 30", "Arroz 5 kg"]])("%s é o item que já existe", async (text, name) => {
    const r = await orders(mercado, "mercado", text);
    const all = [...r.deeds, ...r.asks.flatMap((a) => a.options.flatMap((o) => o.deeds ?? []))];
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ kind: "price", id: mercado.items.find((i) => i.name === name)!.id });
  });
  it("na sugestão, o item também aparece como já cadastrado", async () => {
    const plan = await planOf(mercado, "mercado", "vendo arroz 5kg 30, feijao preto 1kg 9 e cafe 500g 19");
    expect(plan.items.map((i) => [i.name, i.exists])).toEqual([["Arroz 5kg", true], [expect.stringMatching(/^Feij[aã]o preto/), false], [expect.stringMatching(/^Caf[eé]/), true]]);
  });
  it("outro tamanho continua sendo outro item", async () => {
    const plan = await planOf(mercado, "mercado", "vendo arroz 1kg 7 e cafe 250g 10");
    expect(plan.items.map((i) => i.exists)).toEqual([false, false]);
  });
});

describe("o que não é nome de item", () => {
  it.each(["corte agr 40", "corte agora 40", "corte hj 40"])("%s fala do Corte", async (text) => {
    const r = await orders(barbeiro, "barbeiro", text);
    expect(JSON.stringify(r)).not.toMatch(/agr/);
    const all = [...r.deeds, ...r.asks.flatMap((a) => a.options.flatMap((o) => o.deeds ?? []))];
    expect(all).toMatchObject([{ kind: "price", id: "corte", to: 4000 }]);
  });
  it("numa loja nova, a palavra de tempo também sai do nome", async () => {
    expect((await planOf(place([]), "barbeiro", "corte agr 40")).items.map((i) => i.name)).toEqual(["Corte"]);
    expect((await planOf(vazia, "mercado", "café por 15 essa semana")).items.map((i) => [i.name, i.fix.price])).toEqual([["Café", 1500]]);
  });
  it.each(["café por 15 até domingo", "cafe 15 ate domingo"])("%s: preço com data fala do item e avisa que não volta sozinho", async (text) => {
    const r = await orders(mercado, "mercado", text);
    expect(r.asks[0].why).toMatch(/não volto sozinho/);
    expect(r.asks[0].options[0].deeds).toMatchObject([{ kind: "price", to: 1500 }]);
    expect((await planOf(vazia, "mercado", text)).items.map((i) => [i.name, i.fix.price])).toEqual([[expect.stringMatching(/^Caf[eé]$/), 1500]]);
  });
  it.each(["zera o estoque do leite", "acabou o estoque do leite", "coloca 20 no estoque do leite"])("%s: leva ao lugar certo, sem criar item", async (text) => {
    const r = await send(mercado, "mercado", text);
    expect("items" in r && r.items.length).toBeFalsy();
    expect(JSON.stringify(r)).toMatch(/estoque|Esconder/i);
  });
  it("30, 40 min: o segundo número é o tempo", async () => {
    const p = place([item("Barba", 25)]);
    const r = await orders(p, "barbeiro", "coloca corte infantil por 30, 40 min");
    const all = [...r.deeds, ...r.asks.flatMap((a) => a.options.flatMap((o) => o.deeds ?? []))];
    expect(all[0]).toMatchObject({ kind: "add", name: "Corte infantil", price: 3000 });
    expect(JSON.stringify(r)).not.toMatch(/"Min"/);
    const plan = await planOf(place([]), "barbeiro", "corte infantil por 30, 40 min e barba 25, 20 min");
    expect(plan.items.map((i) => [i.name, i.fix.price, i.minutes])).toEqual([["Corte infantil", 3000, 45], ["Barba", 2500, 30]]);
  });
  it("4 cortes é quantidade, não preço", async () => {
    const plan = await planOf(place([]), "barbeiro", "plano do mes 4 cortes 120");
    expect(plan.items).toHaveLength(1);
    expect(plan.items[0]).toMatchObject({ fix: { price: 12000 } });
    expect(plan.items[0].name).toMatch(/^Plano do m[eê]s/);
  });
  it.each(["2 dias de antecedencia", "peço 3 dias de prazo", "encomenda com 2 dias"])("%s: prazo não é item", async (text) => {
    const r = await send(doces, "doces", text);
    expect("items" in r ? r.items : []).toEqual([]);
    expect(JSON.stringify(r)).toMatch(/prazo|antecedência|encomenda/i);
  });
});

describe("item da sugestão que já está na loja", () => {
  it("os valores escritos viram mudança no item, sem perguntar o resto antes", async () => {
    const plan = await planOf(nutri, "nutri", "acompanhamento 1 mes 200 3 meses 500");
    expect(plan.items[0]).toMatchObject({ name: "Acompanhamento", exists: true, asks: [] });
    expect(plan.asks.filter((a) => /valor|preço|durações|meses/i.test(a.question))).toEqual([]);
  });
});

describe("frase que ninguém entendeu, com a loja montada", () => {
  it.each([
    ["Consulta180 pra 200", nutri, "nutri", "Consulta=200"],
    ["oleo 7.9", mercado, "mercado", "?Mudar|Deixar como está"],
    ["to doente hj fecha tudo", nutri, "nutri", "fecha 2026-12-30"],
  ] as const)("agora é ordem: %s", async (text, p, kind, want) => expect(brief(await orders(p, kind, text), p)).toBe(want));
  it("seg a sex 8 as 17", async () => {
    const r = await orders(nutri, "nutri", "seg a sex 8 as 17");
    const all = [...r.deeds, ...r.asks.flatMap((a) => a.options.flatMap((o) => o.deeds ?? []))];
    expect(all.filter((d) => d.kind === "hours").map((d) => d.weekday)).toEqual(expect.arrayContaining([1, 2, 3, 4, 5]));
  });
  it("das 9 as 18 menos quarta", async () => {
    const r = await orders(nutri, "nutri", "das 9 as 18 menos quarta");
    const days = r.asks[0].options.flatMap((o) => (o.deeds ?? []).flatMap((d) => (d.kind === "hours" ? [d.weekday] : [])));
    expect(days.length).toBeGreaterThan(0);
    expect(days).not.toContain(3);
  });
  it.each([["blá qualquer coisa disso aí", nutri, "nutri"], ["faz aquilo lá pra mim no negócio", mercado, "mercado"], ["ajeita o trem ali", barbeiro, "barbeiro"]] as const)("%s: diz que não entendeu, com dois exemplos da loja", async (text, p, kind) => {
    const { answer } = await answerOf(p, kind, text);
    expect(answer).toMatch(/^Não entendi o pedido\. Escreva assim: “.+” ou “.+”\.$/);
    expect(p.items.some((i) => answer.includes(i.name))).toBe(true);
  });
  it("loja sem item continua no começo da conversa", async () => {
    expect((await planOf(vazia, "doces", "blá qualquer coisa disso aí")).asks[0].id).toBe("ask-comeco");
  });
  it.each(["dá 10% de desconto em tudo", "desconto de 20% hoje", "quero dar 15% de desconto"])("%s: leva à Promoção do dia", async (text) => {
    for (const [p, kind] of [[barbeiro, "barbeiro"], [mercado, "mercado"]] as const) {
      const r = await answerOf(p, kind, text);
      expect(r.answer).toMatch(/Promoção do dia/);
      expect(r.topics.length).toBeGreaterThan(0);
    }
  });
});

describe("jeitos de mandar", () => {
  it.each([
    ["bota barba 33", barbeiro, "Barba=33"],
    ["bote barba 33", barbeiro, "Barba=33"],
    ["coloca barba 33", barbeiro, "Barba=33"],
    ["fecho pro almoço 12 as 13", barbeiro, null],
  ] as const)("%s", (text, p, want) => {
    const r = readDeeds(text, p);
    expect(r).not.toBeNull();
    if (want) expect(brief(r, p)).toBe(want);
  });
  it.each(["aumenta td 10%", "aumenta todos 10%", "aumenta tudo 10%", "aumenta todas 10%"])("%s vale para a loja toda", (text) => {
    expect(readDeeds(text, barbeiro)?.asks[0]).toMatchObject({ question: "Aumentar 10% em 5 itens?" });
  });
  it("o ramo inteiro pelo nome: aumenta os doces 10%", async () => {
    const r = await orders(doces, "doces", "aumenta os doces 10%");
    expect(r.asks[0].question).toMatch(/^Aumentar 10% em \d+ itens\?$/);
  });
  it("plural pega todos do grupo: aumenta as consultas 10%", async () => {
    const r = await orders(nutri, "nutri", "aumenta as consultas 10%");
    expect(r.asks[0].lines?.map((l) => l.title)).toEqual(["Consulta", "Consulta online"]);
  });
  it("muda tudo pra 100: o mesmo preço em todos é perguntado", async () => {
    const r = await orders(barbeiro, "barbeiro", "muda tudo pra 100");
    expect(nb(r.asks[0].question)).toBe("Colocar todos os 5 itens por R$ 100,00?");
    expect(r.asks[0].options[0].deeds).toHaveLength(5);
  });
  it("agora abro as 7", async () => {
    const r = await orders(barbeiro, "barbeiro", "agora abro as 7");
    const [first] = r.asks[0].options;
    expect(r.asks[0].question).toBe("Em quais dias?");
    expect(first.deeds).toMatchObject([{ kind: "hours", to: [["07:00", "19:00"]] }, {}, {}, {}, { to: [["07:00", "17:00"]] }]);
  });
  it("fecho pro almoço 12 as 13", async () => {
    const r = await orders(barbeiro, "barbeiro", "fecho pro almoço 12 as 13");
    const [first] = r.asks[0].options;
    expect(first.deeds?.[0]).toMatchObject({ kind: "hours", to: [["09:00", "12:00"], ["13:00", "19:00"]] });
  });
  it("o retorno tá errado, é 80", async () => {
    const p = place([item("Consulta", 180), item("Retorno", 90)]);
    expect(brief(await orders(p, "nutri", "o retorno tá errado, é 80"), p)).toMatch(/^(?:Retorno=80|\?Mudar\|Deixar como está)$/);
  });
  it("porcentagem nunca vira reais", async () => {
    const r = await send(barbeiro, "barbeiro", "aumenta tudo 1000%");
    expect(nb(JSON.stringify(r))).not.toMatch(/R\$ 1\.000/);
  });
});

describe("pergunta sobre a própria loja", () => {
  it.each([
    ["quanto custa a consulta?", nutri, "nutri", "Consulta está R$ 180,00."],
    ["qual o preço do retorno", nutri, "nutri", "Retorno está R$ 80,00."],
    ["quanto tá a barba?", barbeiro, "barbeiro", "Barba está R$ 25,00."],
    ["por quanto eu vendo o arroz?", mercado, "mercado", "Arroz 5 kg está R$ 28,90."],
  ] as const)("%s", async (text, p, kind, question) => {
    const r = await orders(p, kind, text);
    expect(r).toMatchObject({ deeds: [], missed: false });
    expect(nb(r.asks[0].question)).toBe(question);
    expect(r.asks[0].options[0]).toMatchObject({ label: "Mudar o preço", href: expect.stringContaining(p.items.find((i) => question.startsWith(i.name))!.id) });
  });
  it("quanto cobrar continua sendo outra pergunta", async () => {
    for (const text of ["quanto devo cobrar na consulta?", "quanto custa a assinatura do vitraa?"]) expect("orders" in (await send(nutri, "nutri", text))).toBe(false);
  });
});

describe("horário novo num dia com intervalo", () => {
  it.each(["meu horário é das 9 às 18", "abro de segunda a sexta das 9 às 18"])("%s: pergunta se mantém o almoço", async (text) => {
    const r = await orders(nutri, "nutri", text);
    const a = r.asks[0];
    expect(a.question).toBe("Manter o intervalo das 12h às 14h?");
    const [keep, drop] = a.options;
    expect(keep).toMatchObject({ label: "Sim, manter" });
    expect(keep.deeds?.[0]).toMatchObject({ kind: "hours", to: [["09:00", "12:00"], ["14:00", "18:00"]] });
    expect(drop).toMatchObject({ label: "Não, direto" });
    expect(drop.deeds?.[0]).toMatchObject({ to: [["09:00", "18:00"]] });
    expect(a.options.at(-1)!.label).toBe(DEED_KEEP);
  });
  it("um dia só: quinta das 9 às 18", async () => {
    expect((await orders(nutri, "nutri", "quinta das 9 as 18")).asks[0]).toMatchObject({ question: "Manter o intervalo das 12h às 14h?" });
  });
  it("quando só sobra a manhã, a pergunta diz que a tarde fecha", async () => {
    const r = await orders(nutri, "nutri", "quinta das 9 as 12");
    expect(r.asks[0].why).toMatch(/tarde/);
  });
  it("sem intervalo nada muda", async () => {
    expect((await orders(barbeiro, "barbeiro", "abro de terça a sexta das 8 às 18")).asks.map((a) => a.question)).not.toContain("Manter o intervalo das 12h às 14h?");
  });
});

describe("toda pergunta deixa sair sem mudar nada", () => {
  it.each([
    ["fecho sexta à tarde", nutri], ["viajo dia 10 e volto dia 20", nutri], ["muda o bolo para 50", bolos], ["aumenta tudo 10%", barbeiro], ["muda para 200", nutri], ["meu horário é das 9 às 18", nutri], ["muda a drenagem para 90", nutri], ["muda a consulta para 40 minutos", nutri],
  ] as const)("%s", (text, p) => {
    const r = readDeeds(text, p);
    expect(r?.asks.length).toBeGreaterThan(0);
    for (const a of r!.asks) expect(a.options.map((o) => o.label), a.question).toContain(DEED_KEEP);
  });
});

describe("achados do navegador, na leitura da história", () => {
  const items = (story: string, store: object = {}) => {
    const r = localReply({ story, turns: [] }, { trade: "sweets", category: "Doces", service: false, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [], ...store } as GuideStore) as GuidePlan;
    return { advice: r.advice, items: r.items.map((i) => ({ name: i.name, price: i.fix.price, packs: i.fix.packs?.filter((p) => p.price).map((p) => [p.units, p.price]) })) };
  };
  const NUTRI = { trade: "health", category: "Saúde", pack: "nutri", service: true, health: true, discreet: true };
  it.each(["Faço brigadeiro, 2,50 cada e 200 o cento", "brigadeiro: 2,50 cada, 200 o cento", "Vendo brigadeiro, 200 o cento e 2,50 cada"])("“%s”: os dois preços ficam no item", (story) => {
    const r = items(story);
    expect(r.items).toMatchObject([{ name: "Brigadeiro", packs: [[1, 250], [100, 20_000]] }]);
    expect(r.advice).not.toContain("Não achei o lugar");
  });
  it("“cada” com o nome de outra coisa depois continua como era", () => {
    expect(items("Vendo coxinha 7 cada, e brigadeiro 200 o cento").items).toMatchObject([{ name: "Coxinha", price: 700 }, { name: "Brigadeiro", packs: [[100, 20_000]] }]);
  });
  it.each([
    ["Quero vender acompanhamento, 1 mês 250 e 3 meses 660", "Acompanhamento", NUTRI],
    ["gostaria de oferecer drenagem 90", "Drenagem", NUTRI],
    ["preciso cadastrar limpeza de pele 120", "Limpeza de pele", NUTRI],
    ["Vou vender coxinha 7", "Coxinha", {}],
    ["Quero colocar à venda pão de mel 8", "Pão de mel", {}],
    ["quero começar a vender torta 60", "Torta", {}],
    ["penso em vender geleia 20", "Geleia", {}],
  ])("“%s”: o jeito de pedir não vira nome do item", (story, name, store) => {
    expect(items(story, store).items.map((i) => i.name)).toEqual([name]);
  });
  it("“banana, tomate e batata por quilo”: a medida é dos três", () => {
    const by = (story: string) => {
      const r = localReply({ story, turns: [] }, { trade: "retail", category: "Mercados", service: false, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [] }) as GuidePlan;
      return r.items.map((i) => `${i.name} ${i.fix.mode}${i.fix.unit ? ` ${i.fix.unit}` : ""}`);
    };
    expect(by("Vendo banana, tomate e batata por quilo, e ovo por dúzia.")).toEqual(["Banana measure kg", "Tomate measure kg", "Batata measure kg", "Ovo qty"]);
    expect(by("vendo carne e linguiça por kg")).toEqual(["Carne measure kg", "Linguiça measure kg"]);
    // o que não se pesa continua com o preço dele
    expect(by("vendo vassoura, balde e batata por quilo")).toEqual(["Vassoura fixed", "Balde fixed", "Batata measure kg"]);
  });
  it("“quero vender mais” continua sem virar item", () => {
    for (const s of ["quero vender mais", "gostaria de vender pelo whatsapp", "quero vender para outras cidades"]) {
      const r = localReply({ story: s, turns: [] }, { trade: "sweets", category: "Doces", service: false, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [] });
      expect("items" in r ? r.items : [], s).toEqual([]);
    }
  });
});
