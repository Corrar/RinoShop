/** O ajudante na lista "Peças": as regras puras do que a tela mostra. */
import { describe, expect, it } from "vitest";
import { pieceRow, type PieceRow, type PieceSource } from "@/components/painel/pieces/list";
import { answerOf, cardKey, cleanHidden, daysText, doneText, doubtText, enterDoes, firstStep, hide, HIDE_MS, leftOver, quietOf, readable, skippedOf } from "@/components/painel/pieces/helper/view";
import type { Move, MovesDone, NextStep, PieceFacts } from "@/lib/piece-agent/types";

const SHOP = { categorySlug: "moda", offersServices: false };
const axis = (id: string, kind: "size" | "color", choices: [string, string][]) => ({ id, name: kind, axis: kind, min: 1, max: 1, choices: choices.map(([i, n]) => ({ id: i, name: n, price: 0 })) });
const SIZE = axis("tam", "size", [["p", "P"], ["m", "M"]]);
const COLOR = axis("cor", "color", [["pt", "Preto"], ["az", "Azul"]]);
const row = (id: string, name: string, options: unknown[] = [], over: Partial<PieceSource> = {}): PieceRow =>
  pieceRow({ id, name, section: "Blusas", tags: "", imageUrl: null, available: true, stock: 3, price: 8990, promoPrice: null, priceType: "FIXED", measure: null, course: null, comboItems: [], leadTimeDays: null, options, ...over }, options.length ? [{ s: "p", c: options.length > 1 ? "pt" : "", q: 1 }] : null, SHOP, "👚");
const blouse = row("a", "Blusa preta", [SIZE]);
const both = row("b", "Vestido", [SIZE, COLOR]);
const bag = row("c", "Bolsa");
const rows = [blouse, both, bag];
const sell = (id: string, s = "", qty = 1): Move => ({ do: "sell", id, key: s ? { s, c: "" } : null, qty });
const step = (key: NextStep["key"], mark: string, go: NextStep["go"] = { open: "count" }): NextStep => ({ key, mark, title: "t", text: "x", button: "Contar", images: [], go });

describe("um cartão por vez", () => {
  const steps = [step("waiting", "w1", { open: "restock", id: "a" }), step("stale", "s1", { open: "stale", ids: ["c"] }), step("count", "c1")];
  it("o primeiro que não foi dispensado; se a situação muda, volta", () => {
    expect(firstStep(steps, {}, rows)?.mark).toBe("w1");
    const off = { until: 1 };
    expect(firstStep(steps, { w1: off }, rows)?.mark).toBe("s1");
    expect(firstStep([step("waiting", "w2"), steps[1]], { w1: off }, rows)?.mark).toBe("w2");
    expect(firstStep(steps, { w1: off, s1: off, c1: off }, rows)).toBeNull();
  });
  it("peça que saiu da loja não abre folha vazia", () => {
    expect(firstStep([step("size", "z", { open: "restock", id: "sumiu" }), steps[2]], {}, rows)?.mark).toBe("c1");
  });
  it("repor não serve para a peça sob encomenda nem para o combo: elas não contam quantidade", () => {
    const order = row("e", "Vestido sob medida", [], { leadTimeDays: 7, available: false, stock: null });
    expect(order.kind).toBe("none");
    expect(firstStep([step("waiting", "z", { open: "restock", id: "e" }), steps[2]], {}, [...rows, order])?.mark).toBe("c1");
  });
  it("Agora não segura os 7 dias, mesmo se a quantidade muda; só volta antes se dobrar", () => {
    const quiet = (count: number) => ({ ...step("stale", "stale", { open: "stale", ids: ["c"] }), count });
    const hidden = hide({}, quiet(8), 1000);
    expect(hidden).toEqual({ stale: { until: 1000 + HIDE_MS, n: 8 } });
    const back = [7, 1, 8, 9, 15, 16, 40].filter((n) => firstStep([quiet(n)], hidden, rows));
    expect(back).toEqual([16, 40]);
    // dispensou de novo com mais: conta a partir daí
    expect(firstStep([quiet(20)], hide(hidden, quiet(16), 2000), rows)).toBeNull();
    // sem quantidade, vale só a marca
    expect(hide({}, steps[0], 0)).toEqual({ w1: { until: HIDE_MS } });
  });
  it("o que está no aparelho vence em 7 dias, e lixo vira nada", () => {
    expect(HIDE_MS).toBe(7 * 86_400_000);
    expect(cleanHidden({ a: { until: 50 }, b: { until: 200, n: 3 }, c: "x", d: 300, e: null, f: { until: 200, n: "x" } }, 100)).toEqual({ b: { until: 200, n: 3 }, f: { until: 200 } });
    expect(cleanHidden([1], 100)).toEqual({});
    expect(cleanHidden(null, 100)).toEqual({});
    // endereço de memória longo demais não cresce para sempre
    expect(Object.keys(cleanHidden(Object.fromEntries(Array.from({ length: 90 }, (_, i) => [`k${i}`, { until: 200 + i }])), 100))).toHaveLength(30);
  });
});

