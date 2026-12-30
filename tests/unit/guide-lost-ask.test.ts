/** "Não achei o lugar de R$ X" no meio da conversa vira pergunta de um toque, e o toque resolve sem a IA. Gente e lojas inventadas. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }) }));

import { START, nextTalk, takePlan, type GuideState } from "@/components/painel/guide/guide-state";
import { PlanView } from "@/components/painel/guide/plan";
import { handleGuide, type GuideDeps } from "@/lib/store-guide/handle";
import { cleanReply, localReply } from "@/lib/store-guide/local";
import { MAX_QUESTION, MAX_TURNS } from "@/lib/store-guide/limits";
import { byRules } from "@/lib/store-guide/trade";
import type { GuidePlan, GuideStore, GuideTalk } from "@/lib/store-guide/types";

const SALAO: GuideStore = { trade: "beauty", category: "Beleza", pack: "barbeiro", service: true, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [] };
const NUTRI: GuideStore = { ...SALAO, trade: "health", category: "Saúde", pack: "nutri", health: true, discreet: true };
const LANCHES: GuideStore = { ...SALAO, trade: "food", category: "Lanches", pack: null, service: false };
const none = () => {};
const clean = (s: string) => s.replace(/\u00a0/g, " ");
const items = (p: GuidePlan) => p.items.map((i) => [i.name, i.fix.price]);

/** A conversa como a tela a leva: o texto, o pedido, e um toque por vez */
function chat(store: GuideStore, story: string) {
  let s: GuideState = { ...START, story };
  const take = (talk: GuideTalk) => {
    const r = localReply(talk, store);
    if (!("items" in r)) throw new Error(JSON.stringify(r));
    s = takePlan(s, talk, r);
    return r;
  };
  take({ story, turns: [] });
  return {
    say: (change: string) => take(nextTalk({ ...s, change })),
    talkFor: (option: string) => nextTalk({ ...s, change: "", replies: { [s.plan!.asks[0].id]: { text: option, own: false } } }),
    tap(option: string) {
      expect(s.plan!.asks[0].options).toContain(option);
      const talk = this.talkFor(option);
      // o toque se resolve aqui: nada de IA
      expect(byRules(talk, store)).toBe(true);
      return take(talk);
    },
    state: () => s,
  };
}

describe("corte 40, barba 20: Corte na lista e Barba não", () => {
  it("o que é certo muda, e o que falta vira uma pergunta de um toque", () => {
    const c = chat(SALAO, "corte 30");
    const p = c.say("corte 40, barba 20");
    expect(items(p)).toEqual([["Corte", 4000]]);
    expect(p.asks).toHaveLength(1);
    expect(clean(p.asks[0].question)).toBe("Barba por R$ 20,00 entra na lista?");
    expect(p.asks[0].options).toEqual(["Sim, colocar Barba", "Deixar fora"]);
    expect(clean(p.advice)).toMatch(/Corte.*R\$ 40,00/);
    expect(p.advice).not.toMatch(/Não achei|Não entendi/);
    const done = c.tap("Sim, colocar Barba");
    expect(items(done)).toEqual([["Corte", 4000], ["Barba", 2000]]);
    expect(done.asks).toEqual([]);
    expect(done.advice).not.toMatch(/Não achei|Não entendi/);
  });
  it("deixar fora não muda nada e não pergunta de novo", () => {
    const c = chat(SALAO, "corte 30");
    c.say("corte 40, barba 20");
    const p = c.tap("Deixar fora");
    expect(items(p)).toEqual([["Corte", 4000]]);
    expect(p.asks).toEqual([]);
    expect(p.advice).not.toMatch(/Não achei|Não entendi/);
  });
  it("dois itens novos: uma pergunta por vez, até acabar", () => {
    const c = chat(SALAO, "corte 30");
    expect(c.say("corte 40, barba 20, sobrancelha 15").asks[0].question).toContain("Barba");
    expect(c.tap("Sim, colocar Barba").asks[0].question).toContain("Sobrancelha");
    const p = c.tap("Sim, colocar Sobrancelha");
    expect(items(p)).toEqual([["Corte", 4000], ["Barba", 2000], ["Sobrancelha", 1500]]);
    expect(p.asks).toEqual([]);
  });
  it("o mesmo valor em dois itens não some", () => {
    const c = chat(SALAO, "corte 30");
    expect(c.say("corte 40, barba 40, sobrancelha 40").asks[0].question).toContain("Barba");
    expect(c.tap("Deixar fora").asks[0].question).toContain("Sobrancelha");
    expect(items(c.tap("Sim, colocar Sobrancelha"))).toEqual([["Corte", 4000], ["Sobrancelha", 4000]]);
    // o valor já é de outro item da lista
    const d = chat(SALAO, "corte 30, luzes 40");
    const p = d.say("corte 40, barba 40");
    expect(items(p)).toEqual([["Corte", 4000], ["Luzes", 4000]]);
    expect(p.asks[0].question).toContain("Barba");
  });
  it("vale para produto também", () => {
    const c = chat(LANCHES, "coxinha 8, torta 45");
    expect(c.say("coxinha 9, empada 7").asks[0].options).toEqual(["Sim, colocar Empada", "Deixar fora"]);
    expect(items(c.tap("Sim, colocar Empada"))).toEqual([["Coxinha", 900], ["Torta", 4500], ["Empada", 700]]);
  });
});

