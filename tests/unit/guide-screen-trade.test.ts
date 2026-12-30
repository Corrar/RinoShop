/** Assistente por profissão: o que muda na tela. Sem profissão, a tela é a de sempre. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }) }));
vi.mock("@/app/painel/assistente/actions", () => ({ addGuideItems: vi.fn(), turnOnGuideService: vi.fn() }));
vi.mock("@/app/painel/assistente/deed-actions", () => ({ doDeeds: vi.fn(), undoDeeds: vi.fn(), doReady: vi.fn() }));
vi.mock("@/app/painel/assistente/review-actions", () => ({ turnOffOnRequest: vi.fn(), undoOffOnRequest: vi.fn() }));

import { StoreGuide } from "@/components/painel/guide/guide";
import { START, beforeOf, collectPicks, parseGuide, takePlan, type GuideState } from "@/components/painel/guide/guide-state";
import { commonTopics } from "@/components/painel/guide/guide-topics";
import { PlanView } from "@/components/painel/guide/plan";
import { localPlan, localReply } from "@/lib/store-guide/local";
import { craftScreen } from "@/lib/store-guide/trade";
import type { GuidePlan, GuideStore } from "@/lib/store-guide/types";
import { PACKS, type PackId } from "@/lib/trade-packs";

const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("\u00a0", " ").replaceAll("&amp;", "&").replaceAll("&quot;", '"');
const none = () => {};
const place = { photoReading: true, vehicles: false, service: true };
const nutri: GuideStore = { trade: "health", category: "Saúde", service: true, health: true, sellsVehicles: false, existing: [], existingIds: [], sections: [], pack: "nutri" };
const talk = { story: "Montar minha lista de consultas.", turns: [] };
const state = (): GuideState => takePlan(START, talk, localPlan(talk, nutri));
const edit = (s: GuideState, n: number, patch: object): GuideState => ({ ...s, edits: { ...s.edits, [s.plan!.items[n].id]: { ...s.edits[s.plan!.items[n].id], ...patch } } });
const open = (id: PackId | null) => renderToStaticMarkup(createElement(StoreGuide, { storeId: "s", trade: id === "advogado" ? "other" : "health", place, publicHref: null, ai: true, support: "https://example.com", craft: id && craftScreen(PACKS[id]) }));
const view = (s: GuideState, more: object = {}) => renderToStaticMarkup(createElement(PlanView, { s, plan: s.plan!, trade: "health", place, errors: {}, round: 1, busy: false, onState: none, onAsk: none, onBack: none, ...more }));

describe("abertura", () => {
  it("exemplo da profissão no campo e os toques dela; nada de outro ramo", () => {
    const html = open("nutri");
    expect(html).toContain(`placeholder="Ex.: ${PACKS.nutri.story.replaceAll('"', "&quot;")}"`);
    for (const x of ["Montar minha lista de consultas", "Cobrar por mês", "Como o cliente marca um horário?"]) expect(text(html)).toContain(x);
    expect(text(html)).toContain("Peça e eu faço na hora. Ou conte como você atende e tire suas dúvidas.");
    expect(html).not.toMatch(/bolo|marmita|lanche|Cuidador/i);
  });
  it("todo ofício tem de 2 a 3 toques, curtos e sem travessão", () => {
    for (const id of Object.keys(PACKS) as PackId[]) {
      const { taps, change } = craftScreen(PACKS[id]);
      expect(taps.length, id).toBeGreaterThanOrEqual(2);
      expect(taps.length, id).toBeLessThanOrEqual(3);
      for (const t of taps) expect(t.label.length, t.label).toBeLessThanOrEqual(44);
      expect(JSON.stringify(taps)).not.toMatch(/\d/);
      expect(JSON.stringify([taps, change])).not.toMatch(/—|–/);
    }
  });
  it("sem profissão clara: igual a antes", () => {
    const t = text(open(null));
    expect(t).toContain("Peça e eu faço na hora. Ou conte o que você vende e tire suas dúvidas.");
    expect(t).toContain("Ou comece por um destes");
  });
  it("advogado: Trabalhos não entra nas dúvidas comuns", () => {
    expect(commonTopics("other", place).map((x) => x.id)).toContain("trabalhos");
    expect(commonTopics("other", place, true).map((x) => x.id)).not.toContain("trabalhos");
  });
});

describe("sugestão", () => {
  it("a pergunta da profissão responde num toque, sem botão de refazer", () => {
    const t = text(view(state()));
    expect(t).toContain("Como você atende?");
    for (const x of ["No consultório", "Online", "Pular perguntas"]) expect(t).toContain(x);
    expect(t).not.toMatch(/Refazer com as respostas|Outra resposta/);
  });
  it("tempo e volta de costume aparecem num campo para mudar", () => {
    const html = view(state());
    expect(html.match(/<select/g)!.length).toBeGreaterThanOrEqual(2);
    expect(text(html)).toMatch(/Quanto dura\?/);
    expect(text(html)).toMatch(/O cliente volta em/);
    // letra de 16 px e 44 px de toque
    for (const s of html.match(/<select[^>]*>/g)!) expect(s).toMatch(/h-11[^"]*text-\[16px\]|text-\[16px\][^"]*h-11/);
  });
  it("o que a pessoa troca vai para a loja e para a próxima pergunta", () => {
    const s = edit(state(), 0, { minutes: 45, returnDays: null, answers: { price: "180" } });
    const only = edit(edit(s, 1, { on: false }), 2, { on: false });
    const got = collectPicks(only);
    expect(got.ok && got.picks).toMatchObject([{ minutes: 45, returnDays: null }]);
    expect(beforeOf(only)!.items[0]).toMatchObject({ minutes: 45, returnDays: null, common: true });
    // e continua ao guardar e abrir de novo
    expect(parseGuide(JSON.stringify(only)).edits).toEqual(only.edits);
    // a resposta nova não desfaz o que ela escolheu
    const t = { ...talk, turns: [{ question: s.plan!.asks[0].question, answer: "Online" }], before: beforeOf(only)! };
    const next = takePlan(only, t, localReply(t, nutri) as GuidePlan);
    const again = collectPicks(next);
    expect(again.ok && again.picks).toMatchObject([{ minutes: 45, description: expect.stringContaining("Atendimento online.") }]);
    expect(again.ok && (again.picks[0].returnDays ?? null)).toBeNull();
  });
  it("os que a pessoa não falou vêm desmarcados", () => {
    const beauty = { ...nutri, trade: "beauty" as const, health: false, pack: "unhas" as const };
    const s = takePlan(START, talk, localPlan({ story: "faço unha", turns: [] }, beauty));
    expect(Object.values(s.edits).map((e) => e.on)).toEqual([true, true, true, false, false, false]);
    expect(parseGuide(JSON.stringify({ ...s, edits: {} })).edits).toEqual(s.edits);
  });
  it("o exemplo de mudança é da profissão", () => {
    expect(view(state(), { craft: craftScreen(PACKS.psico) })).toContain("também faço");
    expect(view(state())).toContain("também atendo em casa");
  });
});
