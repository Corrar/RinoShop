import { describe, expect, it } from "vitest";
import { flavorAsk, flavorNote, newOrderItemsText, orderPanelUrl } from "@/lib/order-details";

const none: { name: string }[] = [];

describe("flavorAsk", () => {
  it("pede o sabor quando a descrição manda consultar sabores e não há opção de sabor", () => {
    expect(flavorAsk({ description: "Consultar sabores", options: none })).toMatchObject({ plural: false });
    expect(flavorAsk({ description: "Os sabores das tapiocas são os mesmos sabores dos pastéis", options: none })).not.toBeNull();
    expect(flavorAsk({ description: "Temos crepes salgados e doces todos bem recheados", options: none })).not.toBeNull();
  });

  it("pede mais de um sabor quando a descrição fala em escolher 2 sabores", () => {
    const a = flavorAsk({ description: "Nossa porção contém 6 pasteizinhos podendo escolher 2 sabores por porção", options: none });
    expect(a?.plural).toBe(true);
    expect(a?.label).toBe("Quais sabores?");
  });

  it("não pede quando a loja já tem um grupo de sabor", () => {
    expect(flavorAsk({ description: "Consultar sabores", options: [{ name: "Sabor" }] })).toBeNull();
    expect(flavorAsk({ description: "Consultar sabores", options: [{ name: "Escolha os sabores" }] })).toBeNull();
  });

  it("não pede em descrição comum", () => {
    expect(flavorAsk({ description: "Batata sequinha e saborosa", options: none })).toBeNull();
    expect(flavorAsk({ description: "Chocolate com coco ralado", options: none })).toBeNull();
    expect(flavorAsk({ description: "", options: none })).toBeNull();
    expect(flavorAsk({ description: null, options: none })).toBeNull();
  });
});

describe("flavorNote", () => {
  it("junta o sabor com a observação", () => {
    expect(flavorNote(" carne com queijo ", "sem cebola")).toBe("Sabor: carne com queijo · sem cebola");
    expect(flavorNote("morango", "")).toBe("Sabor: morango");
    expect(flavorNote("", "sem cebola")).toBe("sem cebola");
  });
  it("cabe no limite da observação", () => {
    expect(flavorNote("x".repeat(200), "y".repeat(200)).length).toBeLessThanOrEqual(140);
  });
});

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
