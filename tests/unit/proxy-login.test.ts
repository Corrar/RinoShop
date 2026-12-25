/** Área restrita sem sessão: o login devolve para o mesmo endereço, com a busca, e nunca para fora do site. */
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { destination, safeNext } from "@/app/(auth)/safe-next";
import { proxy } from "@/proxy";

const BASE = "https://vitraa.teste";
async function login(path: string) {
  const res = await proxy(new NextRequest(`${BASE}${path}`));
  const to = new URL(res.headers.get("location")!);
  expect([to.origin, to.pathname]).toEqual([BASE, "/entrar"]);
  expect([...to.searchParams.keys()]).toEqual(["next"]);
  return to.searchParams.get("next")!;
}

describe("ida ao login", () => {
  it("guarda a busca: o link do e-mail abre o pedido ou a seção certa depois de entrar", async () => {
    for (const path of ["/painel/pedidos?pedido=abc123", "/painel/loja?secao=horarios", "/painel/produtos?filtro=sem-foto&q=p%C3%A3o%20%26%20leite"]) {
      const next = await login(path);
      expect(next).toBe(path);
      expect(destination("MERCHANT", safeNext(next))).toBe(path);
    }
    expect(destination("ADMIN", safeNext(await login("/admin/lojas?status=PENDING")))).toBe("/admin/lojas?status=PENDING");
    expect(await login("/painel")).toBe("/painel");
  });

  it("link \"Responder pelo Vitraa\": qualquer papel volta para o mesmo endereço depois de entrar", async () => {
    const path = "/equipe/responder/cmabc123";
    // fora do proxy: quem pede o login é a própria página
    expect((await proxy(new NextRequest(`${BASE}${path}`))).headers.get("location")).toBeNull();
    for (const role of ["CUSTOMER", "MERCHANT", "ADMIN"]) expect(destination(role, safeNext(path))).toBe(path);
  });

  it("busca que o login recusaria (longa demais ou com barra invertida): fica só o caminho", async () => {
    expect(await login(`/painel/produtos?q=${"a".repeat(600)}`)).toBe("/painel/produtos");
    expect(await login("/painel/produtos?q=a\\b")).toBe("/painel/produtos");
  });

  it("endereço de fora dentro da busca não vira destino", async () => {
    for (const path of ["/painel?next=https://mal.exemplo", "/painel?x=//mal.exemplo", "/painel?next=%2F%2Fmal.exemplo"]) {
      const to = destination("MERCHANT", safeNext(await login(path)));
      expect(new URL(to, BASE).origin).toBe(BASE);
      expect(new URL(to, BASE).pathname).toBe("/painel");
    }
  });
});
