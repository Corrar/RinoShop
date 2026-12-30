/** Ordens ligadas ao Assistente: antes de gastar a IA, pela IA com a mesma conferência, e no meio da conversa sem mexer no que não é da loja. */
import { describe, expect, it, vi } from "vitest";
import { requestGuide } from "@/lib/store-guide/client";
import { cleanPlan } from "@/lib/store-guide/clean";
import { guideText, guideTool } from "@/lib/store-guide/agent";
import { itemStory } from "@/lib/store-guide/carried";
import type { DeedPlace } from "@/lib/store-guide/deeds/types";
import { handleGuide, type GuideDeps } from "@/lib/store-guide/handle";
import { localReply } from "@/lib/store-guide/local";
import { isDeeds, type GuideBeforeItem, type GuideReply, type GuideStore, type GuideTalk } from "@/lib/store-guide/types";
import { barbeiro, brief, nutri, place, item } from "./deeds-kit";

vi.mock("server-only", () => ({}));
const store = (p: DeedPlace): GuideStore => ({ trade: "health", category: "Saúde", service: true, health: true, sellsVehicles: false, existing: p.items.map((i) => i.name), existingIds: p.items.map((i) => i.id), sections: ["Consultas"], pack: "nutri" });
const deps = (p: DeedPlace, raw: unknown = null) => {
  const d = {
    enabled: vi.fn(() => raw !== null), active: async () => true, tries: async () => true, shop: async () => store(p), deeds: vi.fn(async () => p), limit: vi.fn(async () => true), back: vi.fn(async () => {}),
    ask: vi.fn(async () => raw), clean: cleanPlan, local: localReply,
  };
  return d satisfies GuideDeps;
};
const ask = async (d: ReturnType<typeof deps>, body: Partial<GuideTalk>) => (await handleGuide({ id: "u", role: "MERCHANT" }, { length: 500, read: async () => ({ turns: [], ...body }) }, d)).json as GuideReply;
const said = (r: GuideReply, p: DeedPlace) => (isDeeds(r) ? brief(r.orders, p) : null);
const row = (name: string, price?: number): GuideBeforeItem => ({ name, description: "", section: "", fix: { mode: "fixed", ...(price ? { price } : {}) }, minutes: null, leadDays: null, on: true });

describe("ordem numa conversa nova", () => {
  it.each([
    ["muda a consulta para 200", "Consulta=200"],
    ["Mude a consulta para R$ 200", "Consulta=200"],
    ["consulta 200", "?Mudar|Deixar como está"],
    ["Fecho sexta à tarde", "?Só esta sexta, 1 de janeiro|Toda sexta|Deixar como está"],
    ["muda a consulta para 180", "=Consulta já custa R$ 180,00."],
  ])("%s", async (story, want) => {
    const d = deps(nutri, {});
    const r = await ask(d, { story });
    expect(said(r, nutri)).toBe(want);
    // na hora, sem gastar a IA
    expect(d.ask).not.toHaveBeenCalled();
    expect(d.limit).not.toHaveBeenCalled();
  });
  it.each(["Atendo consulta 180 e retorno 80 e quero crescer", "como mudo o preço da consulta?", "monta minha lista de consultas", "consulta 200, drenagem 90"])("não é ordem: %s", async (story) => {
    expect(isDeeds(await ask(deps(nutri), { story }))).toBe(false);
  });
  it("o item que veio do cadastro não vira ordem", async () => {
    const story = `${itemStory({ name: "Consulta", description: "", minutes: null, returns: null, price: "180,00" })}\nagora é 200`;
    const d = deps(nutri);
    // a loja é lida só para dizer o preço de hoje do item que já existe: nada muda sem o toque
    expect(await ask(d, { story })).toMatchObject({ items: [{ exists: true }] });
  });
  it("sem conseguir ler a loja, segue o caminho de sempre", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const d = { ...deps(nutri), deeds: async () => Promise.reject(new Error("banco")) };
    expect("items" in ((await handleGuide({ id: "u", role: "MERCHANT" }, { length: 500, read: async () => ({ story: "consulta 200" }) }, d)).json as object)).toBe(true);
  });
});

describe("ordem com uma sugestão na tela", () => {
  const talk = (answer: string, items: GuideBeforeItem[], question = ""): Partial<GuideTalk> => ({ story: "faço drenagem 90 e massagem 120", turns: [{ question, answer }], before: { lead: "items", items, works: [], steps: [] } });
  const screen = [row("Drenagem", 9000), row("Massagem", 12000)];
  it.each([
    ["muda a consulta para 200", "Consulta=200"],
    ["esconde o plano alimentar", "-Plano alimentar"],
    ["fecho dia 5 de janeiro", "fecha 2027-01-05"],
  ])("fala do que já está na loja: %s", async (text, want) => {
    expect(said(await ask(deps(nutri), talk(text, screen)), nutri)).toBe(want);
  });
  it("item que já existe e aparece na sugestão como já cadastrado", async () => {
    expect(said(await ask(deps(nutri), talk("a consulta agora é 200", [...screen, row("Consulta", 18000)])), nutri)).toBe("Consulta=200");
  });
  it.each(["tira a consulta", "esconde a consulta", "apaga a consulta"])("na sugestão e na loja: %s pergunta de onde", async (text) => {
    const r = await ask(deps(nutri), talk(text, [row("Drenagem", 9000), row("Consulta", 20000)]));
    expect(said(r, nutri)).toBe("?Só desta lista|Esconder da loja|Deixar como está");
    expect(isDeeds(r) && r.orders.asks[0].options[0]).toMatchObject({ deeds: [], drop: "Consulta" });
  });
  it("tirar dois, um só da loja: só pergunta do que está nos dois", async () => {
    expect(said(await ask(deps(nutri), talk("tira a consulta e o plano alimentar", [row("Drenagem", 9000), row("Consulta", 20000)])), nutri)).toBe("-Plano alimentar; ?Só desta lista|Esconder da loja|Deixar como está");
  });
  it.each(["muda a drenagem para 100", "coloca pilates 90", "tira a massagem", "muda para 100", "a drenagem e a consulta para 200", "coloca uma avaliação 150"])("é da sugestão: %s", async (text) => {
    expect(isDeeds(await ask(deps(nutri), talk(text, screen)))).toBe(false);
  });
  it("o mesmo nome por metade nos dois lados é da sugestão", async () => {
    const p = place([item("Corte masculino", 35)]);
    expect(isDeeds(await ask(deps(p), talk("muda o corte para 45", [row("Corte infantil", 3000)])))).toBe(false);
  });
  it("resposta a uma pergunta nunca é ordem", async () => {
    const d = deps(nutri);
    expect(isDeeds(await ask(d, talk("consulta 200", screen, "Qual é o preço?")))).toBe(false);
    expect(d.deeds).not.toHaveBeenCalled();
  });
});

