/** Assistente na loja de saúde: a linha que avisa, os assuntos de pacientes e o texto que não fica na aba. Gente inventada. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }) }));
vi.mock("@/app/painel/assistente/actions", () => ({ addGuideItems: vi.fn(), turnOnGuideService: vi.fn() }));
vi.mock("@/app/painel/assistente/deed-actions", () => ({ doDeeds: vi.fn(), undoDeeds: vi.fn(), doReady: vi.fn() }));
vi.mock("@/app/painel/assistente/review-actions", () => ({ turnOffOnRequest: vi.fn(), undoOffOnRequest: vi.fn() }));

import { AnswerView } from "@/components/painel/guide/answer";
import { StoreGuide } from "@/components/painel/guide/guide";
import { START, takePlan, type GuideState } from "@/components/painel/guide/guide-state";
import { commonTopics, topicsOf } from "@/components/painel/guide/guide-topics";
import { PlanView } from "@/components/painel/guide/plan";
import { kept } from "@/components/painel/guide/use-guide";
import type { GuidePlan } from "@/lib/store-guide/types";

const NOTE = "Não escreva dados de pacientes aqui.";
const none = () => {};
const nutri = { photoReading: true, vehicles: false, service: true, discreet: true, clients: true, month: { course: false, monthly: true } };
const doces = { photoReading: true, vehicles: false, service: false };
const plan: GuidePlan = { heard: "Você atende em consultório.", lead: "items", advice: "Confira.", asks: [], items: [{ id: "a", name: "Consulta", description: "", section: "", why: "", fix: { mode: "fixed", price: 20000 }, asks: [], minutes: null, leadDays: null, exists: false, existsId: null }], works: [], steps: [], asService: null, source: "ai" };
const state = (o: Partial<GuideState> = {}): GuideState => ({ ...takePlan({ ...START }, { story: "sou nutricionista, consulta 200", turns: [] }, plan), ...o });

describe("a linha que avisa", () => {
  const home = (place: typeof nutri | typeof doces, trade: "health" | "sweets") => renderToStaticMarkup(createElement(StoreGuide, { storeId: "s", trade, place, publicHref: null, ai: true, support: "https://exemplo.test" }));
  const inPlan = (place: typeof nutri | typeof doces) => renderToStaticMarkup(createElement(PlanView, { s: state(), plan, trade: "health", place, errors: {}, round: 1, busy: false, onState: none, onAsk: none, onBack: none }));
  const answer = (note?: string) => renderToStaticMarkup(createElement(AnswerView, { answered: { question: "como cobro?", from: "tell", reply: { answer: "Assim.", topics: ["pix"], support: false, source: "rules" } }, more: "", changes: false, plan: false, support: "https://exemplo.test", note, waiting: false, problem: null, onMore: none, onSend: none, onBack: none, onPlan: none, onCancel: none, onRetry: none }));
  it("aparece em cada campo de escrever da loja de saúde, ligada ao campo", () => {
    for (const html of [home(nutri, "health"), inPlan(nutri), answer(NOTE)]) {
      expect(html.split(NOTE)).toHaveLength(2);
      const id = new RegExp(`id="([^"]+)"[^>]*>(?:<svg[\\s\\S]*?</svg>)?\\s*${NOTE}`).exec(html)?.[1];
      expect(id).toBeTruthy();
      expect(html).toMatch(new RegExp(`<textarea[^>]*aria-describedby="[^"]*${id}`));
    }
  });
  it("nas outras lojas não aparece", () => {
    for (const html of [home(doces, "sweets"), inPlan(doces), answer()]) expect(html).not.toContain("pacientes aqui");
  });
});

describe("os assuntos da tela", () => {
  it("quem tem pacientes vê os dela primeiro; as outras não", () => {
    const ids = commonTopics("health", nutri).map((t) => t.id);
    expect(ids.slice(0, 2)).toEqual(["paciente-novo", "paciente-volta"]);
    expect(ids.length).toBeLessThanOrEqual(6);
    expect(topicsOf("health", nutri).filter((t) => t.id.startsWith("paciente"))).toHaveLength(5);
    expect(topicsOf("health", { ...nutri, clients: false }).filter((t) => t.id.startsWith("paciente"))).toEqual([]);
    expect(topicsOf("sweets", doces).filter((t) => t.id.startsWith("paciente"))).toEqual([]);
  });
  it("a escola vê o curso; a nutricionista, o por mês", () => {
    const has = (month: { course: boolean; monthly: boolean }) => topicsOf("other", { ...nutri, month }).map((t) => t.id).filter((id) => /^(?:curso|por-mes|matricula)$/.test(id));
    expect(has({ course: true, monthly: false })).toEqual(["curso", "matricula"]);
    expect(has(nutri.month)).toEqual(["por-mes"]);
  });
});

describe("o que fica guardado na aba", () => {
  const about = "Maria está com 82 kg e diabetes";
  it("na loja de saúde, o texto que fala de uma pessoa não fica", () => {
    const states: GuideState[] = [
      { ...START, story: about },
      state({ change: about }),
      state({ more: about }),
      state({ talk: { story: about, turns: [] } }),
      state({ talk: { story: "consulta 200", turns: [{ question: "", answer: about }] } }),
      state({ replies: { x: { text: about, own: true } } }),
      state({ stage: "answer", answer: { question: about, from: "tell", reply: { answer: "x", topics: [], support: false, source: "rules" } } }),
      state({ edits: { a: { on: true, name: "Consulta da Maria", answers: {} } } }),
    ];
    for (const s of states) {
      expect(kept(s, true)).toBeNull();
      expect(kept(s, false)).toContain("Maria");
    }
  });
  it("o que é da loja continua guardado, e o começo vazio não", () => {
    expect(kept(state(), true)).toContain("consulta 200");
    expect(kept(START, true)).toBeNull();
    expect(kept(START, false)).toBeNull();
  });
});
