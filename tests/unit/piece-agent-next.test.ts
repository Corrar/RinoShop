import { describe, expect, it } from "vitest";
import { nextSteps } from "@/lib/piece-agent/next";
import type { NextStep, PieceAgent, PieceFacts } from "@/lib/piece-agent/types";

const NOW = new Date("2026-12-30T12:00:00Z");
const OFF: PieceAgent = { auto: { on: false, pct: 20 }, last: null, kept: [] };
let n = 0;
const piece = (more: Partial<PieceFacts> = {}): PieceFacts => ({
  id: `p${++n}`, name: "Vestido floral", section: "Vestidos", imageUrl: "/a.jpg", available: true, stock: 5, price: 10_000, promoPrice: null,
  age: 3, lastSold: 2, sold30: 1, sold14: 1, sizes: [], waiting: 0, restocked: null, plain: true, firstSale: 200, ...more,
});
const next = (facts: PieceFacts[], more: { uncounted?: number; agent?: PieceAgent; full?: boolean } = {}): NextStep[] => nextSteps({ facts, uncounted: 0, agent: OFF, full: false, now: NOW, ...more });
const keys = (list: NextStep[]) => list.map((s) => s.key);
const size = (id: string, sold: number, left: number) => ({ id, name: id.toUpperCase(), sold, left });

describe("o que fazer agora", () => {
  it("loja vazia ou em dia não ganha cartão", () => {
    expect(next([])).toEqual([]);
    expect(next([piece()])).toEqual([]);
  });

  it("vem em ordem de importância", () => {
    const cut = piece({ id: "cut", promoPrice: 7990, age: 60, lastSold: null });
    const facts = [
      cut,
      piece({ age: 80, lastSold: 70 }),
      piece({ stock: 1, sold14: 3, sold30: 3 }),
      piece({ sizes: [size("m", 4, 0), size("p", 1, 2)] }),
      piece({ stock: 0, available: false, waiting: 2 }),
    ].map((p) => ({ ...p, age: Math.max(p.age, 20) }));
    const agent: PieceAgent = { auto: { on: true, pct: 20 }, last: { at: "2026-12-28T11:37:00.000Z", items: [{ id: "cut", promo: 7990 }] }, kept: [] };
    expect(keys(next(facts, { uncounted: 2, agent }))).toEqual(["auto", "waiting", "size", "fast", "stale", "count", "news"]);
  });
});

describe("cliente esperando", () => {
  it("diz quantos esperam e abre o Repor", () => {
    const [s] = next([piece({ id: "a", stock: 0, available: false, waiting: 1 })]);
    expect(s).toMatchObject({ key: "waiting", title: "Vestido floral", text: "1 cliente pediu para avisar quando voltar.", button: "Repor", go: { open: "restock", id: "a" }, images: ["/a.jpg"] });
    expect(next([piece({ stock: 0, available: false, waiting: 3 })])[0].text).toBe("3 clientes pediram para avisar quando voltar.");
  });
  it("a mais esperada primeiro, até 3 peças, e a marca muda com mais gente", () => {
    const out = [1, 5, 2, 4].map((waiting) => piece({ stock: 0, available: false, waiting }));
    const steps = next(out);
    expect(steps.map((s) => s.go)).toEqual([out[1], out[3], out[2]].map((p) => ({ open: "restock", id: p.id })));
    expect(next([{ ...out[0], waiting: 2 }])[0].mark).not.toBe(next([out[0]])[0].mark);
  });
  it("sob encomenda e combo não contam quantidade: o botão abre a peça, e o Repor não aparece", () => {
    const made = { stock: 0, available: false, waiting: 2, countsStock: false };
    expect(next([piece({ id: "a", ...made })])[0]).toMatchObject({ key: "waiting", text: "2 clientes pediram para avisar quando voltar.", button: "Abrir", go: { href: "/painel/produtos/a" } });
    expect(next([piece({ ...made, countsStock: true })])[0].button).toBe("Repor");
    const left = { countsStock: false, stock: 1, sold14: 5, sizes: [size("m", 4, 0), size("p", 1, 1)] };
    expect(next([piece(left)])).toEqual([]);
  });
  it("a peça que voltou, ou que a loja escondeu com unidade, não pede reposição", () => {
    expect(next([piece({ waiting: 2 }), piece({ waiting: 2, available: false, stock: 4 })])).toEqual([]);
  });
});

