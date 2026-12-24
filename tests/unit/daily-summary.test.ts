import { describe, expect, it } from "vitest";
import { dailySummaryPush, summaryDay, topItem } from "@/lib/daily-summary";

describe("resumo de ontem para o lojista", () => {
  it("ontem é o dia inteiro no horário de Brasília", () => {
    // 08:37 de 21/12 em Brasília
    const { since, until } = summaryDay(new Date("2026-12-21T11:37:00Z"));
    expect(since.toISOString()).toBe("2026-12-20T03:00:00.000Z");
    expect(until.toISOString()).toBe("2026-12-21T03:00:00.000Z");
  });

  it("loja de MS: ontem é o dia inteiro no relógio de lá", () => {
    const { since, until } = summaryDay(new Date("2026-12-21T11:37:00Z"), "America/Campo_Grande");
    expect(since.toISOString()).toBe("2026-12-20T04:00:00.000Z");
    expect(until.toISOString()).toBe("2026-12-21T04:00:00.000Z");
  });

  it("item mais pedido: soma as unidades de todos os pedidos", () => {
    const top = topItem([
      [{ productId: "a", name: "X-Burguer", qty: 2 }, { productId: "b", name: "Refri", qty: 1 }],
      [{ productId: "a", name: "X-Burguer", qty: 3 }],
      [{ productId: "b", name: "Refri", qty: 2 }],
    ]);
    expect(top).toEqual({ name: "X-Burguer", qty: 5 });
    expect(topItem([])).toBeNull();
  });

  it("aviso: pedidos, valor e o mais pedido, abrindo o histórico", () => {
    const p = dailySummaryPush({ storeId: "s1", storeName: "Burguer do Zé", orders: 12, total: 54_000, top: { name: "X-Burguer", qty: 5 } });
    expect(p.title).toBe("Ontem · Burguer do Zé");
    expect(p.body).toBe("12 pedidos · R$\u00a0540,00. Mais pedido: X-Burguer (5).");
    expect(p.url).toBe("/painel/pedidos/historico");
    expect(p).toMatchObject({ quiet: true, calm: true, tag: "vitraa-dia-s1" });
  });

  it("um pedido só e pedido sem valor (orçamento)", () => {
    expect(dailySummaryPush({ storeId: "s", storeName: "L", orders: 1, total: 0, top: null }).body).toBe("1 pedido.");
    expect(dailySummaryPush({ storeId: "s", storeName: "L", orders: 1, total: 2_500, top: { name: "Bolo", qty: 1 } }).body).toBe(
      "1 pedido · R$\u00a025,00. Mais pedido: Bolo (1).",
    );
  });
});
