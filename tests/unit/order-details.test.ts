import { describe, expect, it } from "vitest";
import { cancelReasons, newOrderItemsText, orderPanelUrl } from "@/lib/order-details";
import { CANCEL_REASONS } from "@/lib/constants";

describe("newOrderItemsText", () => {
  it("lista itens com quantidade, opções e observação", () => {
    const t = newOrderItemsText([
      { name: "Crepes no palito", qty: 2, note: "Sabor: frango", options: [] },
      { name: "Batata frita", qty: 1, note: "", options: [{ name: "Cheddar" }] },
    ]);
    expect(t).toBe("2× Crepes no palito (Sabor: frango) · 1× Batata frita (Cheddar)");
  });
  it("resume quando há muitos itens", () => {
    const items = Array.from({ length: 6 }, (_, i) => ({ name: `Item ${i + 1}`, qty: 1, note: "", options: [] }));
    expect(newOrderItemsText(items)).toBe("1× Item 1 · 1× Item 2 · 1× Item 3 · 1× Item 4 · +2 itens");
  });
  it("vazio sem itens", () => {
    expect(newOrderItemsText([])).toBe("");
  });
});

describe("orderPanelUrl", () => {
  it("abre o pedido certo no painel", () => {
    expect(orderPanelUrl("abc123")).toBe("/painel/pedidos?pedido=abc123");
  });
});

describe("motivos para cancelar", () => {
  it("serviço não tem item em falta nem entrega", () => {
    expect(cancelReasons(false)).toEqual([...CANCEL_REASONS]);
    const service = cancelReasons(true);
    expect(service[0]).toBe("Sem horário disponível");
    expect(service.join(" ")).not.toMatch(/item|entrega/i);
    expect(service).toContain("Cliente pediu para cancelar");
  });
});
