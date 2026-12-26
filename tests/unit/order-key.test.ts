/**
 * Chave do envio do pedido: a resposta se perdeu e o cliente fechou o app. Ao abrir de novo, o mesmo
 * pedido vai com a mesma chave (o servidor devolve o que já criou), em vez de virar um segundo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SHOP = "loja-1";
const fakeStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
let local: ReturnType<typeof fakeStorage>;

/** Abre o app: página nova, a aba (sessionStorage) começa vazia e o aparelho (localStorage) é o mesmo */
async function openApp() {
  vi.resetModules();
  const sessionStorage = fakeStorage();
  vi.stubGlobal("sessionStorage", sessionStorage);
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("window", { localStorage: local, sessionStorage });
  return import("@/components/site/cart/order-key");
}

beforeEach(() => {
  local = fakeStorage();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-26T15:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

describe("chave do envio", () => {
  it("fechou o app antes da resposta e abriu de novo: a mesma chave", async () => {
    const a = await openApp();
    const key = a.newKey();
    a.setPendingKey(SHOP, key);
    later(5);
    const b = await openApp();
    expect(b.pendingKey(SHOP)).toBe(key);
    expect(b.pendingKey("outra-loja")).toBe("");
  });

  it("vale por 2 horas depois do último envio; mais tarde é outro pedido", async () => {
    const a = await openApp();
    const key = a.newKey();
    a.setPendingKey(SHOP, key);
    later(100);
    expect((await openApp()).pendingKey(SHOP)).toBe(key);
    // tentou de novo, e a resposta também se perdeu: conta deste envio
    (await openApp()).setPendingKey(SHOP, key);
    later(100);
    expect((await openApp()).pendingKey(SHOP)).toBe(key);
    later(21);
    expect((await openApp()).pendingKey(SHOP)).toBe("");
  });

  it("relógio do celular acertado para trás não prende a chave para sempre", async () => {
    const a = await openApp();
    a.setPendingKey(SHOP, a.newKey());
    later(-3 * 60);
    expect((await openApp()).pendingKey(SHOP)).toBe("");
  });

  it("pedido confirmado: a próxima sacola começa com outra chave", async () => {
    const a = await openApp();
    a.setPendingKey(SHOP, a.newKey());
    a.setPendingKey(SHOP, null);
    expect(a.pendingKey(SHOP)).toBe("");
    expect((await openApp()).pendingKey(SHOP)).toBe("");
  });

  it("chave estragada no aparelho não vai no pedido (o servidor recusaria todos os envios)", async () => {
    for (const bad of ["lixo", "{}", '{"key":"curta","at":1}', `{"key":"com espaço e acento é","at":${Date.now()}}`, `{"key":"${"a".repeat(65)}","at":${Date.now()}}`, `{"key":"${"a".repeat(36)}"}`]) {
      local.setItem(`vitraa:order-key:${SHOP}`, bad);
      expect((await openApp()).pendingKey(SHOP), bad).toBe("");
    }
  });

  it("aparelho que não deixa gravar: a chave fica na memória da página", async () => {
    local.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    const a = await openApp();
    const key = a.newKey();
    a.setPendingKey(SHOP, key);
    expect(a.pendingKey(SHOP)).toBe(key);
  });
});