describe("dois preços para o mesmo item", () => {
  it.each<[GuideStore, string, string, string, string, number]>([
    [NUTRI, "consulta 180", "a consulta 200 ou 210", "Consulta", "R$ 210,00", 21000],
    [NUTRI, "consulta 180, retorno 80", "a consulta é 200 ou 210", "Consulta", "R$ 200,00", 20000],
    [LANCHES, "coxinha 8, torta 45", "a coxinha é 9 no pix e 10 no cartão", "Coxinha", "R$ 10,00", 1000],
  ])("%#: %s %s", (store, story, change, name, pick, cents) => {
    const c = chat(store, story);
    const before = items(c.state().plan!);
    const p = c.say(change);
    expect(p.asks).toHaveLength(1);
    expect(p.asks[0].question).toContain(name);
    expect(p.asks[0].options.map(clean)).toHaveLength(3);
    expect(p.asks[0].options.at(-1)).toBe("Deixar como está");
    // nada foi escolhido por ela
    expect(items(p).map(([n]) => n)).toEqual(before.map(([n]) => n));
    expect(p.items.find((i) => i.name === name)!.fix.price).not.toBe(cents);
    const done = c.tap(p.asks[0].options.find((o) => clean(o) === pick)!);
    expect(done.items.find((i) => i.name === name)!.fix.price).toBe(cents);
    expect(done.items).toHaveLength(before.length);
    expect(done.asks).toEqual([]);
    expect(done.advice).not.toMatch(/Não achei|Não entendi/);
  });
  it("deixar como está", () => {
    const c = chat(NUTRI, "consulta 180");
    c.say("a consulta 200 ou 210");
    const p = c.tap("Deixar como está");
    expect(items(p)).toEqual([["Consulta", 18000]]);
    expect(p.asks).toEqual([]);
  });
});

describe("valor sem dono", () => {
  it("pergunta de qual item é, com os nomes da lista", () => {
    const c = chat(LANCHES, "coxinha 8, torta 45");
    const p = c.say("coloca 11 reais");
    expect(clean(p.asks[0].question)).toBe("R$ 11,00 é de qual item?");
    expect(p.asks[0].options).toEqual(["Coxinha", "Torta", "Nenhum deles"]);
    expect(items(c.tap("Coxinha"))).toEqual([["Coxinha", 1100], ["Torta", 4500]]);
  });
});

