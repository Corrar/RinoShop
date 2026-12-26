/** Pedidos guardados no aparelho: quem aparece em /pedidos e o que sai junto com o histórico. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/components/site/cart/my-orders";

const local = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("@/components/site/cart/local-store", async (original) => ({ ...(await original<object>()), useLocalStore: () => local.list }));

const { LocalOrders, deviceOrders, forgetOrders, linkOrders } = await import("@/components/site/local-orders");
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