const NONE = { item: "", name: "", value: -1, minutes: -1, months: [], day: "", endDay: "", weekday: -1, start: "", end: "" };
const raw = (orders: object[], items: object[] = []) => ({ possible: true, message: "", kind: "sugestao", reply: "", topics: [], support: false, heard: "", lead: "items", advice: "", service: "", asks: [], items, works: [], steps: [], orders: orders.map((o) => ({ ...NONE, ...o })) });
describe("ordem pela IA", () => {
  const story = "sobre a consulta, bora mexer no valor dela e botar em 200 reais na lojinha";
  const clean = (text: string, orders: object[], p = nutri, items: object[] = []) => cleanPlan({ story: text, turns: [] }, store(p), raw(orders, items), p);
  it("o que não foi dito vem como -1 e vazio, e a conferência é a mesma", () => {
    const r = clean("bora mexer na consulta e botar 200 reais", [{ do: "price", item: "Consulta", value: 200 }])!;
    expect(said(r, nutri)).toMatch(/Consulta=200|\?Mudar/);
    expect(r).toMatchObject({ source: "ai" });
  });
  it("valor que ela não escreveu, item que não é da loja: as ordens não valem", () => {
    for (const o of [{ do: "price", item: "Consulta", value: 250 }, { do: "price", item: "Massagem", value: 200 }, { do: "hide", item: "Retorno" }]) {
      const r = clean(story, [o]);
      expect(r && isDeeds(r)).toBeFalsy();
    }
  });
  it("dois preços na frase viram pergunta: a IA pode ter trocado os dois", () => {
    const text = "muda aí o corte e a barba, um para 45 e a outra para 30";
    const r = clean(text, [{ do: "price", item: "Corte", value: 45 }, { do: "price", item: "Barba", value: 30 }], barbeiro)!;
    expect(isDeeds(r) && r.orders.deeds).toEqual([]);
    expect(isDeeds(r) && r.orders.asks[0]).toMatchObject({ question: "Quer que eu faça agora?", options: [{ label: "Mudar" }, { label: "Deixar como está" }] });
  });
  it("preço escrito que nenhuma ordem usou, ou ordem que não se provou: diz que sobrou uma parte", () => {
    const r = clean("muda o corte para 45 e o bigode para 30", [{ do: "price", item: "Corte", value: 45 }, { do: "price", item: "Bigode", value: 30 }], barbeiro);
    expect(r === null || !isDeeds(r) || r.orders.missed).toBe(true);
    const some = clean("esconde a barba, o corte infantil por 30", [{ do: "hide", item: "Barba" }], barbeiro)!;
    expect(isDeeds(some) && some.orders.missed).toBe(true);
  });
  it("sem a loja (não podia ser ordem), o campo é ignorado", () => {
    expect(cleanPlan({ story, turns: [] }, store(nutri), raw([{ do: "price", item: "Consulta", value: 200 }]))).toBeNull();
  });
  it("a IA recebe o dia de hoje só quando pode ser ordem, e a ferramenta pede todos os campos", async () => {
    const d = deps(nutri, {});
    await ask(d, { story: "Faço atendimento de crianças e adultos no consultório" });
    expect(d.ask).toHaveBeenCalledWith(expect.anything(), expect.anything(), undefined, nutri);
    const t = { story, turns: [] };
    expect(guideText(t, store(nutri), nutri)).toContain('"hoje":"2026-12-30"');
    expect(guideText(t, store(nutri))).not.toContain('"hoje"');
    expect((guideTool.input_schema as { required: string[] }).required).toContain("orders");
  });
});

it("o navegador só aceita ordens no formato certo", async () => {
  const good = { orders: { deeds: [], asks: [], already: [], missed: false }, source: "rules" };
  const get = async (json: unknown) => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(json)));
    const r = await requestGuide({ story: "consulta 200", turns: [] }, new AbortController().signal);
    vi.unstubAllGlobals();
    return r;
  };
  expect(await get(good)).toEqual(good);
  for (const orders of [null, {}, { ...good.orders, deeds: "x" }, { ...good.orders, missed: 1 }]) expect(await get({ ...good, orders })).toMatchObject({ error: expect.any(String) });
});
