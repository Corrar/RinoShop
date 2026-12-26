import { describe, expect, it } from "vitest";
import { panelStatusNow } from "@/lib/panel-status";

// terça, 14h em São Paulo, 13h em Campo Grande
const now = new Date("2026-06-09T17:00:00Z");
const open = { status: "ACTIVE", state: "SP", openingHours: JSON.stringify({ "2": [["08:00", "18:00"]] }), acceptingOrders: true, pausedUntil: null };
const paused = { ...open, acceptingOrders: false };

describe("situação da loja no topo do painel com os pedidos pausados", () => {
  it("diz que está pausada, e quando volta, em vez de 'Aberta agora' em verde", () => {
    expect(panelStatusNow(paused, true, now)).toEqual({ tone: "bg-amber", text: "text-amber-deep", label: "Pedidos pausados", short: "Pedidos pausados" });
    const until = { ...paused, pausedUntil: new Date("2026-06-09T17:40:00Z") };
    expect(panelStatusNow(until, true, now)).toMatchObject({ label: "Pedidos pausados · volta às 14:40", short: "Pausada · volta às 14:40" });
    expect(panelStatusNow({ ...until, state: "MS" }, true, now).label).toBe("Pedidos pausados · volta às 13:40");
  });
  it("sem pausa, com a pausa vencida, fora do ar ou na garagem que não recebe pedido: como sempre foi", () => {
    expect(panelStatusNow(open, true, now).label).toBe("Aberta agora · até 18:00");
    expect(panelStatusNow({ ...paused, pausedUntil: new Date("2026-06-09T16:59:00Z") }, true, now).label).toBe("Aberta agora · até 18:00");
    expect(panelStatusNow({ ...paused, status: "PENDING" }, true, now).label).toBe("Em análise");
    expect(panelStatusNow(paused, false, now).label).toBe("Aberta agora · até 18:00");
  });
});