describe("as paradas", () => {
  const fact = (id: string, over: Partial<PieceFacts> = {}): PieceFacts => ({ id, name: id, section: "", imageUrl: null, available: true, stock: 1, price: 10000, promoPrice: null, age: 60, lastSold: null, sold30: 0, sold14: 0, sizes: [], waiting: 0, restocked: null, plain: true, ...over });
  it("dias desde a última venda ou, sem venda, desde que entrou", () => {
    const steps = [step("stale", "s", { open: "stale", ids: ["c", "a", "nada"] })];
    expect(quietOf(steps, [fact("a", { lastSold: 52, age: 90 }), fact("b"), fact("c")])).toEqual([{ id: "c", days: 60, price: 10000 }, { id: "a", days: 52, price: 10000 }]);
    expect(quietOf([step("count", "c")], [fact("a")])).toEqual([]);
    expect([daysText(1), daysText(52)]).toEqual(["há 1 dia", "há 52 dias"]);
  });
});

describe("as desmarcadas na folha", () => {
  it("só ficam fora para sempre com o automático ligado: desligado, a pessoa pode estar baixando umas hoje e outras depois", () => {
    expect(skippedOf(true, new Set(["a", "b"]))).toEqual(["a", "b"]);
    expect(skippedOf(false, new Set(["a", "b"]))).toEqual([]);
  });
});

