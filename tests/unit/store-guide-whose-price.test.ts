/** Mudança de preço sem IA: só muda direto o item que ela disse pelo nome inteiro. O resto é perguntado, com o valor na pergunta. */
import { describe, expect, it } from "vitest";
import { localReply } from "@/lib/store-guide/local";
import type { GuideBefore, GuidePlan, GuideReply, GuideStore, GuideTurn } from "@/lib/store-guide/types";
import { PACKS, type PackId } from "@/lib/trade-packs";

const shop = (pack: PackId): GuideStore => ({ trade: PACKS[pack].kind, category: "Serviços", service: true, health: PACKS[pack].kind === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], pack });
const plan = (r: GuideReply): GuidePlan => {
  if (!("items" in r)) throw new Error(JSON.stringify(r));
  return r;
};
const flat = (s: string) => s.replace(/\u00a0/g, " ");
const seen = (p: GuidePlan) => Object.fromEntries(p.items.map((i) => [i.name, i.monthly ? Object.fromEntries(i.fix.packs!.map((x) => [x.units, x.price ?? null])) : (i.fix.price ?? null)]));
const beforeOf = (p: GuidePlan): GuideBefore => ({ lead: p.lead, items: p.items.map((i) => ({ name: i.name, description: i.description, section: i.section, fix: i.fix, minutes: i.minutes, leadDays: i.leadDays, returnDays: i.returnDays, monthly: i.monthly, on: !i.off })), works: [], steps: [] });
const run = (pack: PackId, story: string, answer: string) => {
  const first = plan(localReply({ story, turns: [] }, shop(pack)));
  const turns: GuideTurn[] = [{ question: "", answer }];
  const next = plan(localReply({ story, turns, before: beforeOf(first) }, shop(pack)));
  const tap = (n: number) => plan(localReply({ story, turns: [...turns, { question: next.asks[0].question, answer: next.asks[0].options[n] }], before: beforeOf(next) }, shop(pack)));
  return { first, next, tap, asks: next.asks.map((a) => [a.question, ...a.options].map(flat)) };
};

describe("o nome dito não é o do item: pergunta, e nada muda", () => {
  it.each<[PackId, string, string, string[], Record<string, number>, Record<string, number>]>([
    ["cabelo", "corte 30, luzes 90", "corte e barba 60", ["Corte e barba por R$ 60,00: item novo ou mudar Corte?", "Item novo", "Mudar Corte"], { Corte: 3000, Luzes: 9000, "Corte e barba": 6000 }, { Corte: 6000, Luzes: 9000 }],
    ["cabelo", "corte 30, luzes 90", "muda corte e barba para 60", ["Corte e barba por R$ 60,00: item novo ou mudar Corte?", "Item novo", "Mudar Corte"], { Corte: 3000, Luzes: 9000, "Corte e barba": 6000 }, { Corte: 6000, Luzes: 9000 }],
    ["cabelo", "corte infantil 30, luzes 90", "corte e barba 60", ["Corte e barba por R$ 60,00: item novo ou mudar Corte infantil?", "Item novo", "Mudar Corte infantil"], { "Corte infantil": 3000, Luzes: 9000, "Corte e barba": 6000 }, { "Corte infantil": 6000, Luzes: 9000 }],
    ["nutri", "consulta infantil 200, drenagem 100", "consulta 150", ["Consulta por R$ 150,00: item novo ou mudar Consulta infantil?", "Item novo", "Mudar Consulta infantil"], { "Consulta infantil": 20000, Drenagem: 10000, Consulta: 15000 }, { "Consulta infantil": 15000, Drenagem: 10000 }],
  ])("%s: %s + %s", (pack, story, answer, ask, fresh, changed) => {
    const { first, next, tap, asks } = run(pack, story, answer);
    expect([seen(next), asks]).toEqual([seen(first), [ask]]);
    expect([seen(tap(0)), tap(0).asks]).toEqual([fresh, []]);
    expect([seen(tap(1)), tap(1).asks]).toEqual([changed, []]);
  });
  it.each<[PackId, string, string, Record<string, number>]>([
    ["cabelo", "corte 30, luzes 90", "corte 40", { Corte: 4000, Luzes: 9000 }],
    ["cabelo", "corte 30, luzes 90", "o meu corte agora é 40 no pix", { Corte: 4000, Luzes: 9000 }],
    ["nutri", "consulta infantil 200, drenagem 100", "muda a consulta infantil para 220", { "Consulta infantil": 22000, Drenagem: 10000 }],
  ])("pelo nome inteiro, muda na hora (%s: %s + %s)", (pack, story, answer, want) => {
    const { next, asks } = run(pack, story, answer);
    expect([seen(next), asks]).toEqual([want, []]);
  });
});

describe("item por mês com valor sem duração", () => {
  it.each([
    ["acompanhamento 3 meses 600, consulta 200", ["3 meses por R$ 250,00"], { 3: 25000 }],
    ["acompanhamento 1 mês 220, 3 meses 600, consulta 200", ["1 mês por R$ 250,00", "3 meses por R$ 250,00"], { 1: 25000, 3: 60000 }],
  ])("%s + acompanhamento 250: pergunta de qual duração é", (story, options, want) => {
    const { first, next, tap, asks } = run("nutri", story, "acompanhamento 250");
    expect([seen(next), asks]).toEqual([seen(first), [["Em Acompanhamento, R$ 250,00 é de qual duração?", ...options]]]);
    expect(seen(tap(0)).Acompanhamento).toEqual(want);
  });
});
