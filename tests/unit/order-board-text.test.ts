import { describe, expect, it } from "vitest";
import { boardTitle, etaPrompt, keepTitle, readyMessage } from "@/components/painel/order-board-text";

describe("título da aba do quadro", () => {
  it("conta os pedidos novos; sem nenhum, é o título da página", () => {
    expect(boardTitle(4, "Sabor da Praça")).toEqual({ base: "Pedidos · Painel Vitraa", mine: "(4) Novo pedido! · Sabor da Praça" });
    expect(boardTitle(0, "Sabor da Praça")).toEqual({ base: "Pedidos · Painel Vitraa", mine: "Pedidos · Painel Vitraa" });
    expect(boardTitle(0, "Sabor da Praça", true).mine).toBe("Pedidos · Equipe Vitraa");
  });
  it("a página atualizada regrava o título dela: o aviso volta; o título de outra tela fica", () => {
    const { base, mine } = boardTitle(4, "Loja");
    expect(keepTitle(base, mine, base)).toBe(mine);
    expect(keepTitle(mine, mine, base)).toBeNull();
    expect(keepTitle("Produtos · Painel Vitraa", mine, base)).toBeNull();
    // sem pedido novo não há o que regravar (senão o vigia do título nunca pararia)
    expect(keepTitle(base, base, base)).toBeNull();
  });
});

it("mensagem pronta quando o app não tem por onde avisar o cliente", () => {
  expect(readyMessage({ customerName: "Ana Souza", number: 7 }, "Doceria", "total R$ 218,50")).toBe("Olá, Ana! Aqui é Doceria. O seu pedido #0007 está pronto: total R$ 218,50.");
});

describe("pergunta da previsão ao aceitar", () => {
  it("só fala em entrega quando é entrega", () => {
    expect(etaPrompt({ lead: false, mode: "DELIVERY", service: false })).toBe("Previsão de entrega (opcional)");
    expect(etaPrompt({ lead: false, mode: "PICKUP", service: false })).toBe("Fica pronto em (opcional)");
    expect(etaPrompt({ lead: false, mode: null, service: false })).toBe("Fica pronto em (opcional)");
  });
  it("serviço não é entrega nem fica pronto; encomenda pede o prazo", () => {
    for (const mode of ["DELIVERY", "PICKUP"]) {
      expect(etaPrompt({ lead: false, mode, service: true })).toBe("Previsão de atendimento (opcional)");
      expect(etaPrompt({ lead: true, mode, service: false })).toBe("Prazo para ficar pronto");
    }
  });
});
