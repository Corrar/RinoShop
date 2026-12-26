import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DeliveryZonesEditor, zonesFromText } from "@/components/painel/delivery-zones";
import { ProductOptionsEditor } from "@/components/painel/product-options";
import { moneyField } from "@/components/painel/schemas";
import { MAX_OPTION_PRICE, MAX_ZONE_FEE, parseZones } from "@/lib/cart";
import { MAX_MONEY_CENTS, money } from "@/lib/format";
import { typedMoneyError, zoneFeeError } from "@/lib/typed-money";

const INVALID = "Valor inválido. Use o formato 12,50.";

describe("valor digitado que o app não aceita", () => {
  it("texto que não é valor e valor acima do máximo têm mensagem", () => {
    for (const t of ["5,,50", "5.5.0", ",", "12a"]) expect(typedMoneyError(t, MAX_ZONE_FEE), t).toBe(INVALID);
    expect(typedMoneyError("700", MAX_ZONE_FEE)).toBe(`Valor alto demais (máximo ${money(MAX_ZONE_FEE)}).`);
  });

  it("0,00 é grátis, vazio não é erro", () => {
    for (const t of ["", "  ", "0", "0,00", "7,50", "500"]) expect(typedMoneyError(t, MAX_ZONE_FEE), t).toBeNull();
  });

  it("a mesma frase dos outros campos de dinheiro", () => {
    for (const t of ["5,,50", "9.000.000,00"]) expect(moneyField().safeParse(t).error?.issues[0].message).toBe(typedMoneyError(t, MAX_MONEY_CENTS));
  });
});

describe("taxa por bairro", () => {
  const sent = (text: string) => JSON.parse(JSON.stringify(zonesFromText(["Centro", "Vila Nova"], { centro: text })));

  it("o que não dá para ler vai vazio, não vira grátis", () => {
    expect(sent("5,,50")).toEqual([{ neighborhood: "Centro", fee: null }]);
    expect(sent("0,00")).toEqual([{ neighborhood: "Centro", fee: 0 }]);
    expect(sent("7,50")).toEqual([{ neighborhood: "Centro", fee: 750 }]);
    expect(sent(" ")).toEqual([]);
  });

  it("o servidor recusa dizendo o bairro, em vez de tirar o bairro ou dar entrega grátis", () => {
    expect(zoneFeeError(sent("5,,50"))).toBe(`Taxa de Centro: ${INVALID}`);
    expect(zoneFeeError(sent("700"))).toBe(`Taxa de Centro: Valor alto demais (máximo ${money(MAX_ZONE_FEE)}).`);
    expect(zoneFeeError([{ neighborhood: "Centro", fee: -1 }])).toContain("Taxa de Centro");
  });

  it("lista certa, vazia ou lixo: nada a dizer", () => {
    for (const v of [[], null, "x", [null, 3, { fee: null }], sent("0,00"), sent("500")]) expect(zoneFeeError(v)).toBeNull();
    expect(parseZones(sent("500"))).toHaveLength(1);
  });

  it("o campo com valor errado fica marcado e explica", () => {
    const html = (fee: number) =>
      renderToStaticMarkup(createElement(DeliveryZonesEditor, { neighborhoods: ["Centro"], zones: [{ neighborhood: "Centro", fee }], only: false, defaultFee: "5,00", onChange: () => {} }));
    expect(html(700_00)).toMatch(/aria-invalid="true"/);
    expect(html(700_00)).toContain("Valor alto demais");
    expect(html(5_00)).not.toContain("aria-invalid");
  });
});

describe("preço extra da opção", () => {
  const html = (price: number) =>
    renderToStaticMarkup(createElement(ProductOptionsEditor, { initial: [{ id: "g", name: "Tamanho", min: 1, max: 1, choices: [{ id: "a", name: "King", price }] }] }));

  it("o campo com valor errado fica marcado e explica", () => {
    expect(html(MAX_OPTION_PRICE + 100)).toMatch(/aria-invalid="true"/);
    expect(html(MAX_OPTION_PRICE + 100)).toContain("Valor alto demais");
    expect(html(850_00)).not.toContain("aria-invalid");
    expect(html(0)).not.toContain("aria-invalid");
  });
});
