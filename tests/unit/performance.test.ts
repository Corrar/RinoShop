/** Desempenho: a frase que responde "estou indo bem?", os números com a diferença e o que fica fora quando é zero. */
import { describe, expect, it } from "vitest";
import type { PanelStore } from "@/lib/painel-kit";
import { orderWords, performanceView, type Counts } from "@/lib/performance";

const PEDIDO = { one: "pedido", many: "pedidos" };
const counts = (now: Partial<Record<keyof Counts, number>>, before: Partial<Record<keyof Counts, number>> | null = {}): Counts =>
  Object.fromEntries((["views", "contacts", "quotes", "orders"] as const).map((k) => [k, { now: now[k] ?? 0, before: before && (before[k] ?? 0) }])) as Counts;
const view = (c: Counts, days: number | null = 30, words = PEDIDO) => performanceView(c, days, words);

describe("resumo", () => {
  it("compara pelo que mais importa: pedido antes de visita", () => {
    const v = view(counts({ views: 40, contacts: 9, orders: 12 }, { views: 60, contacts: 9, orders: 8 }));
    expect(v.verdict).toEqual({ trend: "up", lead: "Você está crescendo", rest: "Mais pedidos que nos 30 dias anteriores." });
    expect(v.cells.map((c) => [c.label, c.value, c.diff?.text ?? null])).toEqual([["Visitas", 40, "−20"], ["Contatos", 9, null], ["Pedidos", 12, "+4"]]);
    expect(v.cells[0].diff?.say).toBe("20 a menos que antes");
  });
  it("pouco pedido: vale a visita", () => {
    expect(view(counts({ views: 11, orders: 1 }, { views: 30 }), 7).verdict).toEqual({ trend: "down", lead: "Mais devagar", rest: "Menos visitas que nos 7 dias anteriores." });
    expect(view(counts({ orders: 3 }, { orders: 2 })).verdict?.rest).toBe("Mais pedidos que nos 30 dias anteriores.");
  });
  it("mudou pouco: no mesmo ritmo", () => {
    expect(view(counts({ views: 102 }, { views: 100 })).verdict).toMatchObject({ trend: "same", lead: "No mesmo ritmo" });
  });
  it("nada antes: bom começo, sem comparar cada número com zero", () => {
    const v = view(counts({ views: 5, contacts: 1 }));
    expect(v.verdict).toMatchObject({ trend: "first", lead: "Bom começo" });
    expect(v.cells.every((c) => c.diff === null)).toBe(true);
  });
  it("Tudo: não há período anterior para comparar", () => {
    const v = view(counts({ views: 200, contacts: 60, orders: 9 }, null), null);
    expect(v.verdict).toBeNull();
    expect(v.cells.every((c) => c.diff === null)).toBe(true);
    expect(v.rate).toBe("3 de cada 10 visitas viraram contato.");
  });
  it("zero não ocupa lugar; tudo zero é loja parada", () => {
    expect(view(counts({ views: 8 })).cells.map((c) => c.label)).toEqual(["Visitas"]);
    expect(view(counts({})).empty).toBe(true);
    expect(view(counts({ orders: 1 })).empty).toBe(false);
  });
  it("a taxa só aparece com visitas bastantes, e nunca passa de todas", () => {
    expect(view(counts({ views: 4, contacts: 4 })).rate).toBeNull();
    expect(view(counts({ views: 50 })).rate).toBeNull();
    expect(view(counts({ views: 200, contacts: 7 })).rate).toBe("1 de cada 29 visitas virou contato.");
    expect(view(counts({ views: 20, contacts: 31 })).rate).toBe("Quase toda visita virou contato.");
  });
});

describe("palavra da profissão", () => {
  const word = (slug: string, over: Partial<PanelStore> = {}) => orderWords({ category: { slug }, booking: {}, name: "Loja Exemplo", ...over }).many;
  it("consulta, aula, atendimento, encomenda ou pedido", () => {
    expect(word("saude", { trade: "psico" })).toBe("consultas");
    expect(word("servicos", { trade: "personal", offersServices: true })).toBe("aulas");
    expect(word("beleza", { trade: "unhas" })).toBe("atendimentos");
    expect(word("acai-e-doces", { name: "Doces da Lia Confeitaria" })).toBe("encomendas");
    expect(word("lanches")).toBe("pedidos");
    expect(word("servicos", { trade: "eletricista", offersServices: true })).toBe("pedidos");
  });
});
