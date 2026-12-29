import { describe, expect, it } from "vitest";
import { monthFile } from "@/components/motoboy-app/earnings/month-file";
import { periodRange, type EarningsView } from "@/lib/courier/earnings-text";
import { riderTab } from "@/components/motoboy-app/shell/tabs";

const view = (more: Partial<EarningsView> = {}): EarningsView => ({
  period: "mes", range: periodRange("mes", "2026-12-01"), today: "2026-12-29", firstDay: "2025-12-29", tz: "America/Sao_Paulo", receivedCents: 12345, incomeCents: 1000, expenseCents: 3550,
  byKind: { FUEL: 3550, MAINTENANCE: 0, OTHER: 0, INCOME: 1000 }, profitCents: 9795, dueCents: 0, lateCents: 0, due: [], toSettle: 0, deliveries: 7,
  lines: [
    { type: "RECEIVED", id: "a", day: "2026-12-10", cents: 12345, inssCents: 0, store: "Pizzaria; do Zé", dealId: "d", workDay: "2026-12-09", cancelFee: false },
    { type: "ENTRY", id: "b", day: "2026-12-08", cents: 3550, kind: "FUEL", note: '=HYPERLINK("x")' },
    { type: "ENTRY", id: "c", day: "2026-12-07", cents: 1000, kind: "INCOME", note: "" },
  ],
  ...more,
});

describe("planilha do mês", () => {
  const { name, text } = monthFile(view());
  const lines = text.replace("\uFEFF", "").trim().split("\r\n");
  it("abre no Excel e no Google Planilhas em português", () => {
    expect(name).toBe("vitraa-entrega-2026-12.csv");
    expect(text.startsWith("\uFEFF")).toBe(true);
    expect(lines[0]).toBe("Resumo de dezembro de 2026");
  });
  it("traz a conta do mês igual à tela, com gasto negativo", () => {
    expect(lines).toEqual(expect.arrayContaining(["Recebido;123,45", "Por fora;10,00", "Gastos;-35,50", "Sobrou;97,95", "Entregas feitas pelo app;7"]));
  });
  it("uma linha por lançamento, do mais antigo ao mais novo", () => {
    expect(lines.slice(-3)).toEqual(["07/12/2026;Ganho por fora;;10,00", `08/12/2026;Gasolina;"'=HYPERLINK(""x"")";-35,50`, '10/12/2026;Recebido;"Pizzaria; do Zé, trabalho de 09/12/2026";123,45']);
  });
  it("mês no vermelho sai com sinal de menos", () => {
    expect(monthFile(view({ profitCents: -5 })).text).toContain("Sobrou;-0,05");
  });
});

it("dinheiro e histórico acendem a aba Ganhos", () => {
  expect(riderTab("/motoboy/dinheiro")).toBe("ganhos");
  expect(riderTab("/motoboy/historico")).toBe("ganhos");
});
