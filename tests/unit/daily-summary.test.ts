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

  it("por kg: conta os pedidos em que apareceu, e diz quantos quilos", () => {
    const bolo = (amount: number, unit = "kg") => ({ productId: "bolo", name: "Bolo de festa", qty: 1, unitPrice: 6000 * (amount / 1000), measure: { unit, amount } }) as Parameters<typeof topItem>[0][number][number];
    const top = topItem([[bolo(2000)], [bolo(1500), { productId: "v", name: "Vela", qty: 1, unitPrice: 800 }], [{ productId: "s", name: "Salgado", qty: 30, unitPrice: 100 }]]);
    expect(top).toMatchObject({ name: "Bolo de festa", amount: "3,5 kg" });
    const body = (t: typeof top) => dailySummaryPush({ storeId: "s", storeName: "L", orders: 3, total: 0, top: t }).body;
    expect(body(top)).toBe("3 pedidos. Mais pedido: Bolo de festa (3,5 kg).");
    // empate em pedidos: o que vendeu mais valor
    expect(topItem([[{ productId: "s", name: "Salgado", qty: 30, unitPrice: 100 }, bolo(1000)]])?.name).toBe("Bolo de festa");
    // trocou de medida no dia: não soma kg com litro
    expect(body(topItem([[bolo(1000)], [bolo(1000, "l")]]))).toBe("3 pedidos. Mais pedido: Bolo de festa.");
    // o mais pedido é por unidade, mesmo com outro por kg
    expect(topItem([[bolo(1000)], [{ productId: "s", name: "Salgado", qty: 2 }], [{ productId: "s", name: "Salgado", qty: 3 }]])).toEqual({ name: "Salgado", qty: 5 });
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
