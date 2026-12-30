/** O ajudante na tela "Peças": um cartão por vez, a frase que vira confirmação e as folhas de preço. */
import { createElement, type ComponentProps, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/app/painel/produtos/actions", () => ({ toggleProductAvailable: vi.fn() }));
vi.mock("@/app/painel/produtos/piece-actions", () => ({ restockPiece: vi.fn(), sellPiece: vi.fn(), undoPiece: vi.fn() }));
vi.mock("@/app/painel/produtos/agent-actions", () => ({ applyMoves: vi.fn(), undoMoves: vi.fn(), cutPrices: vi.fn() }));
vi.mock("@/app/painel/produtos/auto-actions", () => ({ saveAuto: vi.fn(), undoAuto: vi.fn() }));
// a janela mora no corpo da página, que aqui não existe
vi.mock("react-dom", async (original) => ({ ...(await original<typeof import("react-dom")>()), createPortal: (node: ReactNode) => node }));
vi.stubGlobal("document", { body: {} });

import { AutoSheet, StaleSheet } from "@/components/painel/pieces/helper/price-sheets";
import { SayCard, Unclear, sayAloud } from "@/components/painel/pieces/helper/say-card";
import { pieceRow, type PieceSource } from "@/components/painel/pieces/list";
import { PiecesList } from "@/components/painel/pieces/pieces-list";
import { MoreSheet } from "@/components/painel/pieces/sheets";
import type { NextStep, Said } from "@/lib/piece-agent/types";
import { axisGroup, presetSizes } from "@/lib/variants";

const SHOP = { categorySlug: "moda", offersServices: false };
const SIZE = axisGroup("size", presetSizes[0].sizes.slice(1, 4));
const [P, M] = SIZE.choices;
const piece = (id: string, name: string, sized = false, over: Partial<PieceSource> = {}) =>
  pieceRow({ id, name, section: "Blusas", tags: "", imageUrl: null, available: true, stock: 2, price: 8990, promoPrice: null, priceType: "FIXED", measure: null, course: null, comboItems: [], leadTimeDays: null, options: sized ? [SIZE] : [], ...over }, sized ? SIZE.choices.map((c) => ({ s: c.id, c: "", q: 1 })) : null, SHOP, "👚");
const rows = [piece("a", "Blusa preta", true), piece("b", "Bolsa"), piece("c", "Vestido floral", true)];
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("\u00a0", " ");
const step = (over: Partial<NextStep>): NextStep => ({ key: "count", mark: "m1", title: "3 peças sem quantidade", text: "O cliente pode pedir um tamanho que já acabou.", button: "Contar", images: [], go: { open: "count" }, ...over });
const list = (over: Partial<ComponentProps<typeof PiecesList>> = {}) =>
  renderToStaticMarkup(createElement(PiecesList, { pieces: rows, tab: "venda", search: "", toCount: false, notice: null, steps: [], quiet: [], auto: { on: false, pct: 20, items: [] }, full: false, photo: false, storeSlug: "loja-teste", asks: false, canRead: true, ...over }));

describe("um cartão por vez", () => {
  const steps = [step({ key: "waiting", mark: "w", title: "Blusa preta", text: "4 clientes pediram.", button: "Repor", go: { open: "restock", id: "a" } }), step({})];
  it("só o primeiro, com um botão e o Agora não de 44 px", () => {
    const h = list({ steps });
    expect(text(h)).toContain("|4 clientes pediram.|Repor|");
    expect(h).not.toContain("sem quantidade");
    expect(h).toMatch(/aria-label="Agora não"[^>]*size-11/);
  });
  it("o que trava a venda passa na frente; limite e conferência ficam por último", () => {
    const stuck = { key: "stuck" as const, title: "Ninguém consegue pedir", text: "Acabou.", href: "/x" };
    expect(list({ steps, notice: stuck })).not.toContain("clientes pediram");
    const limit = { key: "limit" as const, title: "Você chegou às 20 peças do plano", text: "Aumente.", href: "/painel/plano" };
    expect(list({ steps, notice: limit })).not.toContain("do plano");
    expect(list({ notice: limit })).toContain("do plano");
  });
  it("contando, nada disputa a tela", () => {
    const left = [piece("d", "Camisa", false, { options: [SIZE], stock: null })];
    expect(list({ steps, pieces: left, toCount: true })).not.toContain("Agora não");
  });
});

describe("a frase na busca", () => {
  it("o campo ensina com um exemplo curto", () => {
    expect(list()).toContain('placeholder="Buscar ou dizer: vendi a blusa M"');
  });
  it("vira um cartão para confirmar, no lugar da lista e da sugestão", () => {
    const h = list({ search: "vendi a blusa preta M", steps: [step({})] });
    expect(text(h)).toContain("|Confirmar|");
    expect(text(h)).toMatch(/Blusa preta, M/);
    for (const x of ["Vestido floral", "Agora não", "À venda"]) expect(h, x).not.toContain(x);
    expect(h).toMatch(/aria-live="polite"[^>]*>[^<]*Blusa preta/);
  });
  it("busca comum continua lista", () => {
    const h = list({ search: "vestido" });
    expect(h).toContain("Vestido floral");
    expect(text(h)).not.toContain("Confirmar");
  });
  const card = (said: Said, errors: string[] = [], rest = false) =>
    said.kind === "moves" ? renderToStaticMarkup(createElement(SayCard, { box: { current: null }, said, rows, errors, notes: [], rest, busy: false, onConfirm: () => {}, onPick: () => {}, onClose: () => {} })) : "";
  const sell = { do: "sell" as const, id: "a", key: { s: M.id, c: "" }, qty: 1 };
  it("várias mudanças, um botão só", () => {
    const h = card({ kind: "moves", moves: [sell, { do: "sell", id: "b", key: null, qty: 1 }], doubts: [] });
    expect(h.match(/<button/g)).toHaveLength(1);
    expect(text(h)).toContain("|Confirmar 2|");
  });
  it("na dúvida só há opções para tocar: nada para confirmar", () => {
    const size = card({ kind: "moves", moves: [sell], doubts: [{ ask: "key", id: "c", keys: [P, M].map((x) => ({ s: x.id, c: "" })), move: { do: "sell", id: "c", qty: 1 } }] });
    expect(text(size)).toContain(`|Qual tamanho?|${P.name}|${M.name}|`);
    expect(size).not.toContain("Confirmar<");
    const which = card({ kind: "moves", moves: [], doubts: [{ ask: "piece", ids: ["a", "c"], move: { do: "sell" } }] });
    expect(which.match(/<button/g)).toHaveLength(2);
    expect(text(which)).toContain("Qual peça?");
  });
  it("falha parcial: diz o que falhou e deixa fechar", () => {
    const h = card({ kind: "moves", moves: [sell], doubts: [] }, ["Acabou este tamanho."], true);
    for (const x of ["Esta não deu certo", "Acabou este tamanho.", "Tentar de novo", 'aria-label="Fechar"']) expect(h).toContain(x);
    expect(sayAloud({ kind: "moves", moves: [sell], doubts: [] }, rows, ["Acabou este tamanho."], [], null)).toContain("Acabou este tamanho.");
  });
  it("quando as regras não fecham: Entender, esperar com Cancelar e texto humano", () => {
    const line = (now: "busy" | "lost" | "fail" | "off" | null) => text(renderToStaticMarkup(createElement(Unclear, { now, notes: [], onAsk: () => {}, onCancel: () => {}, onCount: () => {} })));
    expect(line(null)).toContain("|Entender|");
    expect(line("busy")).toMatch(/Lendo.*\|Cancelar\|/);
    expect(line("lost")).toBe("|Não entendi. Escreva a peça e o tamanho.|");
    expect(line("fail")).toBe("|Não deu para ler agora.|Tentar de novo|");
    // sem leitura hoje: não culpa a pessoa e mostra o caminho
    expect(line("off")).toBe("|Não deu para ler agora. Use Vendi ou Repor na peça.|");
    expect(sayAloud({ kind: "unclear" }, rows, [], [], "off")).toBe("Não deu para ler agora. Use Vendi ou Repor na peça.");
  });
});

describe("o que a frase não fecha", () => {
  const zero = [...rows, piece("z", "Cinto", false, { stock: 0, available: false }), piece("u", "Camisa social", false, { options: [SIZE], stock: null })];
  it("sem quantidade: diz o motivo e já oferece contar, sem mandar ler de novo", () => {
    const t = text(list({ pieces: zero, search: "vendi a camisa social M" }));
    expect(t).toMatch(/Camisa social: falta dizer quantas você tem\.\|Contar\|/);
    expect(t).not.toContain("|Entender|");
  });
  it("parece um pedido que as regras não leem: Entender, e a negação é só busca", () => {
    expect(text(list({ search: "vendi a pretinha M" }))).toContain("|Entender|");
    // nada na frase diz a peça: ler de novo não resolveria
    expect(text(list({ search: "vendi aquela peça bonita da vitrine" }))).not.toContain("|Entender|");
    expect(text(list({ search: "não vendi a blusa preta M" }))).not.toMatch(/\|(Entender|Confirmar)\|/);
  });
  it("com a leitura desligada, não oferece Entender; o que as regras leem continua", () => {
    const t = text(list({ search: "vendi a pretinha M", canRead: false }));
    expect(t).not.toContain("|Entender|");
    expect(t).toContain("Nenhuma peça com");
    expect(text(list({ search: "vendi a blusa preta M", canRead: false }))).toContain("|Confirmar|");
    expect(text(list({ pieces: zero, search: "vendi a camisa social M", canRead: false }))).toContain("|Contar|");
  });
  it("parte da frase de fora: o cartão avisa antes de confirmar", () => {
    const t = text(list({ pieces: zero, search: "vendi a blusa preta M e a camisa social" }));
    expect(t).toContain("|Confirmar|");
    // o motivo já vem como frase inteira
    expect(t).toMatch(/\|[^|]*Camisa social[^|]*\.\|/);
    expect(t).not.toContain("Fica de fora");
  });
});

describe("baixar o preço", () => {
  const noop = () => {};
  const auto = { on: false, pct: 20 as const, items: [] };
  it("todas marcadas, 20% escolhido, de quanto para quanto, e o interruptor desligado", () => {
    const h = renderToStaticMarkup(createElement(StaleSheet, { quiet: [{ id: "b", days: 52, price: 10000 }, { id: "a", days: 50, price: 8990 }, { id: "sumiu", days: 50, price: 1 }], rows, auto, onAuto: noop, onDone: noop, onClose: noop }));
    const t = text(h);
    expect(t).toContain("|Bolsa|há 52 dias|R$ 100,00|R$ 79,90|");
    expect(t).toContain("|Baixar 2 preços|");
    expect(h).toMatch(/type="radio"[^>]*checked=""[^>]*value="20"|value="20"[^>]*checked=""/);
    expect(h).toMatch(/<input[^>]*role="switch"[^>]*>/);
    expect(h.match(/role="switch"[^>]*checked=""/)).toBeNull();
  });
  it("loja que marca vendas há pouco: diz quando ele começa, em vez de prometer e não fazer nada", () => {
    const sheet = (waits: boolean) => text(renderToStaticMarkup(createElement(StaleSheet, { quiet: [{ id: "b", days: 70, price: 10000 }], rows, auto: { ...auto, waits }, onAuto: noop, onDone: noop, onClose: noop })));
    expect(sheet(true)).toContain("Começa quando a loja tiver 45 dias de vendas marcadas.");
    expect(sheet(false)).not.toContain("Começa quando");
    const on = text(renderToStaticMarkup(createElement(AutoSheet, { auto: { ...auto, on: true, waits: true }, rows, onAuto: noop, onClose: noop })));
    expect(on).toContain("Começa quando a loja tiver 45 dias de vendas marcadas.");
  });
  it("o que ele baixou sozinho: ver, desligar e desfazer", () => {
    const sheet = (a: ComponentProps<typeof AutoSheet>["auto"]) => text(renderToStaticMarkup(createElement(AutoSheet, { auto: a, rows, onAuto: noop, onClose: noop })));
    expect(sheet({ on: true, pct: 10, items: ["b"] })).toMatch(/Toda semana, 10%.*\|Bolsa\|.*Desligar\|.*Desfazer\|/);
    const none = sheet({ on: true, pct: 10, items: [] });
    expect(none).toContain("Desligar");
    expect(none).not.toContain("Desfazer");
    expect(sheet({ on: false, pct: 10, items: ["b"] })).not.toContain("Desligar");
  });
  it("em Mais, a linha só existe com o automático ligado", () => {
    const more = (onAuto?: () => void) => renderToStaticMarkup(createElement(MoreSheet, { empty: false, full: false, photo: false, onAuto, onClose: noop }));
    expect(more(noop)).toContain("Baixar preço sozinho: ligado");
    expect(more()).not.toContain("sozinho");
  });
});
