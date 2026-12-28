/** Destino depois do login: cada papel tem a sua casa, mas o link do pedido volta para o pedido. */
import { describe, expect, it } from "vitest";
import { destination, loginHref, safeNext } from "@/app/(auth)/safe-next";
import { continueCartHref } from "@/lib/cart-reminder-rules";
import { favoriteLogin } from "@/lib/favorite-resume";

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

  it("cartão fidelidade do balcão e orçamento de outra loja: dono de loja também é cliente", () => {
    for (const role of ["CUSTOMER", "MERCHANT", "ADMIN"]) for (const to of ["/loja/x/cartao", "/loja/x/cartao?a=1", "/orcamento/abc?t=1", "/matricula/abc?t=1"]) expect(destination(role, to), `${role} ${to}`).toBe(to);
    expect(destination("MERCHANT", "/loja/x/cartaox")).toBe("/painel");
    expect(destination("ADMIN", "/orcamentos")).toBe("/admin");
  });

  it("coração e sacola de outra loja: a volta termina o que a pessoa pediu", () => {
    const heart = (address: string) => safeNext(new URL(favoriteLogin(new URL(address, "http://vitraa.local"), "abc"), "http://vitraa.local").searchParams.get("next"))!;
    for (const role of ["CUSTOMER", "MERCHANT", "ADMIN"])
      for (const to of [heart("/loja/x"), heart("/"), heart("/buscar?q=pizza&aberto=1"), continueCartHref("x")]) expect(destination(role, to), `${role} ${to}`).toBe(to);
    // só a palavra na busca não é pedido nenhum
    expect(destination("MERCHANT", "/buscar?q=favoritar")).toBe("/painel");
    expect(destination("ADMIN", "/loja/x?nao-favoritar=abc")).toBe("/admin");
  });

  it("convite e página da equipe valem para todos os papéis", () => {
    for (const role of ["CUSTOMER", "MERCHANT", "ADMIN"]) for (const to of ["/equipe/entrar/abc", "/indica/ABCD2345"]) expect(destination(role, to)).toBe(to);
    expect(destination("MERCHANT", "/equipes")).toBe("/painel");
  });
});

describe("safeNext", () => {
  it("aceita caminho do site com busca", () => {
    for (const v of ["/painel/pedidos?pedido=abc", "/painel/loja?secao=horarios#topo", "/painel?next=https://mal.exemplo"]) expect(safeNext(v)).toBe(v);
  });
  it("recusa endereço de fora, barra invertida, controle e as telas de entrar", () => {
    for (const v of ["https://mal.exemplo/painel?x=1", "//mal.exemplo?x=1", "/\\mal.exemplo", "/painel?q=a\\b", "/\t/mal.exemplo", "/.//mal.exemplo", "/entrar?next=/painel", `/painel?q=${"a".repeat(600)}`, "", undefined])
      expect(safeNext(v), String(v)).toBeNull();
  });
});

describe("loginHref", () => {
  /** o que a tela de entrar vai aceitar como volta */
  const back = (href: string) => safeNext(new URL(href, "http://vitraa.local").searchParams.get("next"));
  it("volta para a mesma tela, com o segredo do pedido ou a busca", () => {
    expect(loginHref("/")).toBe("/entrar");
    expect(loginHref("/pedidos")).toBe("/entrar?next=%2Fpedidos");
    expect(loginHref("/pedido/a", "?t=1")).toBe("/entrar?next=%2Fpedido%2Fa%3Ft%3D1");
    expect(back(loginHref("/buscar", "?q=p%C3%A3o+de+queijo"))).toBe("/buscar?q=p%C3%A3o+de+queijo");
  });
  it("no início o que vem depois do ? é recado de uma vez só: não volta depois de entrar", () => {
    expect(loginHref("/", "?conta=excluida")).toBe("/entrar");
    expect(loginHref("/", "?filtrar=1")).toBe("/entrar");
  });
  it("busca que a tela de entrar recusaria (comprida demais, barra invertida): perde a busca, não a página", () => {
    expect(back(loginHref("/buscar", `?q=${"a".repeat(600)}`))).toBe("/buscar");
    expect(back(loginHref("/buscar", "?q=a\\b"))).toBe("/buscar");
  });
});
