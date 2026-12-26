/** Área restrita sem sessão: o login devolve para o mesmo endereço, com a busca, e nunca para fora do site. */
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { destination, safeNext } from "@/app/(auth)/safe-next";
import { SESSION_COOKIE, SESSION_DAYS, signSession, verifySession } from "@/lib/session";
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

describe("sessão acabou com a tela aberta", () => {
  it("salvar ou tocar em um botão leva ao login e volta para a mesma tela", async () => {
    const send = (path: string, headers: Record<string, string>) => proxy(new NextRequest(`${BASE}${path}`, { method: "POST", headers }));
    const res = await send("/painel/loja?secao=horarios", { "next-action": "abc" });
    // o Next só entende este cabeçalho em uma ação; com location o navegador reenviava o formulário ao login
    expect(res.headers.get("location")).toBeNull();
    expect(res.status).toBe(200);
    const [to, kind] = res.headers.get("x-action-redirect")!.split(";");
    expect(kind).toBe("push");
    expect(new URL(to, BASE).pathname).toBe("/entrar");
    expect(new URL(to, BASE).searchParams.get("next")).toBe("/painel/loja?secao=horarios");
    expect((await send("/admin/lojas", { "next-action": "abc" })).headers.get("x-action-redirect")).toBe("/entrar?next=%2Fadmin%2Flojas;push");
    // formulário sem JavaScript: redirecionamento comum
    expect(new URL((await send("/painel/loja", {})).headers.get("location")!).pathname).toBe("/entrar");
  });
});

describe("aparelho em uso continua na conta", () => {
  process.env.AUTH_SECRET ??= "segredo-de-teste-com-32-caracteres!!";
  const DAY = 24 * 60 * 60 * 1000;
  afterEach(() => void vi.useRealTimers());
  const signedDaysAgo = async (days: number) => {
    vi.useFakeTimers({ now: Date.now() - days * DAY, toFake: ["Date"] });
    const token = await signSession({ uid: "u1", role: "MERCHANT", name: "Loja", sv: 4 });
    vi.useRealTimers();
    return token;
  };
  const open = (token: string, dest = "document", method = "GET") =>
    proxy(new NextRequest(`${BASE}/painel`, { method, headers: { cookie: `${SESSION_COOKIE}=${token}`, "sec-fetch-dest": dest, ...(method === "POST" && { "next-action": "abc" }) } }));

  it("abrir uma página na segunda metade da validade renova por mais 30 dias, com a mesma versão", async () => {
    const res = await open(await signedDaysAgo(20));
    const cookie = res.cookies.get(SESSION_COOKIE)!;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 24 * 60 * 60 });
    const renewed = (await verifySession(cookie.value))!;
    expect(renewed).toMatchObject({ uid: "u1", role: "MERCHANT", sv: 4 });
    expect(Date.now() / 1000 - renewed.iat!).toBeLessThan(60);
  });

  it("sessão nova, vencida, ação ou busca em segundo plano: não mexe no cookie", async () => {
    expect((await open(await signedDaysAgo(3))).cookies.get(SESSION_COOKIE)).toBeUndefined();
    expect((await open(await signedDaysAgo(31))).cookies.get(SESSION_COOKIE)).toBeUndefined();
    const old = await signedDaysAgo(20);
    expect((await open(old, "empty")).cookies.get(SESSION_COOKIE)).toBeUndefined();
    expect((await open(old, "empty", "POST")).cookies.get(SESSION_COOKIE)).toBeUndefined();
  });
});
