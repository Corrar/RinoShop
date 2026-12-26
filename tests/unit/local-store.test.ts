/** Sacola e dados do cliente guardados no aparelho: sem poder gravar, valem na memória enquanto a página está aberta. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLocalStore } from "@/components/site/cart/local-store";

const KEY = "teste:lista";
const list = () => createLocalStore<string[]>(KEY, [], (v) => (Array.isArray(v) ? v.map(String) : null));

let disk: Map<string, string>;
/** o que o aparelho deixa fazer com o que está guardado */
let can: { read: boolean; write: boolean };
const refuse = () => {
  throw new Error("QuotaExceededError");
};

beforeEach(() => {
  disk = new Map();
  can = { read: true, write: true };
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => (can.read ? (disk.get(k) ?? null) : refuse()),
      setItem: (k: string, v: string) => (can.write ? void disk.set(k, v) : refuse()),
      removeItem: (k: string) => (can.write ? void disk.delete(k) : refuse()),
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("aparelho que não deixa gravar", () => {
  it("cheio: o item novo fica na sacola, por cima do que já estava guardado", () => {
    disk.set(KEY, '["suco"]');
    const store = list();
    can.write = false;
    store.set((prev) => [...prev, "bolo"]);
    expect(store.get()).toEqual(["suco", "bolo"]);
    store.set((prev) => [...prev, "pastel"]);
    expect(store.get()).toEqual(["suco", "bolo", "pastel"]);
  });

  it("bloqueado para tudo: também fica na memória", () => {
    can.read = can.write = false;
    const store = list();
    store.set(["bolo"]);
    expect(store.get()).toEqual(["bolo"]);
  });

  it("apagar que o aparelho recusa não traz de volta o que saiu", () => {
    disk.set(KEY, '["suco"]');
    const store = list();
    expect(store.get()).toEqual(["suco"]);
    can.write = false;
    store.remove();
    expect(store.get()).toEqual([]);
  });

  it("outra aba conseguiu gravar depois: vale o que está guardado", () => {
    const store = list();
    can.write = false;
    store.set(["bolo"]);
    disk.set(KEY, '["pizza"]');
    expect(store.get()).toEqual(["pizza"]);
  });
});

describe("aparelho normal", () => {
  it("grava, lê de novo e apaga", () => {
    const store = list();
    store.set(["bolo"]);
    expect(disk.get(KEY)).toBe('["bolo"]');
    expect(list().get()).toEqual(["bolo"]);
    store.remove();
    expect([store.get(), disk.has(KEY)]).toEqual([[], false]);
  });
});