describe("sem inventar", () => {
  it("pedido enrolado continua com o aviso escrito", () => {
    for (const [story, change] of [["coxinha 8, torta 45", "aumenta tudo 5 reais e tira 3 do resto"], ["corte 30", "a 5, b 6, c 7, d 8, e 9"]] as const) {
      const c = chat(LANCHES, story);
      const p = c.say(change);
      for (const a of p.asks) expect(a.question).not.toMatch(/entra na lista|de qual item/);
    }
  });
  it("na primeira mensagem, o aviso continua como era", () => {
    const p = localReply({ story: "coxinha 8", turns: [] }, LANCHES) as GuidePlan;
    expect(p.asks.every((a) => !a.id.startsWith("valor-"))).toBe(true);
  });
  it("a pergunta cabe no limite da rota, e a conversa cheia fica com o aviso", () => {
    const long = "bolo de chocolate com recheio de brigadeiro branco e morango fresco";
    const c = chat(LANCHES, "coxinha 8");
    for (const a of c.say(`coxinha 9, ${long} 80`).asks) expect(a.question.length).toBeLessThanOrEqual(MAX_QUESTION);
    const s = chat(SALAO, "corte 30").state();
    const turns = Array.from({ length: MAX_TURNS - 1 }, () => ({ question: "", answer: "obrigada" }));
    const full = localReply({ ...nextTalk({ ...s, change: "" }), turns: [...turns, { question: "", answer: "corte 40, barba 20" }] }, SALAO) as GuidePlan;
    expect(full.asks).toEqual([]);
    expect(clean(full.advice)).toContain("R$ 20,00");
  });
  it("a loja que não divulga valor não recebe pergunta de preço", () => {
    const c = chat({ ...SALAO, trade: "other", category: "Advocacia", pack: "advogado" }, "faço divórcio e inventário");
    for (const a of c.say("divórcio 2000, inventário 3000 ou 4000").asks) expect(a.id).not.toMatch(/^valor-/);
  });
});

describe("com a IA", () => {
  it("o valor que ela esqueceu vira pergunta, e o toque não a chama de novo", async () => {
    const c = chat(SALAO, "corte 30");
    const talk = nextTalk({ ...c.state(), change: "corte 40, barba 20" });
    const row = { name: "Corte", description: "", section: "", why: "Preço certo.", mode: "fixed", unit: "", price: "40", packs: [], choices: null, minutes: 0, leadDays: 0 };
    const raw = { possible: true, message: "", heard: "Mudei o corte.", lead: "items", advice: "Confira.", service: "", asks: [], items: [row], works: [], steps: [], orders: [] };
    const ask = vi.fn(async () => raw);
    const deps: GuideDeps = { enabled: () => true, active: async () => true, tries: async () => true, shop: async () => SALAO, deeds: async () => null, limit: async () => true, back: async () => {}, ask, clean: cleanReply, local: localReply };
    const send = async (t: GuideTalk) => (await handleGuide({ id: "u", role: "MERCHANT" }, { length: 500, read: async () => t }, deps)).json as GuidePlan;
    const first = await send(talk);
    expect(first.source).toBe("ai");
    expect(items(first)).toEqual([["Corte", 4000]]);
    expect(first.asks.map((a) => a.options)).toEqual([["Sim, colocar Barba", "Deixar fora"]]);
    expect(first.advice).not.toContain("Não achei");
    expect(ask).toHaveBeenCalledTimes(1);
    const s = takePlan(c.state(), talk, first);
    const done = await send(nextTalk({ ...s, replies: { [first.asks[0].id]: { text: "Sim, colocar Barba", own: false } } }));
    expect(items(done)).toEqual([["Corte", 4000], ["Barba", 2000]]);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe("na tela", () => {
  it("é a pergunta de botões, e um toque basta", () => {
    const c = chat(SALAO, "corte 30");
    c.say("corte 40, barba 20");
    const s = c.state();
    const html = renderToStaticMarkup(createElement(PlanView, { s, plan: s.plan!, trade: "beauty", place: { photoReading: true, vehicles: false, service: true }, errors: {}, round: 1, busy: false, onState: none, onAsk: none, onBack: none }));
    expect(html).toContain("Sim, colocar Barba");
    expect(html).toContain("min-h-11");
    expect(html).not.toContain("Refazer com as respostas");
  });
});
