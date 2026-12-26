import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LiveOrderCard, type LiveOrderCardProps } from "@/components/site/home/live-order-card";

/** o que o leitor de tela ouve, o título do cartão e a etapa marcada na barra */
const words = (over: Partial<LiveOrderCardProps>) => {
  const html = renderToStaticMarkup(
    createElement(LiveOrderCard, { storeName: "Loja", logoUrl: null, brandColor: null, number: 7, status: "ACCEPTED", mode: "PICKUP", leadTimeDays: null, href: "/pedido/x", ...over }),
  );
  return [
    html.match(/aria-label="Pedido em andamento em Loja: ([^"]+)"/)?.[1],
    html.match(/<span class="mt-2\.5 block[^"]*">([^<]+)</)?.[1],
    html.match(/aria-current="step">.*?<span class="mt-1 [^"]*">([^<]+)</)?.[1],
  ];
};

describe("cartão do pedido em andamento: o título e a barra dizem a mesma coisa", () => {
  it("pedido para agora", () => expect(words({})).toEqual(["Em preparo", "Em preparo", "Em preparo"]));
  it("agendado: confirmado até a loja começar, depois em preparo", () => {
    expect(words({ scheduledWhen: "amanhã, às 18:30", scheduledAhead: true })).toEqual(["Agendado", "Agendado", "Confirmado"]);
    expect(words({ scheduledWhen: "hoje, às 18:30", scheduledAhead: false })).toEqual(["Em preparo", "Em preparo", "Em preparo"]);
  });
  it("sem saber se já é hora, vale o horário combinado", () =>
    expect(words({ scheduledWhen: "amanhã, às 18:30" })).toEqual(["Agendado", "Agendado", "Confirmado"]));
  it("encomenda", () => expect(words({ leadTimeDays: 3 })).toEqual(["Encomendado", "Encomendado", "Confirmado"]));
  it("serviço", () => expect(words({ service: true })).toEqual(["Confirmado", "Confirmado", "Confirmado"]));
});
