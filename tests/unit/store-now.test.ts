/** A página da loja aberta por horas no celular: aberta/fechada e a pausa seguem o relógio, sem recarregar. */
import { describe, expect, it } from "vitest";
import { storeAt } from "@/components/site/store/store-now";

const at = (iso: string) => new Date(iso);
/** segunda a domingo, das 8h às 18h */
const HOURS = JSON.stringify(Object.fromEntries(["0", "1", "2", "3", "4", "5", "6"].map((d) => [d, [["08:00", "18:00"]]])));
const base = {
  open: true,
  openLabel: "Aberto até 18:00",
  openingHours: HOURS as string | null,
  tz: "America/Sao_Paulo" as const,
  acceptingOrders: true,
  pausedLabel: null as string | null,
  pausedUntil: null as number | null,
  name: "Loja X",
};
// pausada às 16h20 até as 16h38 (horário de Brasília)
const paused = { ...base, acceptingOrders: false, pausedLabel: "volta às 16:38", pausedUntil: at("2026-12-28T19:38:00Z").getTime() };

describe("storeAt", () => {
  it("a hora de voltar da pausa passou com a página aberta: a loja recebe pedidos de novo", () => {
    expect(storeAt(paused, at("2026-12-28T19:37:59Z"))).toBe(paused);
    expect(storeAt(paused, at("2026-12-28T19:38:00Z"))).toEqual({ ...paused, acceptingOrders: true, pausedLabel: null });
  });

  it("pausa sem hora marcada continua até a loja retomar", () => {
    const s = { ...paused, pausedLabel: null, pausedUntil: null };
    expect(storeAt(s, at("2026-12-28T20:59:00Z"))).toBe(s);
  });

  it("loja sem horário informado também sai da pausa sozinha", () => {
    const s = { ...paused, open: false, openLabel: "Horário não informado", openingHours: null };
    expect(storeAt(s, at("2026-12-28T19:00:00Z"))).toBe(s);
    expect(storeAt(s, at("2026-12-28T20:00:00Z"))).toMatchObject({ open: false, openLabel: "Horário não informado", acceptingOrders: true, pausedLabel: null });
  });

  it("fecha e abre pelo horário, no relógio da loja; nada mudou = o mesmo objeto", () => {
    expect(storeAt(base, at("2026-12-28T20:59:00Z"))).toBe(base);
    expect(storeAt(base, at("2026-12-28T21:01:00Z")).open).toBe(false);
    // em Mato Grosso do Sul ainda são 17h01
    const ms = { ...base, tz: "America/Campo_Grande" as const };
    expect(storeAt(ms, at("2026-12-28T21:01:00Z"))).toBe(ms);
  });
});
