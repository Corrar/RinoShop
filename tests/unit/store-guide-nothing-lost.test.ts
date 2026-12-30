/** Nenhum valor escrito some calado, com IA ou sem, e pedido de mudança que ninguém entendeu nunca vira item. */
import { describe, expect, it, vi } from "vitest";
import { cleanPlan } from "@/lib/store-guide/clean";
import { splitOrders } from "@/lib/store-guide/deeds/read";
import type { DeedPlace } from "@/lib/store-guide/deeds/types";
import { handleGuide, type GuideDeps } from "@/lib/store-guide/handle";
import { localReply } from "@/lib/store-guide/local";
import { isDeeds, type GuidePlan, type GuideReply, type GuideStore } from "@/lib/store-guide/types";
import { PACKS, type PackId } from "@/lib/trade-packs";
import { nutri } from "./deeds-kit";

vi.mock("server-only", () => ({}));
const shop = (pack: PackId): GuideStore => ({ trade: PACKS[pack].kind, category: "Serviços", service: true, health: PACKS[pack].kind === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], pack });
const food: GuideStore = { ...shop("nutri"), trade: "food", category: "Lanches", service: false, health: false, pack: null };
const flat = (r: unknown) => JSON.stringify(r).replace(/\u00a0/g, " ");
/** o que a pessoa lê: aviso, perguntas, preços e campos já preenchidos */
const money = (cents: number) => `R$ ${(cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
const read = (r: GuideReply) => {
  if (!("items" in r)) return flat(r);
  return flat([r.advice, r.asks, r.items.flatMap((i) => [i.fix.price, ...(i.fix.packs ?? []).map((p) => p.price), ...(i.fix.flavors?.items ?? []).map((x) => x.price), ...i.asks.map((a) => a.value)].flatMap((c) => (c ? [money(c)] : [])))]);
};
const names = (r: GuideReply) => ("items" in r ? r.items.map((i) => i.name) : []);
const off = (p: DeedPlace, store = shop("nutri")): GuideDeps => ({ enabled: () => false, active: async () => true, tries: async () => true, shop: async () => store, deeds: async () => p, limit: async () => true, back: async () => {}, ask: async () => null, clean: cleanPlan, local: localReply });
const ask = async (story: string, p: DeedPlace = nutri) => (await handleGuide({ id: "u", role: "MERCHANT" }, { length: 500, read: async () => ({ story, turns: [] }) }, off(p))).json as GuideReply;

describe("sem IA, todo valor aparece no item, na pergunta ou no aviso", () => {
  it.each<[PackId, string, number[]]>([
    ["nutri", "muda a consulta para 200 no pix", [200]],
    ["nutri", "muda a consulta pra 200 no pix e 220 no cartão", [200, 220]],
    ["nutri", "muda a consulta para 200/220", [200, 220]],
    ["barbeiro", "muda banho para 60 pequeno e 80 grande", [60, 80]],
    ["nutri", "acompanhamento 1 ano 2000", [2000]],
    ["nutri", "acompanhamento 3 meses 3x de 200", [600]],
    ["nutri", "acompanhamento 3 meses a partir de 600", [600]],
    ["nutri", "acompanhamento de 90 dias 600", [600]],
    ["fisio", "sessão 150, 4 sessões 500", [150, 500]],
    ["fisio", "pilates 2x por semana 200, 3x por semana 280", [200, 280]],
    ["nutri", "acompanhamento 3 meses 600 ou 650", [600, 650]],
    ["nutri", "acompanhamento 3 meses de 750 por 600", [750, 600]],
    ["nutri", "acompanhamento 1, 3 e 6 meses por 250 e 600", [250, 600]],
  ])("%s: %s", (pack, story, values) => {
    const r = localReply({ story, turns: [] }, shop(pack));
    for (const v of values) expect(read(r)).toContain(money(v * 100));
    expect(names(r)).not.toContain("Ou");
  });
  it("na mudança também", () => {
    const p = localReply({ story: "coxinha 8, torta 45", turns: [] }, food) as GuidePlan;
    const before = { lead: p.lead, items: p.items.map((i) => ({ name: i.name, description: "", section: "", fix: i.fix, minutes: null, leadDays: null, on: true })), works: [], steps: [] };
    const turn = (answer: string) => localReply({ story: "coxinha 8, torta 45", turns: [{ question: "", answer }], before }, food);
    expect(read(turn("a coxinha é 9 no pix e 10 no cartão"))).toContain("R$ 10,00");
    for (const [answer, value] of [["acompanhamento 1 ano 2000", "R$ 2.000,00"], ["acompanhamento 90 dias 600", "R$ 600,00"]]) {
      const a = localReply({ story: "consulta 180, retorno 80", turns: [] }, shop("nutri")) as GuidePlan;
      const on = { lead: a.lead, items: a.items.map((i) => ({ name: i.name, description: "", section: "", fix: i.fix, minutes: i.minutes, leadDays: null, on: true })), works: [], steps: [] };
      const r = localReply({ story: "consulta 180, retorno 80", turns: [{ question: "", answer }], before: on }, shop("nutri"));
      expect(names(r)).toContain("Acompanhamento");
      expect(read(r)).toContain(value);
    }
    const raise = localReply({ story: "corte 30, luzes 90", turns: [{ question: "", answer: "reajustei o corte para 35" }], before: { lead: "items", items: [{ name: "Corte", description: "", section: "", fix: { mode: "fixed", price: 3000 }, minutes: null, leadDays: null, on: true }], works: [], steps: [] } }, shop("cabelo")) as GuidePlan;
    expect(raise.items.map((i) => [i.name, i.fix.price])).toEqual([["Corte", 3500]]);
    for (const answer of ["a coxinha passou de 8 para 9", "aumenta a coxinha em 2 reais"]) expect(read(turn(answer))).not.toContain("Não achei o lugar");
  });
});

describe("com a IA certa, o valor que ela não pôs é dito", () => {
  const row = (name: string, mode: string, over: object = {}) => ({ name, description: "", section: "", why: "Combina.", mode, unit: "", price: "", packs: [], choices: null, minutes: 0, leadDays: 0, ...over });
  const raw = (items: object[]) => ({ possible: true, message: "", heard: "Entendi o seu caso.", lead: "items", advice: "Confira.", service: "", asks: [], items, works: [], steps: [], orders: [] });
  const ai = (story: string, items: object[]) => cleanPlan({ story, turns: [] }, shop("nutri"), raw(items))!;
  const pack = (units: number, price: string) => ({ name: `${units} meses`, units, price });
  it("um ano são 12 meses, com o preço", () => expect(read(ai("acompanhamento 1 ano 2000", [row("Acompanhamento", "qty", { packs: [pack(12, "2000")] })]))).toContain("R$ 2.000,00"));
  it("de 750 por 600: os dois aparecem", () => {
    const r = ai("acompanhamento 3 meses de 750 por 600", [row("Acompanhamento", "qty", { packs: [pack(3, "600")] })]) as GuidePlan;
    expect(r.items[0].asks.map((a) => a.value)).toEqual([60000]);
    for (const v of ["R$ 750,00", "R$ 600,00"]) expect(read(r)).toContain(v);
  });
  it("a duração que a IA esqueceu", () => {
    for (const story of ["consulta 180 e acompanhamento 1 ano 2000", "consulta 180, programa de 90 dias 2000"]) expect(read(ai(story, [row("Consulta", "fixed", { price: "180" })]))).toContain("R$ 2.000,00");
  });
  it("item que a IA esqueceu", () => expect(flat(ai("consulta 180, retorno 80", [row("Consulta", "fixed", { price: "180" })]))).toContain("Não achei o lugar de R$ 80,00"));
});

describe("mudança que ninguém entendeu não vira item", () => {
  it.each<[string, string[]]>([
    ["aumenta tudo 5 reais", ["R$ 5,00"]],
    ["esconde tudo", []],
    ["troca consulta por atendimento", []],
    ["amanhã não vou atender, estou doente", []],
    ["a consulta estava 180, agora 200", ["R$ 180,00", "R$ 200,00"]],
    ["reajustei a consulta para 200", ["R$ 200,00"]],
    ["não atendo dia 5 ou 6", []],
    ["fecho sexta ou sábado", []],
    ["sábado abro das 8 às 12 ou 13", []],
  ])("%s", async (story, values) => {
    // pelas regras da loja (que podem perguntar) e sem a loja
    for (const r of [await ask(story), localReply({ story, turns: [] }, shop("nutri"))]) {
      expect(names(r)).toEqual([]);
      if (!isDeeds(r)) expect("answer" in r && r.answer).toMatch(/^Não entendi essa mudança.*Escreva assim: “.+”\.$/);
      if (!isDeeds(r)) for (const v of values) expect(flat(r)).toContain(v);
    }
  });
  it("a pergunta educada não é ordem, e item novo continua entrando", () => {
    for (const story of ["coloca coxinha 6", "adiciona coxinha 6", "chegou coxinha nova 6", "volta em 30 dias, coxinha 6"]) expect(names(localReply({ story, turns: [] }, food)).join()).toMatch(/coxinha/i);
    expect(splitOrders("como mudo o preço da consulta?").orders).toEqual([]);
    expect(splitOrders("Faço bolo. Não faço torta.").orders).toEqual([]);
  });
  it("com itens na mesma mensagem, eles entram, e a parte não entendida é dita", () => {
    const r = localReply({ story: "consulta 200, retorno 80. aumenta tudo 5 reais", turns: [] }, shop("nutri"));
    expect(names(r)).toEqual(["Consulta", "Retorno"]);
    expect(read(r)).toContain("Não entendi essa mudança (R$ 5,00)");
  });
  it("o exemplo é da loja dela", () => expect(flat(localReply({ story: "esconde tudo", turns: [] }, { ...shop("nutri"), existing: ["Retorno"] }))).toContain("Mude Retorno para R$ 50"));
});
