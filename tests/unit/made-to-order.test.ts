import { describe, expect, it } from "vitest";
import { acceptDayChoices, allMadeToOrder, cleanLeadDays, etaText, isDaysEta, leadBadge, orderLeadDays } from "@/lib/made-to-order";
import { orderStatusLabel } from "@/lib/constants";
import { orderStatusPush } from "@/lib/push";

describe("sob encomenda", () => {
  it("limpa o prazo: só dias inteiros de 1 a 60", () => {
    expect(cleanLeadDays(5)).toBe(5);
    expect(cleanLeadDays("7")).toBe(7);
    expect(cleanLeadDays(0)).toBeNull();
    expect(cleanLeadDays(null)).toBeNull();
    expect(cleanLeadDays("")).toBeNull();
    expect(cleanLeadDays(2.5)).toBeNull();
    expect(cleanLeadDays(90)).toBe(60);
  });

  it("o pedido leva o maior prazo entre os itens", () => {
    expect(orderLeadDays([{ leadDays: 3 }, { leadDays: null }, { leadDays: 10 }])).toBe(10);
    expect(orderLeadDays([{}, { leadDays: null }])).toBeNull();
  });

  it("oferece no aceite o prazo do produto e os vizinhos", () => {
    expect(acceptDayChoices(5)).toEqual([3, 5, 7, 10]);
    expect(acceptDayChoices(1)).toEqual([1, 2, 3, 5]);
    expect(acceptDayChoices(30)).toEqual([10, 15, 20, 30]);
    expect(acceptDayChoices(4)).toContain(4);
  });

  it("previsão em minutos vira data quando passa de um dia", () => {
    expect(isDaysEta(45)).toBe(false);
    expect(isDaysEta(1440)).toBe(true);
    expect(etaText(null, 30)).toBe("cerca de 30 min");
    // 15/12 12:00 em São Paulo + 3 dias = 18/12
    expect(etaText("2026-12-15T15:00:00Z", 3 * 1440)).toBe("até 18/12");
    expect(leadBadge(1)).toBe("Sob encomenda · até 1 dia");
  });

  it("status e aviso falam em encomenda", () => {
    expect(orderStatusLabel("ACCEPTED", "PICKUP", false, true)).toBe("Encomendado");
    expect(orderStatusLabel("ACCEPTED", "PICKUP")).toBe("Em preparo");
    const push = orderStatusPush({
      status: "ACCEPTED",
      mode: "PICKUP",
      storeName: "Loja X",
      etaMinutes: 3 * 1440,
      leadTimeDays: 3,
      acceptedAt: new Date("2026-12-15T15:00:00Z"),
      cancelledBy: null,
      cancelReason: null,
    });
    expect(push?.title).toBe("Loja X confirmou sua encomenda");
    expect(push?.body).toContain("até 18/12");
    // quem faz o próprio bolo não "providencia" com ninguém
    expect(push?.body).toMatch(/^A loja já está preparando\./);
    expect(orderStatusPush({ status: "READY", mode: "PICKUP", storeName: "Loja X", etaMinutes: null, leadTimeDays: 3, cancelledBy: null, cancelReason: null })?.title).toBe(
      "Sua encomenda está pronta",
    );
  });

  it("allMadeToOrder: só quando todos os itens são encomenda", () => {
    expect(allMadeToOrder([])).toBe(false);
    expect(allMadeToOrder([{ leadDays: 3 }, { leadDays: 7 }])).toBe(true);
    expect(allMadeToOrder([{ leadDays: 3 }, {}])).toBe(false);
    expect(allMadeToOrder([{ leadDays: null }])).toBe(false);
  });
});
