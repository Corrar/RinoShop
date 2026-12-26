import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SaleHoursEditor } from "@/components/painel/product-sale-hours";
import { isAllDay, parseSaleHours, saleHoursError } from "@/lib/sale-hours";

const at = (from: string, to: string, days = [1, 2]) => ({ days, from, to });
const DIFFERENT = "O fim precisa ser diferente do começo.";
const html = (from: string, to: string) => renderToStaticMarkup(createElement(SaleHoursEditor, { value: at(from, to), onChange: () => {} }));

describe("horário de venda do produto", () => {
  it("dia todo é só 00:00 a 00:00", () => {
    expect(isAllDay(at("00:00", "00:00"))).toBe(true);
    expect(isAllDay(at("14:00", "14:00"))).toBe(false);
    expect(isAllDay(at("11:00", "14:00"))).toBe(false);
  });

  it("começo igual ao fim: os campos ficam na tela, com o aviso", () => {
    const page = html("14:00", "14:00");
    expect(page.match(/type="time"/g)).toHaveLength(2);
    expect(page).toContain(DIFFERENT);
    expect(page).toMatch(/aria-checked="true"[^>]*>Só num horário/);
    expect(html("11:00", "14:00")).not.toContain(DIFFERENT);
    expect(html("00:00", "00:00")).not.toContain('type="time"');
  });

  it("o servidor recusa em vez de gravar o dia todo", () => {
    expect(saleHoursError(at("14:00", "14:00"))).toBe(DIFFERENT);
    expect(saleHoursError(at("11:00", "14:00", []))).toBe("Escolha pelo menos um dia de venda, ou desligue o horário próprio.");
    for (const ok of [at("11:00", "14:00"), at("00:00", "00:00"), at("22:00", "02:00"), null]) expect(saleHoursError(ok)).toBeNull();
  });

  it("o que já está gravado continua valendo", () => {
    expect(parseSaleHours(at("00:00", "00:00"))).toEqual(at("00:00", "00:00"));
  });
});
