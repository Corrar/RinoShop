import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HoursEditor } from "@/components/painel/hours-editor";
import { withDay } from "@/components/painel/hours-shift";
import { hoursSchema } from "@/components/painel/schemas";
import { CLOSED_WEEK, type OpeningHours } from "@/lib/hours";
import { storeClosedMessage } from "@/lib/orders";
import { hoursSummary } from "@/lib/store-sections";

const screen = (value: OpeningHours) => renderToStaticMarkup(createElement(HoursEditor, { name: "openingHours", value, onChange: () => {} }));
const saved = (value: OpeningHours) => JSON.stringify(hoursSchema.parse(JSON.stringify(value)));

describe("editor de horários com todos os dias desligados", () => {
  it("nunca informou: avisa que continua recebendo pedidos e oferece fechar a semana", () => {
    const html = screen({});
    expect(storeClosedMessage("{}", new Date("2026-12-26T06:00:00Z"))).toBeNull();
    expect(html).toContain("continua recebendo pedidos");
    expect(html).toContain("Horário não informado");
    expect(html).toContain("Fechar todos os dias");
    expect(html).toContain('role="status"');
  });

  it("fechou todos os dias: avisa que não recebe pedidos e deixa voltar atrás", () => {
    const html = screen(CLOSED_WEEK);
    expect(html).toContain("não recebe pedidos");
    expect(html).not.toContain("continua recebendo pedidos");
    expect(html).toContain("Não informar horário");
  });

  it("desligar o último dia fecha a semana; ligar um dia tira da semana fechada", () => {
    const day: OpeningHours = { "6": [["08:00", "12:00"]] };
    expect(withDay(day, 6, [])).toEqual(CLOSED_WEEK);
    expect(withDay(CLOSED_WEEK, 6, [["08:00", "12:00"]])).toEqual(day);
    expect(withDay({ ...day, "1": [["08:00", "18:00"]] }, 1, [])).toEqual(day);
  });

  it("o que é salvo separa os dois casos", () => {
    expect(saved({})).toBe("{}");
    expect(saved(CLOSED_WEEK)).toBe(JSON.stringify(CLOSED_WEEK));
    // página aberta antes desta versão, ou dia solto sem faixa: continua "não informado"
    expect(saved({ "1": [] })).toBe("{}");
    expect(saved({ ...CLOSED_WEEK, "1": [["08:00", "18:00"]] })).toBe('{"1":[["08:00","18:00"]]}');
  });

  it("com um dia ligado, nenhum aviso", () => {
    const html = screen({ "6": [["08:00", "12:00"]] });
    expect(html).not.toContain("continua recebendo pedidos");
    expect(html).not.toContain("não recebe pedidos");
  });

  it("resumo em Minha loja", () => {
    expect(hoursSummary({})).toBeNull();
    expect(hoursSummary(CLOSED_WEEK)).toBe("Fechada todos os dias");
  });
});
