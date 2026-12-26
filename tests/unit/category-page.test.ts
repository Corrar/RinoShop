import { describe, expect, it } from "vitest";
import { categoryHighlights, nextToOpen, noMatchText } from "@/lib/category-page";
import { NO_HOURS_LABEL } from "@/lib/hours";

/* A página da categoria: o anúncio pago que sumia, a loja errada em "abre hoje às 18:00" e as frases da lista vazia */

// sábado, 26/12/2026, 14:00 em Brasília (13:00 em MS)
const NOW = new Date("2026-12-26T17:00:00.000Z");
const SP = "America/Sao_Paulo";
const s = (name: string, openLabel: string, over: { open?: boolean; paused?: boolean } = {}) => ({ id: name, name, open: false, openLabel, ...over });
const open = s("Aberta", "Aberto até 22:00", { open: true });
const closed = s("Fechada", "Abre hoje às 18:00");
const unknown = s("Sem horário", NO_HOURS_LABEL);
const paused = s("Pausada", "Aberto até 22:00", { open: true, paused: true });

describe("lojas em destaque", () => {
  const ad = { promotionId: "p1", store: s("Pet pago", "Abre segunda às 08:00") };
  const ids = (l: { store: { name: string }; promotionId: string | null }[]) => l.map((h) => [h.store.name, h.promotionId]);

  it("o anúncio pago aparece mesmo sem outra loja aberta na categoria", () => {
    expect(ids(categoryHighlights([ad], [ad.store, closed]))).toEqual([["Pet pago", "p1"]]);
  });

  it("o anúncio vem primeiro e não se repete entre as abertas", () => {
    const paidOpen = { promotionId: "p2", store: open };
    expect(ids(categoryHighlights([paidOpen], [open, s("Outra", "Aberto até 22:00", { open: true }), closed]))).toEqual([["Aberta", "p2"], ["Outra", null]]);
  });

  it("sem anúncio, uma loja só não vira seção; pausada não conta como aberta", () => {
    expect(categoryHighlights([], [open, paused, closed])).toEqual([]);
    expect(categoryHighlights([], [open, { ...open, id: "2" }])).toHaveLength(2);
  });
});

describe("a próxima a abrir", () => {
  const next = (labels: string[], tz: Parameters<typeof nextToOpen>[1] = SP, now = NOW) => nextToOpen(labels.map((l) => s(l, l)), tz, now)?.openLabel;

  it("no sábado, segunda vem antes de quinta (não é ordem alfabética)", () => {
    expect(next(["Abre quinta às 08:00", "Abre segunda às 08:00"])).toBe("Abre segunda às 08:00");
  });

  it("hoje, depois amanhã, depois os dias da semana; no mesmo dia, pela hora", () => {
    expect(next(["Abre segunda às 07:00", "Abre amanhã às 09:00", "Abre hoje às 18:00", "Abre hoje às 17:30"])).toBe("Abre hoje às 17:30");
    expect(next(["Abre segunda às 07:00", "Abre amanhã às 09:00"])).toBe("Abre amanhã às 09:00");
  });

  it("o mesmo dia da semana é só daqui a 7 dias", () => {
    expect(next(["Abre sábado às 08:00", "Abre sexta às 20:00"])).toBe("Abre sexta às 20:00");
  });

  it("conta os dias no relógio da cidade: em MS ainda é sábado à meia-noite e meia de SP", () => {
    // domingo 00:30 em SP, sábado 23:30 em MS
    const now = new Date("2026-12-27T03:30:00.000Z");
    expect(next(["Abre sábado às 08:00", "Abre segunda às 08:00"], "America/Campo_Grande", now)).toBe("Abre segunda às 08:00");
    // em SP já é domingo: sábado está a 6 dias, segunda seria "amanhã"
    expect(next(["Abre sábado às 08:00", "Abre domingo às 08:00"], SP, now)).toBe("Abre sábado às 08:00");
  });

  it("aberta, pausada, sem horário e fechada sem volta ficam de fora", () => {
    expect(next(["Aberto até 22:00", NO_HOURS_LABEL, "Fechado"])).toBeUndefined();
  });
});

describe("lista vazia pelos filtros", () => {
  const text = (hidden: ReturnType<typeof s>[], total: number) => noMatchText({ category: "Pizzarias", total, hidden, tz: SP, now: NOW });

  it("todas fechadas ou pausadas: não estão abertas, e diz quem abre primeiro", () => {
    expect(text([closed], 1)).toEqual({
      title: "A loja de pizzarias não está aberta agora",
      description: "Fechada abre hoje às 18:00. Dá para ver a loja e o catálogo mesmo assim.",
    });
    expect(text([paused, s("B", "Abre amanhã às 08:00")], 2)).toEqual({
      title: "Nenhuma das 2 lojas de pizzarias está aberta agora",
      description: "B abre amanhã às 08:00. Dá para ver as lojas e o catálogo mesmo assim.",
    });
  });

  it("com outro filtro ligado, fala só das lojas dele", () => {
    // Caso real: a tag "espetinho" tinha uma loja só, e a página citava a hamburgueria
    expect(text([closed], 5).title).toBe("A loja com esses filtros não está aberta agora");
    expect(text([closed, s("B", "Fechado")], 5).title).toBe("Nenhuma das 2 lojas com esses filtros está aberta agora");
  });

  it("sem horário informado: o app não sabe se está fechada, então não diz que está", () => {
    // Caso real: "As 3 lojas de pizzarias estão fechadas agora", com duas sem horário
    expect(text([closed, unknown, { ...unknown, id: "3" }], 3)).toEqual({
      title: "Nenhuma das 3 lojas de pizzarias aparece como aberta agora",
      description: "Fechada abre hoje às 18:00. 2 não informaram o horário: pergunte no WhatsApp.",
    });
    expect(text([closed, unknown], 2).description).toContain("1 não informou o horário");
    expect(text([unknown], 1)).toEqual({ title: "A loja de pizzarias não informou o horário", description: "Abra a loja e pergunte no WhatsApp se ela está atendendo." });
    expect(text([unknown, { ...unknown, id: "2" }], 4).title).toBe("As 2 lojas com esses filtros não informaram o horário");
  });

  it("os outros filtros é que esvaziaram: com uma loja só, a frase fica no singular", () => {
    // Caso real: "Nenhuma das 1 lojas tem esses filtros"
    expect(text([], 1)).toEqual({ title: "A loja de pizzarias não tem esses filtros", description: "Tente remover algum filtro para ver mais opções." });
    expect(text([], 4).title).toBe("Nenhuma das 4 lojas tem esses filtros");
  });
});