describe("tamanho que acabou", () => {
  it("traz o número de verdade", () => {
    expect(next([piece({ id: "a", sizes: [size("p", 5, 1), size("m", 4, 0), size("g", 2, 0)] })])[0]).toMatchObject({ key: "size", title: "Vestido floral", text: "Saíram 4 no M em 30 dias. Acabou.", button: "Repor", go: { open: "restock", id: "a" } });
  });
  it("saiu 1 só, acabou tudo ou saiu de venda: não", () => {
    expect(next([piece({ sizes: [size("m", 1, 0), size("p", 0, 2)] })])).toEqual([]);
    expect(next([piece({ stock: 0, available: false, sizes: [size("m", 4, 0), size("p", 2, 0)] })])).toEqual([]);
    expect(next([piece({ available: false, sizes: [size("m", 4, 0), size("p", 2, 3)] })])).toEqual([]);
  });
});

describe("saindo rápido", () => {
  it("3 em 14 dias e resta 1", () => {
    expect(next([piece({ stock: 1, sold14: 3, sold30: 6 })])[0]).toMatchObject({ key: "fast", text: "Saíram 3 em 14 dias. Só resta 1.", button: "Repor" });
    expect(next([piece({ stock: 1, sold14: 2 }), piece({ stock: 2, sold14: 9 }), piece({ stock: 1, sold14: 5, available: false })])).toEqual([]);
  });
  it("a mesma peça não ganha dois cartões", () => {
    expect(keys(next([piece({ stock: 1, sold14: 4, sizes: [size("m", 3, 0), size("p", 1, 1)] })]))).toEqual(["size"]);
  });
  it("peça única vendida não pede reposição, a não ser que alguém espere", () => {
    const gone = { stock: 0, available: false, sold14: 1, sold30: 1, lastSold: 1, sizes: [size("m", 1, 0)] };
    expect(next([piece(gone)])).toEqual([]);
    expect(keys(next([piece({ ...gone, waiting: 1 })]))).toEqual(["waiting"]);
  });
});

describe("paradas", () => {
  const still = (more: Partial<PieceFacts> = {}) => piece({ age: 90, lastSold: null, ...more });
  const active = () => piece({ lastSold: 1, age: 1 });

  it("junta as peças, a mais parada primeiro", () => {
    const [a, b, c] = [still({ lastSold: 50 }), still(), still({ restocked: 46 })];
    const [s] = next([a, active(), b, c]);
    expect(s).toMatchObject({ key: "stale", title: "3 peças paradas", text: "Sem vender há 45 dias ou mais.", button: "Baixar o preço", go: { open: "stale", ids: [b.id, a.id, c.id] } });
    expect(s.images).toHaveLength(3);
    expect(next([a, active()])[0].title).toBe("1 peça parada");
  });
  it("fica de fora a que vendeu, chegou, é nova, está em promoção, esgotada, tem preço por escolha ou o dono já desfez", () => {
    const kept = still();
    const out = [still({ lastSold: 44 }), still({ restocked: 10 }), still({ age: 44 }), still({ promoPrice: 5000 }), still({ stock: 0 }), still({ available: false }), still({ plain: false }), kept];
    expect(next([active(), ...out], { agent: { ...OFF, kept: [kept.id] } })).toEqual([]);
  });
  it("promoção que não baixa nada não conta como promoção", () => {
    expect(keys(next([active(), still({ promoPrice: 10_000 })]))).toEqual(["stale"]);
  });
  it.each([[null], [undefined], [0], [44]])("primeira venda registrada há %s dias: só com 60 dias de loja, e sem dizer que não vendeu", (firstSale) => {
    // uma venda de outra peça não diz nada desta: ninguém marcava as vendas antes
    const other = piece({ age: 1, lastSold: firstSale ?? null, firstSale });
    expect(keys(next([still({ age: 59, firstSale }), other]))).toEqual([]);
    const [s] = next([still({ age: 60, firstSale }), other]);
    expect(s).toMatchObject({ key: "stale", title: "Baixar o preço de 1 peça?", text: "Há mais de 60 dias na loja." });
    expect(`${s.title} ${s.text}`).not.toMatch(/vend/i);
  });
  it("com 45 dias de vendas registradas, vale a regra de 45 dias", () => {
    expect(next([still({ age: 50, firstSale: 45 })])[0]).toMatchObject({ key: "stale", text: "Sem vender há 45 dias ou mais." });
  });
  it("a que está na promoção do dia não aparece", () => {
    expect(next([active(), still({ dealt: true })])).toEqual([]);
  });
  it("até 60 de uma vez", () => {
    const [s] = next([active(), ...Array.from({ length: 80 }, () => still())]);
    expect(s.go).toMatchObject({ open: "stale" });
    expect((s.go as { ids: string[] }).ids).toHaveLength(60);
    // o número é o das que abrem marcadas
    expect(s.title).toBe("60 peças paradas");
  });
  it("a marca é sempre a mesma e o número vai junto: a tela decide se dobrou", () => {
    const list = Array.from({ length: 8 }, () => still());
    const step = (k: number) => next([active(), ...list.slice(0, k)])[0];
    expect([1, 2, 7, 8].map((k) => step(k).count)).toEqual([1, 2, 7, 8]);
    expect(new Set([1, 2, 7, 8].map((k) => step(k).mark)).size).toBe(1);
  });
});

