/** A tela mostra que o Assistente faz: exemplos com o que a loja tem, o que já deixou pronto e um próximo passo só. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }) }));
vi.mock("@/app/painel/assistente/actions", () => ({ addGuideItems: vi.fn(), turnOnGuideService: vi.fn() }));
vi.mock("@/app/painel/assistente/deed-actions", () => ({ doDeeds: vi.fn(), undoDeeds: vi.fn(), doReady: vi.fn() }));
vi.mock("@/app/painel/assistente/review-actions", () => ({ turnOffOnRequest: vi.fn(), undoOffOnRequest: vi.fn() }));

import { StoreGuide } from "@/components/painel/guide/guide";
import { NextStep, nextOf } from "@/components/painel/guide/next-step";
import { TellView } from "@/components/painel/guide/tell";
import { readDeeds } from "@/lib/store-guide/deeds/read";
import { orderExamples } from "@/lib/store-guide/deeds/ready";
import { craftScreen } from "@/lib/store-guide/trade";
import type { StoreReview } from "@/lib/store-review/types";
import { PACKS } from "@/lib/trade-packs";
import { barbeiro, brief, doces, eletricista, item, nutri, pet, place } from "./deeds-kit";

const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("\u00a0", " ");
const none = () => {};
const review: StoreReview = { checked: 9, findings: [{ id: "sem-foto", weight: "hurts", title: "3 itens sem foto", why: "O cliente não vê como é.", label: "Colocar fotos", href: "/painel/produtos?filtro=semfoto" }, { id: "frete", weight: "better", title: "Sem taxa de entrega", why: "x", label: "Abrir", href: "/painel/loja" }] };

describe("exemplos do que ele faz", () => {
  it("com os itens e a agenda da loja, em número redondo", () => {
    const labels = (p: typeof nutri) => orderExamples(p).map((e) => e.label.replaceAll("\u00a0", " "));
    expect(labels(nutri)).toEqual(["Mude Consulta para R$ 200", "Fecho sexta à tarde"]);
    expect(labels(barbeiro)).toEqual(["Mude Corte para R$ 40", "Fecho sexta à tarde"]);
    expect(labels(doces)).toEqual(["Mude Bolo de pote para R$ 13", "Acabou Brigadeiro"]);
  });
  it("todo exemplo é mesmo entendido como ordem, sem sobrar nada", () => {
    for (const p of [nutri, barbeiro, doces, eletricista, pet, place([item("Corte", 35), item("Barba", 25)], { agenda: false, timed: false })])
      for (const e of orderExamples(p)) {
        const r = readDeeds(e.text, p);
        expect(r && !r.missed && r.deeds.length + r.asks.length > 0, `${e.text}: ${brief(r, p)}`).toBe(true);
      }
  });
  it("loja sem nada ainda não promete o que não dá para fazer", () => {
    expect(orderExamples(place([], { agenda: false, timed: false }))).toEqual([]);
    expect(orderExamples(place([item("Palestra", 0, { lock: "quote" })], { agenda: false }))).toEqual([]);
  });
});

describe("abertura", () => {
  const screen = (more: object = {}) => renderToStaticMarkup(createElement(StoreGuide, { storeId: "s", trade: "health", place: { photoReading: true, vehicles: false, service: true }, publicHref: "/loja/x", ai: true, support: "https://exemplo.test", craft: craftScreen(PACKS.nutri), review, orders: orderExamples(nutri), ...more }));
  it("a frase, o campo e os exemplos dizem que ele faz", () => {
    const html = screen();
    const t = text(html);
    expect(t).toContain("Peça e eu faço na hora.");
    expect(html.replaceAll("\u00a0", " ")).toContain('placeholder="Ex.: Mude Consulta para R$ 200"');
    for (const x of ["Mude Consulta para R$ 200", "Fecho sexta à tarde", "Montar minha lista de consultas"]) expect(t).toContain(x);
    expect(html).not.toMatch(/—|–/);
  });
  it("tocar no exemplo escreve na caixa: nada muda antes de enviar", () => {
    expect(screen()).toMatch(/<button type="button" aria-pressed="false"[^>]*>Mude/);
  });
  it("o que já deixou pronto vem depois da caixa, com um botão só", () => {
    const t = text(screen({ ready: { deeds: [{ kind: "return", id: "consulta", from: null, to: 30 }], rows: [{ title: "Consulta", text: "volta em 30 dias" }] } }));
    expect(t.indexOf("Enviar")).toBeGreaterThan(0);
    expect(t.indexOf("Já deixei pronto")).toBeGreaterThan(t.indexOf("Enviar"));
    expect(t).toContain("Fazer tudo");
    expect(t).not.toContain("Próximo passo");
  });
  it("na espera, os cartões continuam montados, fora da vista", () => {
    const html = renderToStaticMarkup(createElement(TellView, { story: "consulta 200", examples: [], seen: false, waiting: true, problem: null, cards: createElement("p", null, "cartão"), onStory: none, onSend: none, onSee: none, onCancel: none, onRetry: none }));
    expect(html).toMatch(/<div hidden="" class=""><p>cartão<\/p><\/div>/);
  });
});

describe("próximo passo", () => {
  it("um só: o que mais atrapalha, ou ver a loja", () => {
    expect(nextOf(review, "/loja/x")).toEqual({ title: "3 itens sem foto", label: "Colocar fotos", href: "/painel/produtos?filtro=semfoto" });
    expect(nextOf({ findings: [], checked: 9 }, "/loja/x")?.href).toBe("/loja/x");
    expect(nextOf(null, null)).toBeNull();
    const html = renderToStaticMarkup(createElement(NextStep, { next: nextOf(review, null)! }));
    expect(text(html)).toContain("Próximo passo|3 itens sem foto");
    expect(html).toContain("min-h-14");
  });
});
