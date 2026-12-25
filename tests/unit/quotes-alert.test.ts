/** Aviso de orçamento novo com o painel aberto: toca uma vez, nunca pelo que já foi visto, e não apaga o aviso de pedido. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ chime: 0, notes: [] as unknown[][], toasts: [] as unknown[][] }));
vi.mock("@/components/painel/order-sound", () => ({ playChime: () => void calls.chime++, notify: async (...a: unknown[]) => void calls.notes.push(a) }));
vi.mock("@/components/ui/toast", () => ({ toast: { success: (...a: unknown[]) => void calls.toasts.push(a) } }));

const { announceQuote, raiseQuotes, seedQuotes } = await import("@/components/painel/quotes-alert");
const { raiseSeen } = await import("@/components/painel/order-seen");

const quote = (id: string, minute: number) => ({ id, createdAt: new Date(Date.UTC(2026, 11, 25, 12, minute)).toISOString() });
let slug = "";
let n = 0;
beforeEach(() => {
  slug = `loja-${++n}`;
  calls.chime = 0;
  calls.notes.length = calls.toasts.length = 0;
  vi.stubGlobal("document", { visibilityState: "hidden" });
});
afterEach(() => vi.unstubAllGlobals());

describe("orçamento novo", () => {
  it("toca uma vez só, mesmo consultado de novo", () => {
    seedQuotes(slug, null);
    expect(announceQuote(slug, quote("a", 1))).toBe(true);
    expect(announceQuote(slug, quote("a", 1))).toBe(false);
    expect(calls.chime).toBe(1);
    expect(calls.toasts).toHaveLength(1);
  });

  it("o que já esperava ao abrir, ou já apareceu na lista, não toca; um mais novo toca", () => {
    seedQuotes(slug, quote("a", 1));
    expect(announceQuote(slug, quote("a", 1))).toBe(false);
    raiseQuotes(slug, [quote("b", 2), quote("a", 1)]);
    expect(announceQuote(slug, quote("b", 2))).toBe(false);
    // o mais novo foi respondido: sobra o antigo, que não é novidade
    expect(announceQuote(slug, quote("a", 1))).toBe(false);
    expect(announceQuote(slug, null)).toBe(false);
    expect(calls.chime).toBe(0);
    expect(announceQuote(slug, quote("c", 3))).toBe(true);
  });

  it("não se mistura com o número dos pedidos nem com outra loja", () => {
    raiseSeen(slug, [999_999_999_999_999]);
    raiseQuotes(`${slug}-b`, [quote("x", 50)]);
    expect(announceQuote(slug, quote("a", 1))).toBe(true);
  });

  it("aba escondida: aviso do sistema com tag própria, abrindo a tela de quem recebe", () => {
    announceQuote(slug, quote("a", 1));
    announceQuote(slug, quote("b", 2), "padaria");
    expect(calls.notes.map((c) => [c[2], c[3]])).toEqual([
      ["/painel/pedidos/orcamentos?orcamento=a", "orc-a"],
      ["/equipe/padaria/orcamentos?orcamento=b", "orc-b"],
    ]);
  });

  it("aba na frente: só o som e o aviso na tela", () => {
    vi.stubGlobal("document", { visibilityState: "visible" });
    announceQuote(slug, quote("a", 1));
    expect([calls.chime, calls.notes.length]).toEqual([1, 0]);
  });
});
