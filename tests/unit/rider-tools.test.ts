/** Som do pedido novo, mensagens prontas, conferência da coleta, pausa e gráfico dos ganhos. */
import { describe, expect, it, vi } from "vitest";
import { breakEnd, breakText } from "@/lib/courier/break-text";
import type { EarningLine } from "@/lib/courier/earnings-text";
import type { Delivery } from "@/lib/staff";
import { dayBars } from "@/components/motoboy-app/earnings/bars";
import { createRinger } from "@/components/motoboy-app/deliveries/ringer";
import { readyMessages } from "@/components/motoboy-app/deliveries/ready-messages";
import { checkedOf, toggleCheck } from "@/components/motoboy-app/deliveries/checks";

describe("som do pedido novo", () => {
  const make = () => {
    const ring = vi.fn();
    vi.useFakeTimers();
    return { ring, r: createRinger(["a"], ring) };
  };
  it("o que já estava na tela não toca; o novo toca 3 vezes e para", () => {
    const { ring, r } = make();
    r.see(["a"], false);
    expect(ring).not.toHaveBeenCalled();
    r.see(["a", "b"], false);
    expect(ring).toHaveBeenCalledTimes(1);
    r.see(["a", "b"], false);
    vi.advanceTimersByTime(120_000);
    expect(ring).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
  it("respondeu, saiu da lista ou tocou na tela: não repete", () => {
    for (const end of [(r: ReturnType<typeof make>["r"]) => r.see(["a"], false), (r: ReturnType<typeof make>["r"]) => r.hush()]) {
      const { ring, r } = make();
      r.see(["a", "b"], false);
      end(r);
      vi.advanceTimersByTime(120_000);
      expect(ring).toHaveBeenCalledTimes(1);
      vi.useRealTimers();
    }
  });
  it("pilotando, toca uma vez só", () => {
    const { ring, r } = make();
    r.see(["b"], true);
    vi.advanceTimersByTime(120_000);
    expect(ring).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

const d = (more: object = {}) => ({ id: "x", number: 12, status: "READY", customerName: "Ana Lima", customerPhone: "18900000003", address: "Rua A, 1", paid: false, payment: "CASH", total: 5000, openPrice: false, handoff: { triesLeft: 5, asked: null }, ...more }) as unknown as Delivery;
describe("mensagens prontas", () => {
  it("a caminho: saí, cheguei, não achei, ninguém atendeu e o código, sem pedir o código por mensagem", () => {
    const all = readyMessages(d(), "Loja A");
    expect(all.map((m) => m.key)).toEqual(["left", "here", "lost", "nobody", "code"]);
    for (const m of all) expect(m.text).toMatch(/^Olá, Ana!/);
    expect(all.find((m) => m.key === "code")!.text).toMatch(/Não mande por mensagem/);
    expect(all.map((m) => m.text).join(" ")).not.toMatch(/minuto|rápido|Rua A/);
  });
  it("sem código na entrega, não fala dele; na coleta, só o que cabe nela", () => {
    expect(readyMessages(d({ handoff: null }), "Loja A").map((m) => m.key)).not.toContain("code");
    const pick = readyMessages(d({ status: "ACCEPTED" }), "Loja A");
    expect(pick.map((m) => m.key)).toEqual(["pickup", "address"]);
    expect(pick[0].text).toContain("Loja A");
  });
});

describe("conferência da coleta", () => {
  it("marca e desmarca por pedido; se a loja mudar os itens, começa de novo", () => {
    const one = toggleCheck({}, "p1", 3, 1);
    expect(checkedOf(one, "p1", 3)).toEqual([1]);
    expect(checkedOf(one, "p1", 2)).toEqual([]);
    expect(checkedOf(one, "p2", 3)).toEqual([]);
    expect(checkedOf(toggleCheck(one, "p1", 3, 1), "p1", 3)).toEqual([]);
  });
  it("guarda só os 20 pedidos mais recentes", () => {
    let all = {};
    for (let i = 0; i < 30; i++) all = toggleCheck(all, `p${i}`, 1, 0);
    expect(Object.keys(all)).toHaveLength(20);
    expect(checkedOf(all, "p29", 1)).toEqual([0]);
  });
});

describe("pausa", () => {
  const now = new Date("2027-01-10T17:00:00Z");
  it("a hora é a da cidade da loja; sem hora para voltar, não inventa uma", () => {
    const until = breakEnd("30", now);
    expect(breakText({ until, open: false }, "America/Sao_Paulo", now)).toBe("em pausa até 14:30");
    expect(breakText({ until, open: false }, "America/Campo_Grande", now)).toBe("em pausa até 13:30");
    expect(breakText({ until: breakEnd("open", now), open: true }, "America/Sao_Paulo", now)).toBe("em pausa");
  });
  it("acabou a hora, acabou a pausa", () => {
    expect(breakText({ until: now, open: false }, "America/Sao_Paulo", now)).toBeNull();
    expect(breakText(null, "America/Sao_Paulo", now)).toBeNull();
  });
});

describe("gráfico dos ganhos", () => {
  const line = (day: string, cents: number, more: object) => ({ id: day, day, cents, note: "", ...more }) as unknown as EarningLine;
  it("um dia por barra, só o que entrou; gasto não diminui a barra", () => {
    const bars = dayBars("2026-12-21", "2026-12-27", [line("2026-12-22", 5000, { type: "RECEIVED" }), line("2026-12-22", 1000, { type: "ENTRY", kind: "INCOME" }), line("2026-12-22", 3000, { type: "ENTRY", kind: "FUEL" }), line("2026-12-24", 3000, { type: "ENTRY", kind: "INCOME" })]);
    expect(bars).toHaveLength(7);
    expect(bars[1]).toEqual({ day: "2026-12-22", cents: 6000, part: 1 });
    expect(bars[3].part).toBe(0.5);
    expect(bars[0]).toEqual({ day: "2026-12-21", cents: 0, part: 0 });
  });
  it("sem nada no período, não há gráfico", () => {
    expect(dayBars("2026-12-21", "2026-12-27", [])).toEqual([]);
  });
});
