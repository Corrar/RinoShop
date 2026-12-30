/** Assistente em uso: o que quebrou usando a tela como cada tipo de loja. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }) }));

import { AskBox } from "@/components/painel/guide/ask-box";
import { DoneView } from "@/components/painel/guide/done";
import { focusFirst } from "@/components/painel/guide/focus";
import { askExamples, changeExample, storyExamples } from "@/components/painel/guide/guide-examples";
import { commonTopics } from "@/components/painel/guide/guide-topics";
import { Thinking } from "@/components/painel/guide/parts";
import { SaveBar } from "@/components/painel/guide/save-bar";
import { WorksCard } from "@/components/painel/guide/ways";
import { SERVICE_KINDS } from "@/lib/service-kinds";
import { STEP_INFO } from "@/lib/store-guide/steps";
import type { GuidePlan, GuideWork } from "@/lib/store-guide/types";
import { fitShots, readWorkDraft } from "@/lib/store-guide/work-draft";

const TRADES = ["sweets", "food", "fashion", "retail", ...SERVICE_KINDS.map((k) => k.id)] as const;
const none = () => {};
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const place = { photoReading: true, vehicles: false, service: true };
const work = (o: Partial<GuideWork> = {}): GuideWork => ({ title: "Progressiva", kind: "BEFORE_AFTER", tip: "Do mesmo lugar.", shots: ["Antes de começar", "O cabelo de frente", "O cabelo de costas"], text: "", ...o });
const plan = (o: Partial<GuidePlan> = {}): GuidePlan => ({ heard: "Você troca chuveiro.", lead: "items", advice: "", asks: [], items: [], works: [], steps: [], asService: null, source: "rules", ...o });

describe("garagem", () => {
  it("histórias, dúvidas e exemplo de mudança falam de veículo, não de cardápio nem de presente", () => {
    const said = [...storyExamples("retail", { vehicles: true }), ...askExamples("retail", { vehicles: true })].map((e) => `${e.label} ${e.text}`).join(" ");
    expect(said).toMatch(/carros/i);
    expect(said).not.toMatch(/caneca|convite|tamanho e cor|produto não vai/i);
    const common = commonTopics("retail", { service: false, vehicles: true });
    expect(common[0].id).toBe("veiculos");
    expect(common.length).toBeGreaterThanOrEqual(4);
    expect(common.map((t) => t.id)).not.toContain("cardapio-inteiro");
    expect(common.map((t) => t.id)).not.toContain("entrega");
    expect(changeExample("retail", { vehicles: true })).not.toMatch(/quilo/);
  });
  it("loja comum continua com as dela", () => {
    expect(storyExamples("retail").map((e) => e.label)).toContain("Presentes");
    expect(commonTopics("retail", { service: false, vehicles: false }).map((t) => t.id)).toContain("cardapio-inteiro");
  });
});

describe("exemplo do campo de mudança", () => {
  it("é do ramo e cabe em uma linha no celular", () => {
    for (const t of TRADES) {
      expect(changeExample(t), t).toMatch(/^Ex\.: /);
      expect(changeExample(t).length, t).toBeLessThanOrEqual(29);
    }
    expect(changeExample("install")).not.toMatch(/quilo/);
    expect(changeExample("other")).not.toMatch(/quilo/);
  });
});

describe("antes e depois", () => {
  it("o cadastro só aceita duas fotos: a lista também", () => {
    expect(fitShots("BEFORE_AFTER", work().shots)).toEqual(["Antes de começar", "O cabelo de frente"]);
    expect(fitShots("GALLERY", work().shots)).toHaveLength(3);
    const html = text(renderToStaticMarkup(createElement(WorksCard, { plan: plan({ works: [work()] }) })));
    expect(html).toContain("O cabelo de frente");
    expect(html).not.toContain("O cabelo de costas");
    expect(readWorkDraft(JSON.stringify(work()))?.shots).toHaveLength(2);
  });
});

describe("pronto, sem nenhum trabalho mostrado", () => {
  const done = (o: object, p: Partial<GuidePlan> = {}) => renderToStaticMarkup(createElement(DoneView, { saved: { added: 2, skipped: [] }, plan: plan(p), place, publicHref: null, onAgain: none, ...o }));
  it("chama para mostrar um trabalho, uma vez só", () => {
    expect(done({ noWorks: true })).toContain(`href="${STEP_INFO.works.href}"`);
    expect(done({ noWorks: true }, { steps: [{ id: "works", why: "" }] }).split(`href="${STEP_INFO.works.href}"`)).toHaveLength(2);
    expect(done({ noWorks: true }, { works: [work()] }).split("Mostrar um trabalho")).toHaveLength(1);
    expect(done({})).not.toContain(STEP_INFO.works.href);
  });
  it("não promete pedido", () => {
    expect(text(done({}))).not.toMatch(/mais faz o cliente pedir/);
  });
});

describe("foco de quem ouve a tela", () => {
  const el = (ok: boolean) => {
    const e = { isConnected: true, focus: () => void (ok && (now = e)) };
    return e;
  };
  let now: unknown = null;
  it("vai para o primeiro que aceita, pulando o que saiu da tela e o desligado", () => {
    const [gone, off, good, later] = [{ ...el(true), isConnected: false }, el(false), el(true), el(true)];
    expect(focusFirst([null, gone, off, good, later], () => now)).toBe(true);
    expect(now).toBe(good);
    expect(focusFirst([undefined, off], () => now)).toBe(false);
  });
  it("a espera e o botão de enviar têm por onde ser achados", () => {
    const wait = renderToStaticMarkup(createElement(Thinking, {}));
    expect(wait).toMatch(/data-guide-wait/);
    expect(wait).toMatch(/tabindex="-1"/i);
    expect(renderToStaticMarkup(createElement(AskBox, { id: "x", label: "x", value: "a", max: 10, placeholder: "", button: "Enviar", onChange: none, onSend: none }))).toMatch(/data-guide-send/);
  });
});

describe("celular deitado", () => {
  const bar = (o: object) => renderToStaticMarkup(createElement(SaveBar, { count: 1, waiting: false, saving: false, problem: null, onSave: none, onCancel: none, onRetry: none, onClose: none, ...o }));
  it("a barra não cobre a tela baixa, a não ser que tenha algo a dizer", () => {
    expect(bar({})).toContain("max-height:480px");
    expect(bar({ waiting: true })).not.toContain("max-height:480px");
    expect(bar({ wrong: "Falta completar 1 item." })).not.toContain("max-height:480px");
  });
});
