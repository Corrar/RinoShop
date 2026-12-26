import { describe, expect, it } from "vitest";
import { HISTORY_LIMIT, ago, doneSummary, historyLimitNote } from "@/components/painel/order-format";

const list = (completed: number, cancelled: number) => [
  ...Array.from({ length: completed }, () => ({ status: "COMPLETED" })),
  ...Array.from({ length: cancelled }, () => ({ status: "CANCELLED" })),
];

describe("resumo dos pedidos finalizados no quadro", () => {
  it("singular e plural certos, sem parte zerada", () => {
    expect(doneSummary(list(1, 1))).toBe("1 concluído · 1 cancelado");
    expect(doneSummary(list(3, 2))).toBe("3 concluídos · 2 cancelados");
    expect(doneSummary(list(2, 0))).toBe("2 concluídos");
    expect(doneSummary(list(0, 1))).toBe("1 cancelado");
  });

  it("diz quantos ainda têm Pix para conferir", () => {
    const pix = (state: string) => ({ status: "COMPLETED", pix: { state } });
    expect(doneSummary([pix("CLAIMED"), pix("PAID"), pix("PAY"), { status: "COMPLETED", pix: null }])).toBe("4 concluídos · 1 Pix para conferir");
    expect(doneSummary([pix("CLAIMED"), pix("CLAIMED"), ...list(0, 1)])).toBe("2 concluídos · 1 cancelado · 2 Pix para conferir");
  });
});

describe("há quanto tempo o pedido chegou", () => {
  const now = Date.parse("2026-12-26T14:00:00Z"); // 11:00 em SP, 10:00 em MS
  const sp = (iso: string) => ago(iso, now, "America/Sao_Paulo");
  const ms = (iso: string) => ago(iso, now, "America/Campo_Grande");

  it("menos de um dia: em minutos ou horas", () => {
    expect(sp("2026-12-26T13:59:40Z")).toBe("agora");
    expect(sp("2026-12-26T13:40:00Z")).toBe("há 20 min");
    expect(sp("2026-12-25T23:00:00Z")).toBe("há 15h");
  });

  it("\"ontem\" é o dia anterior no calendário da loja, não de 24 a 48 horas atrás", () => {
    expect(sp("2026-12-25T11:00:00Z")).toBe("ontem, 08:00");
    expect(sp("2026-12-24T23:00:00Z")).toBe("24/12, 20:00");
    expect(sp("2026-12-25T02:59:00Z")).toBe("24/12, 23:59");
    expect(sp("2026-12-23T11:00:00Z")).toBe("23/12, 08:00");
  });

  it("o dia é o do relógio da cidade: 00:30 em SP ainda é 23:30 da véspera em MS", () => {
    expect(sp("2026-12-25T03:30:00Z")).toBe("ontem, 00:30");
    expect(ms("2026-12-25T03:30:00Z")).toBe("24/12, 23:30");
    expect(ms("2026-12-25T04:30:00Z")).toBe("ontem, 00:30");
  });
});

describe("aviso de lista cortada no histórico", () => {
  it("só aparece quando a lista encheu, e diz como achar o resto", () => {
    expect(historyLimitNote(HISTORY_LIMIT - 1, "")).toBeNull();
    expect(historyLimitNote(HISTORY_LIMIT - 1, "ana")).toBeNull();
    expect(historyLimitNote(HISTORY_LIMIT, "")).toBe("Aqui ficam os 100 pedidos mais recentes. Para achar um mais antigo, busque pelo número, nome ou telefone do cliente.");
    expect(historyLimitNote(HISTORY_LIMIT, "ana")).toBe("Mostrando os 100 mais recentes. Escreva mais do nome ou o número para achar o seu.");
    // busca só com espaço mostra a lista inteira, como sem busca
    expect(historyLimitNote(HISTORY_LIMIT, "  ")).toMatch(/^Aqui ficam/);
  });
});
