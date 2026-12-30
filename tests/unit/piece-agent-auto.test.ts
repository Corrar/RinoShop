import { describe, expect, it } from "vitest";
import { MAX_AUTO, autoDue, autoPush, parseAgent, pickAuto } from "@/lib/piece-agent/auto";
import type { PieceAgent, PieceFacts } from "@/lib/piece-agent/types";

const OFF: PieceAgent = { auto: { on: false, pct: 20 }, last: null, kept: [] };
let n = 0;
const piece = (more: Partial<PieceFacts> = {}): PieceFacts => ({
  id: `p${++n}`, name: "Saia", section: "Saias", imageUrl: null, available: true, stock: 2, price: 10_000, promoPrice: null,
  age: 90, lastSold: null, sold30: 0, sold14: 0, sizes: [], waiting: 0, restocked: null, plain: true, firstSale: 200, ...more,
});
const sold = () => piece({ lastSold: 1 });

describe("o que está gravado na loja", () => {
  it.each([[null], [undefined], ["x"], [3], [[]], [{}], [{ auto: null, last: "x", kept: 3 }], [{ auto: { on: "sim", pct: 99 }, last: { at: "nunca", items: [] } }]])("%j vira desligado", (raw) => {
    expect(parseAgent(raw)).toEqual(OFF);
  });
  it("guarda o que serve e larga o resto", () => {
    expect(
      parseAgent({
        auto: { on: true, pct: 30, x: 1 },
        last: { at: "2026-12-01T11:37:00.000Z", items: [{ id: "a", promo: 7990 }, { id: "", promo: 1 }, { id: "b", promo: -1 }, { id: "c", promo: 1.5 }, null] },
        kept: ["a", "a", 3, "", "b"],
      }),
    ).toEqual({ auto: { on: true, pct: 30 }, last: { at: "2026-12-01T11:37:00.000Z", items: [{ id: "a", promo: 7990 }] }, kept: ["a", "b"] });
    expect(parseAgent({ auto: { on: true, pct: 30, since: "2026-12-01T11:37:00.000Z" } }).auto).toEqual({ on: true, pct: 30, since: "2026-12-01T11:37:00.000Z" });
    expect(parseAgent({ auto: { on: true, pct: 30, since: "ontem" } }).auto).toEqual({ on: true, pct: 30 });
  });
  it("ler de novo o que leu dá o mesmo", () => {
    const a = parseAgent({ auto: { on: true, pct: 10 }, last: { at: "2026-12-01T11:37:00.000Z", items: [{ id: "a", promo: 5 }] }, kept: ["z"] });
    expect(parseAgent(JSON.parse(JSON.stringify(a)))).toEqual(a);
  });
});

describe("quais peças o automático baixa", () => {
  it("só as paradas, sem promoção e fora das que o dono não quer", () => {
    const [a, kept] = [piece(), piece()];
    expect(pickAuto([sold(), a, kept, piece({ promoPrice: 8000 }), piece({ plain: false }), piece({ stock: 0 }), piece({ lastSold: 5 })], { ...OFF, kept: [kept.id] })).toEqual([a.id]);
  });
  it("até 20 por vez, as mais paradas primeiro", () => {
    const list = Array.from({ length: 30 }, (_, i) => piece({ age: 50 + i }));
    const ids = pickAuto([sold(), ...list], OFF);
    expect(ids).toHaveLength(MAX_AUTO);
    expect(ids[0]).toBe(list[29].id);
  });
  it.each([[null], [undefined], [44]])("primeira venda registrada há %s dias: não baixa nada sozinho", (firstSale) => {
    expect(pickAuto([piece({ age: 400, firstSale }), piece({ age: 90, lastSold: firstSale ?? null, firstSale })], OFF)).toEqual([]);
  });
  it("a que está na promoção do dia fica de fora: os descontos não se somam", () => {
    const a = piece();
    expect(pickAuto([a, piece({ dealt: true })], OFF)).toEqual([a.id]);
  });
});

describe("uma vez por semana", () => {
  const at = (iso: string) => ({ ...OFF, auto: { on: true, pct: 20 as const }, last: { at: iso, items: [] } });
  const now = new Date("2026-12-30T11:37:00Z");
  it("espera uma semana, com folga para o atraso do relógio do envio", () => {
    expect(autoDue(at("2026-12-23T11:59:00.000Z"), now)).toBe(true);
    expect(autoDue(at("2026-12-24T11:37:00.000Z"), now)).toBe(false);
    expect(autoDue(OFF, now)).toBe(false);
  });
  it("a primeira vez é uma semana depois de ligar; desligou e ligou, a semana recomeça", () => {
    const on = (since: string, last: PieceAgent["last"] = null): PieceAgent => ({ ...OFF, auto: { on: true, pct: 20, since }, last });
    expect(autoDue(on("2026-12-29T20:00:00.000Z"), now)).toBe(false);
    expect(autoDue(on("2026-12-23T20:00:00.000Z"), now)).toBe(true);
    expect(autoDue(on("2026-12-29T20:00:00.000Z", { at: "2026-12-01T11:37:00.000Z", items: [] }), now)).toBe(false);
    expect(autoDue({ ...on("2026-12-01T20:00:00.000Z"), auto: { on: false, pct: 20 } }, now)).toBe(false);
  });
});

it("o aviso diz quantas", () => {
  expect(autoPush({ id: "s1", name: "Loja" }, 4)).toMatchObject({ title: "Baixei o preço de 4 peças paradas", url: "/painel/produtos", quiet: true });
  expect(autoPush({ id: "s1", name: "Loja" }, 1).title).toBe("Baixei o preço de 1 peça parada");
});
