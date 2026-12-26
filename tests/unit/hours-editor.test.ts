import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HoursEditor } from "@/components/painel/hours-editor";
import { storeClosedMessage } from "@/lib/orders";
import type { OpeningHours } from "@/lib/hours";

const screen = (value: OpeningHours) => renderToStaticMarkup(createElement(HoursEditor, { name: "openingHours", value, onChange: () => {} }));

describe("editor de horários com todos os dias desligados", () => {
  it("avisa que a loja continua recebendo pedidos e mostra onde pausar", () => {
    const html = screen({});
    // a regra que o aviso conta: sem horário nenhum, o pedido entra a qualquer hora
    expect(storeClosedMessage("{}", new Date("2026-12-26T06:00:00Z"))).toBeNull();
    expect(html).toContain("continua recebendo pedidos");
    expect(html).toContain("Horário não informado");
    expect(html).toContain("Pausar em Pedidos");
    expect(html).toContain('role="status"');
  });

  it("com um dia ligado, o aviso some", () => {
    expect(screen({ "6": [["08:00", "12:00"]] })).not.toContain("continua recebendo pedidos");
  });

  it("dia sem nenhuma faixa conta como desligado", () => {
    expect(screen({ "1": [] })).toContain("continua recebendo pedidos");
  });
});
