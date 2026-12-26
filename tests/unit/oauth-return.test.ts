/** Desistiu ou falhou no Google/Apple: a tela de entrar volta com o destino e o motivo que tinha antes. */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (c: string | { name: string }) => void jar.delete(typeof c === "string" ? c : c.name),
  }),
}));

const login = vi.hoisted(() => ({ passwordTurnedOff: false, mailed: [] as unknown[][] }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (fn: () => unknown) => void fn() }));
vi.mock("@/lib/auth", () => ({ createSession: async () => {}, getCurrentUser: async () => null }));
vi.mock("@/lib/rate-limit", async (original) => ({ ...(await original<object>()), rateLimit: async () => ({ ok: true, retryAfterSec: 0 }) }));
vi.mock("@/lib/oauth", async (original) => ({ ...(await original<object>()), finishFlow: async () => ({ email: "ana@teste.vitraa" }) }));
vi.mock("@/lib/social-login", () => ({
  loginWithProfile: async () => ({ ok: true, user: { id: "u1", role: "MERCHANT", name: "Ana", sessionVersion: 1 }, created: false, passwordTurnedOff: login.passwordTurnedOff }),
  sendPasswordOffEmail: async (...a: unknown[]) => void login.mailed.push(a),
}));

process.env.AUTH_SECRET = "x".repeat(48);
process.env.GOOGLE_CLIENT_ID = "google-client.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "google-secret";
for (const k of ["APPLE_CLIENT_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"]) delete process.env[k];

const { FLOW_COOKIE, readFlow, startFlow } = await import("@/lib/oauth");
const { PASSWORD_OFF_COOKIE } = await import("@/lib/password-off");
const callback = await import("@/app/api/auth/[provider]/callback/route");
const start = await import("@/app/api/auth/[provider]/route");

const at = (path: string) => new NextRequest(`http://localhost:3000${path}`);
const ctx = (provider: string) => ({ params: Promise.resolve({ provider }) });
/** volta do Google com esta busca, numa tentativa que ia para `next`; devolve o endereço da tela de entrar */
async function back(query: string, next: string | null) {
  jar.set(FLOW_COOKIE, (await startFlow("google", next)).cookie);
  const res = await callback.GET(at(`/api/auth/google/callback?${query}`), ctx("google"));
  expect(res.status).toBe(303);
  return new URL(res.headers.get("location")!);
}
const parts = (u: URL) => ({ path: u.pathname, ...Object.fromEntries(u.searchParams) });

beforeEach(() => jar.clear());

describe("volta do Google sem entrar", () => {
  it("desistiu: guarda o destino e diz de novo por que a conta é pedida", async () => {
    expect(parts(await back("error=access_denied&state=x", "/loja/a?favoritar=abc"))).toEqual({ path: "/entrar", erro: "cancelado", next: "/loja/a?favoritar=abc", motivo: "favorito" });
    expect(parts(await back("error=access_denied&state=x", "/pedido/cm1/guardar?t=abc"))).toEqual({ path: "/entrar", erro: "cancelado", next: "/pedido/cm1/guardar?t=abc", motivo: "pedido" });
    expect(parts(await back("error=access_denied&state=x", "/equipe/entrar/abc"))).toEqual({ path: "/entrar", erro: "cancelado", next: "/equipe/entrar/abc" });
  });

  it("a tentativa não confere: também guarda", async () => {
    expect(parts(await back("code=1&state=outro", "/indica/ABCD2345"))).toEqual({ path: "/entrar", erro: "expirou", next: "/indica/ABCD2345" });
  });

  it("não ia para lugar nenhum, ou o cookie venceu: só o aviso", async () => {
    expect(parts(await back("error=access_denied", null))).toEqual({ path: "/entrar", erro: "cancelado" });
    jar.clear();
    const res = await callback.GET(at("/api/auth/google/callback?error=access_denied"), ctx("google"));
    expect(parts(new URL(res.headers.get("location")!))).toEqual({ path: "/entrar", erro: "cancelado" });
  });

  it("a tentativa vale uma vez: o cookie sai", async () => {
    await back("error=access_denied", "/perfil");
    expect(jar.has(FLOW_COOKIE)).toBe(false);
  });
});

describe("entrou", () => {
  async function enter(next: string | null) {
    const { cookie } = await startFlow("google", next);
    jar.set(FLOW_COOKIE, cookie);
    const state = (await readFlow(cookie, "google"))!.state;
    return (await callback.GET(at(`/api/auth/google/callback?code=1&state=${state}`), ctx("google"))).headers.get("location");
  }
  it("a senha antiga foi desligada: segue para o destino, e avisa na próxima tela e por e-mail", async () => {
    login.passwordTurnedOff = true;
    expect(await enter("/pedido/cm1?t=abc")).toBe("http://localhost:3000/pedido/cm1?t=abc");
    expect(jar.get(PASSWORD_OFF_COOKIE)).toBe("google");
    expect(login.mailed).toEqual([["ana@teste.vitraa", "Ana", "google"]]);
  });
  it("nada mudou na senha: não avisa", async () => {
    login.passwordTurnedOff = false;
    login.mailed.length = 0;
    expect(await enter(null)).toBe("http://localhost:3000/painel");
    expect(jar.has(PASSWORD_OFF_COOKIE)).toBe(false);
    expect(login.mailed).toEqual([]);
  });
});

describe("botão do Google ou da Apple que não pode começar", () => {
  const go = async (provider: string, next: string) => {
    const res = await start.GET(at(`/api/auth/${provider}?next=${encodeURIComponent(next)}`), ctx(provider));
    return parts(new URL(res.headers.get("location")!));
  };
  it("provedor desligado: guarda o destino, se for do próprio site", async () => {
    expect(await go("apple", "/loja/a?favoritar=abc")).toEqual({ path: "/entrar", erro: "indisponivel", next: "/loja/a?favoritar=abc", motivo: "favorito" });
    expect(await go("apple", "https://mal.exemplo/x")).toEqual({ path: "/entrar", erro: "indisponivel" });
  });
});
