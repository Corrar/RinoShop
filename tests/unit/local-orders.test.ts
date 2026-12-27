/** Pedidos guardados no aparelho: quem aparece em /pedidos e o que sai junto com o histórico. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/components/site/cart/my-orders";

const local = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("@/components/site/cart/local-store", async (original) => ({ ...(await original<object>()), useLocalStore: () => local.list }));

const { LocalOrders, deviceOrders, forgetOrders, linkOrders, syncTotals } = await import("@/components/site/local-orders");
const { myOrdersStore, rememberOrder } = await import("@/components/site/cart/my-orders");

const row = (id: string, account?: string): LocalOrder => ({ id, token: `t-${id}`, number: 7, storeName: `Loja ${id}`, storeSlug: "x", total: 1000, createdAt: 1, ...(account ? { account } : {}) });

describe("deviceOrders", () => {
  it("só o pedido feito sem login e que a conta já não mostra", () => {
    expect(deviceOrders([row("a"), row("b", "outra-conta"), row("c")], ["c"]).map((o) => o.id)).toEqual(["a"]);
  });
});

describe("a lista de /pedidos", () => {
  const html = (exclude: string[] = []) => renderToStaticMarkup(createElement(LocalOrders, { exclude, title: "Neste aparelho", empty: "Nenhum pedido" }));
  it("celular dividido: o pedido da conta que saiu não aparece, nem o link dele", () => {
    local.list = [row("a", "conta-que-saiu")];
    expect(html()).toBe("Nenhum pedido");
    local.list = [row("a", "conta-que-saiu"), row("b")];
    expect(html()).toContain("/pedido/b?t=t-b");
    expect(html()).not.toContain("/pedido/a");
  });
});

describe("removido do histórico", () => {
  beforeEach(() => {
    const saved = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) } });
  });
  afterEach(() => void vi.unstubAllGlobals());

  it("sai também do aparelho: o feito sem conta e guardado nela depois não volta à página", () => {
    for (const id of ["a", "b", "c"]) rememberOrder(row(id));
    forgetOrders(["a", "c", "não está aqui"]);
    expect(myOrdersStore.get().map((o) => o.id)).toEqual(["b"]);
  });
});

describe("pedido sem conta que entrou numa conta depois", () => {
  beforeEach(() => {
    const saved = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) } });
  });
  afterEach(() => void vi.unstubAllGlobals());

  it("vira da conta no aparelho também: quem usa o celular depois dela não vê", () => {
    myOrdersStore.set(() => [row("guardado"), row("sem-conta"), row("de-outra", "outra-conta")]);
    linkOrders(["guardado", "de-outra", "de outro aparelho"], "ana");
    expect(myOrdersStore.get().map((o) => [o.id, o.account])).toEqual([["guardado", "ana"], ["sem-conta", undefined], ["de-outra", "outra-conta"]]);
    // a conta saiu: só o feito sem conta continua na lista
    expect(deviceOrders(myOrdersStore.get(), []).map((o) => o.id)).toEqual(["sem-conta"]);
  });

  it("nada a marcar: não mexe no que está guardado", () => {
    myOrdersStore.set(() => [row("a", "ana"), row("b")]);
    const before = myOrdersStore.get();
    linkOrders(["a"], "ana");
    expect(myOrdersStore.get()).toBe(before);
  });
});

describe("pedido por peso feito sem conta", () => {
  beforeEach(() => {
    const saved = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) } });
  });
  afterEach(() => void vi.unstubAllGlobals());
  const now = (over: object) => ({ a: { status: "READY", mode: "PICKUP", leadTimeDays: null, scheduledSlot: null, service: false, tz: "America/Sao_Paulo" as const, updatedAt: "2026-12-26T10:00:00.000Z", ...over } });

  it("depois de pesar, o total certo fica guardado no aparelho; os outros pedidos não mudam", () => {
    myOrdersStore.set(() => [{ ...row("a"), total: 20500, estimate: "ABOUT" }, row("b")]);
    syncTotals(now({ total: 21850, estimate: null, measured: "pediu 2 kg, pesou 2,15 kg" }));
    expect(myOrdersStore.get().map((o) => [o.total, o.estimate ?? null])).toEqual([[21850, null], [1000, null]]);
  });
  it("nada mudou, ou o pedido não é por peso: não mexe no que está guardado", () => {
    myOrdersStore.set(() => [row("a")]);
    const before = myOrdersStore.get();
    syncTotals(now({ total: 1000, estimate: null, measured: "2 kg" }));
    syncTotals(now({ total: 900, estimate: null, measured: null }));
    syncTotals(now({}));
    expect(myOrdersStore.get()).toBe(before);
  });
});
