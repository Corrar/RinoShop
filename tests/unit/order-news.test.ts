/** O que a página aberta diz quando o pedido anda: só para a frente, e nunca o que o próprio cliente fez. */
import { describe, expect, it } from "vitest";
import { orderNews } from "@/components/site/order-news";

const news = (from: string, to: string, more: object = {}) => orderNews(from, { status: to, cancelledBy: null, mode: "DELIVERY", ...more });

describe("aviso na tela", () => {
  it("diz o novo passo com as palavras do tipo de pedido", () => {
    expect(news("NEW", "ACCEPTED")).toEqual({ text: "A loja aceitou seu pedido.", good: true });
    expect(news("NEW", "ACCEPTED", { lead: true })?.text).toBe("A loja confirmou sua encomenda.");
    expect(news("NEW", "ACCEPTED", { booked: true, service: true })?.text).toBe("A loja confirmou seu horário.");
    expect(news("NEW", "ACCEPTED", { service: true })?.text).toBe("A loja confirmou seu pedido.");
    expect(news("ACCEPTED", "READY")?.text).toBe("Seu pedido saiu para entrega.");
    expect(news("ACCEPTED", "READY", { mode: "PICKUP" })?.text).toBe("Seu pedido está pronto para retirar.");
    expect(news("ACCEPTED", "READY", { service: true })?.text).toBe("O profissional está a caminho.");
    expect(news("ACCEPTED", "READY", { service: true, mode: "PICKUP" })?.text).toBe("Tudo pronto para atender você.");
    expect(news("READY", "COMPLETED")?.text).toBe("Pedido entregue.");
    expect(news("NEW", "READY")?.text).toBe("Seu pedido saiu para entrega.");
  });
  it("a loja cancelou: avisa, sem tom de festa; o próprio cliente cancelou: nada", () => {
    expect(news("NEW", "CANCELLED", { cancelledBy: "STORE" })).toEqual({ text: "A loja cancelou o pedido.", good: false });
    expect(news("NEW", "CANCELLED", { cancelledBy: "CUSTOMER" })).toBeNull();
  });
  it("falta anotada: não diz que a loja cancelou", () => {
    expect(news("ACCEPTED", "CANCELLED", { cancelledBy: "STORE", cancelReason: "Não compareceu" })).toEqual({ text: "A loja anotou que você não compareceu.", good: false });
  });
  it("parado ou para trás (horário remarcado): nada", () => {
    expect(news("NEW", "NEW")).toBeNull();
    expect(news("ACCEPTED", "NEW")).toBeNull();
    expect(news("READY", "ACCEPTED")).toBeNull();
  });
});
