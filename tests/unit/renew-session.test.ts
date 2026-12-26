/** Painel aberto por semanas: a consulta dos pedidos renova a sessão antes de ela vencer. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE, signSession, verifySession } from "@/lib/session";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
    set: (k: string, v: string) => void jar.set(k, v),
    delete: (k: string) => void jar.delete(k),
  }),
}));
const { renewSession } = await import("@/lib/auth");

const DAY = 24 * 60 * 60 * 1000;
const owner = { id: "u1", role: "MERCHANT", name: "Loja", sessionVersion: 2 };
async function loggedInDaysAgo(days: number) {
  vi.useFakeTimers({ now: Date.now() - days * DAY, toFake: ["Date"] });
  jar.set(SESSION_COOKIE, await signSession({ uid: "u1", role: "MERCHANT", name: "Loja", sv: 2 }));
  vi.useRealTimers();
  return jar.get(SESSION_COOKIE);
}

describe("renewSession", () => {
  beforeEach(() => {
    process.env.AUTH_SECRET ??= "segredo-de-teste-com-32-caracteres!!";
    jar.clear();
  });
  afterEach(() => void vi.useRealTimers());

  it("na segunda metade da validade grava uma sessão nova da mesma pessoa", async () => {
    const old = await loggedInDaysAgo(16);
    await renewSession(owner);
    expect(jar.get(SESSION_COOKIE)).not.toBe(old);
    const now = (await verifySession(jar.get(SESSION_COOKIE)))!;
    expect(now).toMatchObject({ uid: "u1", sv: 2 });
    expect(Date.now() / 1000 - now.iat!).toBeLessThan(60);
  });

  it("antes disso, ou sem sessão, não mexe em nada", async () => {
    const fresh = await loggedInDaysAgo(2);
    await renewSession(owner);
    expect(jar.get(SESSION_COOKIE)).toBe(fresh);
    jar.clear();
    await renewSession(owner);
    expect(jar.size).toBe(0);
  });
});