describe("a frase", () => {
  it("só vale o que está na lista desta loja", () => {
    expect(readable({ kind: "moves", moves: [sell("a", "m")], doubts: [] }, rows)).toBe(true);
    expect(readable({ kind: "moves", moves: [sell("x")], doubts: [] }, rows)).toBe(false);
    expect(readable({ kind: "moves", moves: [], doubts: [{ ask: "piece", ids: ["a", "x"], move: { do: "sell" } }] }, rows)).toBe(false);
    expect(readable({ kind: "moves", moves: [], doubts: [{ ask: "key", id: "a", keys: [], move: { do: "sell" } }] }, rows)).toBe(false);
    expect(readable({ kind: "moves", moves: [], doubts: [] }, rows)).toBe(false);
    expect(readable({ kind: "search" }, rows)).toBe(false);
  });
  it("pergunta só o que falta: tamanho, cor ou os dois", () => {
    const ask = (id: string, keys: { s: string; c: string }[]) => doubtText({ ask: "key", id, keys, move: { do: "sell", id } }, rows);
    expect(ask("a", [{ s: "p", c: "" }, { s: "m", c: "" }])).toEqual({ question: "Qual tamanho?", names: ["P", "M"] });
    // a cor já foi dita: não se repete em cada botão
    expect(ask("b", [{ s: "p", c: "pt" }, { s: "m", c: "pt" }])).toEqual({ question: "Qual tamanho?", names: ["P", "M"] });
    expect(ask("b", [{ s: "p", c: "pt" }, { s: "p", c: "az" }])).toEqual({ question: "Qual cor?", names: ["Preto", "Azul"] });
    expect(ask("b", [{ s: "p", c: "pt" }, { s: "m", c: "az" }])).toEqual({ question: "Qual tamanho e cor?", names: ["P, Preto", "M, Azul"] });
    expect(doubtText({ ask: "piece", ids: ["a", "b"], move: { do: "sell" } }, rows)).toEqual({ question: "Qual peça?", names: ["Blusa preta", "Vestido"] });
  });
  it("o aviso depois de confirmar", () => {
    expect(doneText([sell("a", "m")], rows)).toBe("Vendida: Blusa preta, M");
    expect(doneText([sell("c", "", 2)], rows)).toBe("Vendidas: 2 de Bolsa");
    expect(doneText([{ do: "add", id: "a", key: { s: "p", c: "" }, qty: 3 }], rows)).toBe("Repostas: 3 de Blusa preta, P");
    expect(doneText([{ do: "price", id: "c", price: 1 }], rows)).toBe("Preço novo: Bolsa");
    expect(doneText([{ do: "promo", id: "c", promo: null }], rows)).toBe("Promoção tirada: Bolsa");
    expect(doneText([{ do: "show", id: "c", on: false }], rows)).toBe("Fora da loja: Bolsa");
    expect(doneText([sell("a", "m"), sell("c")], rows)).toBe("2 mudanças feitas.");
  });
  it("falha parcial: fica só o que não deu, com o motivo", () => {
    const moves = [sell("a", "m"), sell("c")];
    const done = (over: Partial<MovesDone>): MovesDone => ({ ok: true, done: [], failed: [], undo: null, ...over });
    expect(leftOver(moves, done({ failed: [{ index: 1, message: "Acabou." }] }))).toEqual({ moves: [moves[1]], errors: ["Acabou."] });
    expect(leftOver(moves, done({}))).toBeNull();
    // recusou tudo de uma vez
    expect(leftOver(moves, done({ ok: false, message: "Tente de novo." }))).toEqual({ moves, errors: ["Tente de novo.", ""] });
  });
});

describe("a tecla Buscar", () => {
  it("nunca confirma: leva ao botão ou às opções, e só na frase difícil pede para entender", () => {
    expect(enterDoes({ kind: "moves", moves: [sell("c")], doubts: [] })).toBe("next");
    expect(enterDoes({ kind: "moves", moves: [], doubts: [{ ask: "piece", ids: ["a", "b"], move: { do: "sell" } }] })).toBe("next");
    expect(enterDoes({ kind: "unclear" })).toBe("ask");
    expect(enterDoes({ kind: "search" })).toBeNull();
  });
});

describe("a chave do cartão", () => {
  it("é a mesma ao tentar de novo, e muda com o que será confirmado", () => {
    let n = 0;
    const make = () => `chave-${++n}`;
    const first = cardKey(null, [sell("c")], make);
    expect(cardKey(first, [sell("c")], make)).toBe(first);
    expect(cardKey(first, [sell("c", "", 2)], make).key).toBe("chave-2");
    // o cartão foi embora: a mesma frase é outra venda
    expect(cardKey(null, [sell("c")], make).key).toBe("chave-3");
  });
});

describe("a resposta de quem lê a frase difícil", () => {
  const moves = { kind: "moves", moves: [sell("c")], doubts: [] };
  it("só diz que não entendeu quando leu e não entendeu", () => {
    expect(answerOf({ said: moves }, rows)).toEqual(moves);
    expect(answerOf({ said: { kind: "search" } }, rows)).toEqual({ kind: "search" });
    expect(answerOf({ said: { kind: "unclear" } }, rows)).toBe("lost");
    expect(answerOf({ off: true }, rows)).toBe("off");
    expect(answerOf({ retry: true }, rows)).toBe("fail");
    expect(answerOf({ error: "Pedido inválido." }, rows)).toBe("fail");
    expect(answerOf(null, rows)).toBe("fail");
    // peça que ainda não está nesta tela
    expect(answerOf({ said: { ...moves, moves: [sell("x")] } }, rows)).toBe("fail");
  });
});
