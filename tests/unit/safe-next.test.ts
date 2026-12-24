/** Destino depois do login: cada papel tem a sua casa, mas o link do pedido volta para o pedido. */
import { describe, expect, it } from "vitest";
import { destination } from "@/app/(auth)/safe-next";

describe("destination", () => {
  it("cliente volta para onde estava", () => {
    expect(destination("CUSTOMER", "/loja/x")).toBe("/loja/x");
    expect(destination("CUSTOMER", null)).toBe("/");
  });

  it("lojista e admin vão para o painel, salvo o link de um pedido", () => {
    expect(destination("MERCHANT", "/loja/x")).toBe("/painel");
    expect(destination("MERCHANT", "/painel/pedidos")).toBe("/painel/pedidos");
    expect(destination("MERCHANT", "/pedido/abc/avaliar?t=1&nota=4")).toBe("/pedido/abc/avaliar?t=1&nota=4");
    expect(destination("ADMIN", "/pedido/abc?t=1")).toBe("/pedido/abc?t=1");
    expect(destination("ADMIN", "/")).toBe("/admin");
    expect(destination("MERCHANT", "/pedidos")).toBe("/painel");
    // QR code de avaliação do balcão: dono de loja também compra nas outras
    expect(destination("MERCHANT", "/loja/x/avaliar?c=abc&nota=4")).toBe("/loja/x/avaliar?c=abc&nota=4");
    expect(destination("MERCHANT", "/loja/x/avaliarx")).toBe("/painel");
  });

  it("convite e página da equipe valem para todos os papéis", () => {
    for (const role of ["CUSTOMER", "MERCHANT", "ADMIN"]) for (const to of ["/equipe/entrar/abc", "/indica/ABCD2345"]) expect(destination(role, to)).toBe(to);
    expect(destination("MERCHANT", "/equipes")).toBe("/painel");
  });
});
