import { describe, expect, it } from "vitest";
import { PAUSE_OPTIONS, acceptingNow, cleanPauseMinutes, pauseAt, pauseUntil, resumeText } from "@/lib/order-pause";

const NOW = new Date("2026-12-21T17:10:00Z"); // 14:10 em Brasília

describe("pausa por um tempo", () => {
  it("opções: 30 min, 1 h, 2 h e até retomar", () => {
    expect(PAUSE_OPTIONS.map((o) => o.minutes)).toEqual([30, 60, 120, null]);
  });

  it("só aceita os tempos da lista; o resto vira 'até retomar'", () => {
    expect(cleanPauseMinutes(30)).toBe(30);
    expect(cleanPauseMinutes(120)).toBe(120);
    expect(cleanPauseMinutes(45)).toBeNull();
    expect(cleanPauseMinutes("60")).toBeNull();
    expect(cleanPauseMinutes(undefined)).toBeNull();
  });

  it("calcula a hora de voltar", () => {
    expect(pauseUntil(30, NOW)).toEqual(new Date("2026-12-21T17:40:00Z"));
    expect(pauseUntil(null, NOW)).toBeNull();
  });

  it("volta sozinha quando a hora passa", () => {
    const until = new Date("2026-12-21T17:40:00Z");
    expect(acceptingNow({ acceptingOrders: true, pausedUntil: null }, NOW)).toBe(true);
    expect(acceptingNow({ acceptingOrders: false, pausedUntil: null }, NOW)).toBe(false);
    expect(acceptingNow({ acceptingOrders: false, pausedUntil: until }, NOW)).toBe(false);
    expect(acceptingNow({ acceptingOrders: false, pausedUntil: until }, new Date("2026-12-21T17:40:00Z"))).toBe(true);
  });

  it("diz a hora de voltar no horário de Brasília", () => {
    expect(resumeText({ acceptingOrders: false, pausedUntil: new Date("2026-12-21T17:40:00Z") }, NOW)).toBe("volta às 14:40");
    expect(resumeText({ acceptingOrders: false, pausedUntil: null }, NOW)).toBeNull();
    // já voltou: nada a dizer
    expect(resumeText({ acceptingOrders: false, pausedUntil: new Date("2026-12-21T17:00:00Z") }, NOW)).toBeNull();
  });

  it("página aberta: na hora marcada a loja volta a receber sem precisar recarregar", () => {
    const paused = { acceptingOrders: false, pausedUntil: new Date("2026-12-21T17:40:00Z").getTime() };
    expect(pauseAt(paused, new Date("2026-12-21T17:39:59Z"))).toEqual({ acceptingOrders: false, pausedLabel: "volta às 14:40" });
    expect(pauseAt(paused, new Date("2026-12-21T17:40:00Z"))).toEqual({ acceptingOrders: true, pausedLabel: null });
    // a hora é no relógio da cidade da loja
    expect(pauseAt(paused, NOW, "America/Campo_Grande").pausedLabel).toBe("volta às 13:40");
    // pausada até o lojista retomar: não volta sozinha
    expect(pauseAt({ acceptingOrders: false, pausedUntil: null }, new Date("2026-12-31T12:00:00Z"))).toEqual({ acceptingOrders: false, pausedLabel: null });
    expect(pauseAt({ acceptingOrders: true, pausedUntil: null }, NOW)).toEqual({ acceptingOrders: true, pausedLabel: null });
  });
});