describe("contar, novidade e automático", () => {
  it("sem quantidade: Contar", () => {
    expect(next([piece()], { uncounted: 1 })[0]).toMatchObject({ key: "count", title: "1 peça sem quantidade", button: "Contar", go: { open: "count" } });
    const [a, b] = [7, 8].map((uncounted) => next([piece()], { uncounted })[0]);
    expect([a.title, a.count, b.count]).toEqual(["7 peças sem quantidade", 7, 8]);
    expect(a.mark).toBe(b.mark);
  });
  it("sem novidade há 14 dias; com o plano cheio, não", () => {
    const facts = [piece({ age: 14, imageUrl: null }), piece({ age: 30 })];
    expect(next(facts)[0]).toMatchObject({ key: "news", title: "Sem peça nova há 14 dias", button: "Novas peças", go: { href: "/painel/produtos/pecas" }, images: [] });
    expect(next(facts, { full: true })).toEqual([]);
    expect(next([piece({ age: 13 }), piece({ age: 90 })])).toEqual([]);
  });
  it("o automático baixou: vem primeiro, com as que ainda estão com o preço dele", () => {
    const [a, b] = [piece({ promoPrice: 7990 }), piece({ promoPrice: 5000 })];
    const agent = (at: string, items = [{ id: a.id, promo: 7990 }, { id: b.id, promo: 7990 }]): PieceAgent => ({ auto: { on: true, pct: 20 }, last: { at, items }, kept: [] });
    expect(next([a, b], { agent: agent("2026-12-29T11:37:00.000Z") })[0]).toMatchObject({ key: "auto", title: "Baixei o preço de 1 peça parada", button: "Ver", go: { open: "auto" }, images: ["/a.jpg"] });
    expect(next([a, b], { agent: agent("2026-12-20T11:37:00.000Z") })).toEqual([]);
    expect(next([a, b], { agent: agent("2026-12-29T11:37:00.000Z", []) })).toEqual([]);
    expect(next([a, b], { agent: agent("2026-12-29T11:37:00.000Z", [{ id: "apagada", promo: 1 }]) })).toEqual([]);
  });
  it("texto simples e curto em todos", () => {
    const facts = [piece({ stock: 0, waiting: 2 }), piece({ sizes: [size("m", 4, 0), size("p", 1, 1)] }), piece({ stock: 1, sold14: 3 }), piece({ age: 99, lastSold: 90 })].map((p) => ({ ...p, age: Math.max(20, p.age) }));
    for (const s of next(facts, { uncounted: 3 })) {
      expect(s.text.length, s.key).toBeLessThanOrEqual(60);
      expect(s.button.split(" ").length, s.key).toBeLessThanOrEqual(3);
      expect(`${s.title} ${s.text}`).not.toMatch(/[—–]|\bIA\b|vai vender/);
      expect(s.images.length).toBeLessThanOrEqual(3);
    }
  });
});
