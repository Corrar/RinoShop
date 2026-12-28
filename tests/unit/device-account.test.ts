/** Celular dividido: quando a conta sai ou troca, nada do que ela fez no aparelho aparece para a próxima pessoa. */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accountChange, pageAccountWrong } from "@/lib/device-account";
import { addressMetaStore, addressStore, clearAddress, saveAddress, syncAddress } from "@/components/site/address-store";
import { activeCartStore, cartStore, customerStore, EMPTY_CUSTOMER, type StoredCart } from "@/components/site/cart/cart-storage";
import { myOrdersStore, type LocalOrder } from "@/components/site/cart/my-orders";
import { pendingKey, setPendingKey } from "@/components/site/cart/order-key";
import { deviceAccount, settleAccount } from "@/components/site/cart/device-account";
import { deviceOrders } from "@/components/site/local-orders";
import { myQuotesStore, type LocalQuote } from "@/components/site/quote/my-quotes";
import { deviceQuotes } from "@/components/site/quote/quote-list";
import { getQuoteDraft, setQuoteDraft } from "@/components/site/quote/quote-draft";
import { orderStore } from "@/components/motoboy-app/deliveries/order-store";
import { readRecent, RECENT_KEY } from "@/components/site/search-box";
import { recentDeviceOrders } from "@/lib/home-personal-rules";
import { NO_PROFILE } from "@/lib/address-sync";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

const ana = { account: "ana", name: "Ana Lima", phone: "(18) 99876-5432" };
const bia = { account: "bia", name: "Bia Dias", phone: "(18) 99111-2222" };
const home = { street: "Rua Secreta", number: "77", neighborhood: "Vila Nova", reference: "portão azul" };
const bag = (storeId: string): StoredCart => ({ v: 1, storeId, storeName: `Loja ${storeId}`, storeSlug: storeId, lines: [{ key: "k", productId: "p", qty: 1, note: "sem cebola" }], coupon: "VOLTA10", mode: "DELIVERY", updatedAt: 1 });
const order = (id: string, more: Partial<LocalOrder> = {}): LocalOrder => ({ id, token: "t", number: 1, storeName: "Loja", storeSlug: "loja", total: 100, createdAt: 1, ...more });
const quote = (id: string, more: Partial<LocalQuote> = {}): LocalQuote => ({ id, token: "t", storeName: "Loja", text: "muro", createdAt: 1, ...more });

/** o que as telas fazem ao abrir com esta conta (null = sem login) */
function open(who: typeof ana | null) {
  settleAccount(who ?? NO_PROFILE);
  syncAddress(who?.account ?? null);
}
/** tudo o que uma pessoa deixa no aparelho, em duas lojas */
function use() {
  cartStore("lanche").set(bag("lanche"));
  cartStore("salao").set(bag("salao"));
  activeCartStore.set("lanche");
  customerStore.set({ ...EMPTY_CUSTOMER, name: "Tia Rosa", phone: "(18) 98888-7777", payment: "CASH", changeFor: 5000 });
  saveAddress(home);
  localStorage.setItem(RECENT_KEY, JSON.stringify(["remédio para ansiedade"]));
  setPendingKey("lanche", "0123456789abcdef-x");
  setQuoteDraft("salao", { text: "Casamento em março", wishDate: "20/03" });
}
const bags = () => [cartStore("lanche").get(), cartStore("salao").get(), activeCartStore.get()];
function expectEmpty(name = "", phone = "") {
  expect(bags()).toEqual([null, null, null]);
  expect(customerStore.get()).toEqual({ ...EMPTY_CUSTOMER, name, phone });
  expect(addressStore.get().street).toBe("");
  expect(readRecent()).toEqual([]);
  expect(pendingKey("lanche")).toBe("");
  expect(getQuoteDraft("salao")).toEqual({ text: "", wishDate: "", photosLost: false });
}

beforeEach(() => {
  const local = memoryStorage();
  vi.stubGlobal("window", { localStorage: local });
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("sessionStorage", memoryStorage());
  setQuoteDraft("salao", null);
});
afterEach(() => void vi.unstubAllGlobals());

describe("o que aconteceu com a conta do aparelho", () => {
  it("entrou, saiu, trocou ou nada mudou", () => {
    expect(accountChange("", "")).toBe("same");
    expect(accountChange("ana", "ana")).toBe("same");
    expect(accountChange("", "ana")).toBe("entered");
    expect(accountChange("ana", "")).toBe("left");
    expect(accountChange("ana", "bia")).toBe("left");
  });
  it("página aberta com uma conta que não é mais a do aparelho", () => {
    expect(pageAccountWrong(null, "")).toBe(false);
    expect(pageAccountWrong("ana", "ana")).toBe(false);
    expect(pageAccountWrong("ana", "")).toBe(true);
    expect(pageAccountWrong("ana", "bia")).toBe(true);
    expect(pageAccountWrong(null, "ana")).toBe(true);
  });
});

describe("dados da pessoa x conta", () => {
  it("quem nunca entra fica com tudo, a cada abertura", () => {
    open(null);
    use();
    myOrdersStore.set([order("feito")]);
    open(null);
    open(null);
    expect(bags()).toEqual([bag("lanche"), bag("salao"), "lanche"]);
    expect(customerStore.get()).toMatchObject({ name: "Tia Rosa", payment: "CASH", changeFor: 5000, address: "Rua Secreta, 77 — Vila Nova" });
    expect(readRecent()).toEqual(["remédio para ansiedade"]);
    expect(getQuoteDraft("salao").text).toBe("Casamento em março");
    expect(deviceOrders(myOrdersStore.get(), [], null)).toHaveLength(1);
  });

  it("feito sem login: entrar não perde nada; a partir daí é da conta, e some quando ela sai", () => {
    open(null);
    use();
    open(ana);
    expect(bags()).toEqual([bag("lanche"), bag("salao"), "lanche"]);
    expect(addressStore.get()).toEqual(home);
    expect(customerStore.get()).toMatchObject({ name: "Tia Rosa", payment: "CASH" });
    expect(getQuoteDraft("salao").text).toBe("Casamento em março");
    open(null);
    expectEmpty();
    open(bia);
    expectEmpty(bia.name, bia.phone);
  });

  it("outra conta entra sem a primeira sair (Google, Apple, sessão vencida): vale só o que é dela", () => {
    open(ana);
    use();
    open(bia);
    expectEmpty(bia.name, bia.phone);
    expect(deviceAccount()).toBe("bia");
  });

  it("a mesma conta entra de novo sem ninguém usar no meio: a sacola continua lá", () => {
    open(ana);
    use();
    open(ana);
    expect(bags()).toEqual([bag("lanche"), bag("salao"), "lanche"]);
  });

  it("sacola montada depois que a conta saiu é de quem está sem login", () => {
    open(ana);
    open(null);
    cartStore("lanche").set(bag("lanche"));
    open(null);
    expect(cartStore("lanche").get()).toEqual(bag("lanche"));
  });

  it("aparelho de antes desta versão: o dono do endereço diz qual conta estava nele", () => {
    use();
    addressMetaStore.set((m) => ({ ...m, owner: "ana" }));
    open(null);
    expectEmpty();
  });

  it("outra aba já registrou a saída: o rascunho do orçamento desta aba sai também", () => {
    open(ana);
    setQuoteDraft("salao", { text: "Casamento em março" });
    // a outra aba divide o aparelho, não a sessão da aba
    const mine = globalThis.sessionStorage;
    vi.stubGlobal("sessionStorage", memoryStorage());
    settleAccount(NO_PROFILE);
    vi.stubGlobal("sessionStorage", mine);
    setQuoteDraft("salao", { text: "Casamento em março" });
    settleAccount(NO_PROFILE);
    expect(getQuoteDraft("salao").text).toBe("");
  });

  it("apagar o endereço no X não tira dele o dono do próximo", () => {
    open(ana);
    clearAddress("ana");
    open(ana);
    saveAddress(home);
    open(null);
    expect(addressStore.get().street).toBe("");
  });
});

describe("pedidos e orçamentos feitos sem conta neste aparelho", () => {
  const seen = (viewer: string | null) => [deviceOrders(myOrdersStore.get(), [], viewer).map((o) => o.id), deviceQuotes(myQuotesStore.get(), [], viewer).map((q) => q.id)];

  it("quem entra leva os dela: continua vendo, e quem vem depois não", () => {
    open(null);
    myOrdersStore.set([order("p1"), order("p2", { account: "outra" })]);
    myQuotesStore.set([quote("q1"), quote("q2", { account: "outra" })]);
    expect(seen(null)).toEqual([["p1"], ["q1"]]);
    open(ana);
    expect(seen("ana")).toEqual([["p1"], ["q1"]]);
    open(null);
    expect(seen(null)).toEqual([[], []]);
    expect(recentDeviceOrders(myOrdersStore.get(), 2)).toEqual([]);
    open(bia);
    expect(seen("bia")).toEqual([[], []]);
    // a dona entra de novo neste aparelho: o pedido que ela não guardou na conta volta
    open(ana);
    expect(seen("ana")).toEqual([["p1"], ["q1"]]);
  });

  it("sessão venceu no meio e o pedido saiu sem conta: a próxima conta não fica com ele", () => {
    open(ana);
    myOrdersStore.set([order("p1")]);
    open(bia);
    expect(seen("bia")[0]).toEqual([]);
    expect(seen("ana")[0]).toEqual(["p1"]);
  });

  it("o mesmo, com o aparelho passando pela tela sem login no meio: ninguém mais vê", () => {
    open(ana);
    myOrdersStore.set([order("p1")]);
    myQuotesStore.set([quote("q1")]);
    open(null);
    expect(seen(null)).toEqual([[], []]);
    open(bia);
    expect(seen("bia")).toEqual([[], []]);
    open(ana);
    expect(seen("ana")).toEqual([["p1"], ["q1"]]);
  });
});

describe("telas fora do site: painel da loja, admin e equipe", () => {
  it("também anotam de quem é o aparelho: o lojista entra direto no painel e sai de lá", () => {
    for (const area of ["painel", "admin", "equipe"]) expect(readFileSync(`src/app/${area}/layout.tsx`, "utf8"), area).toMatch(/<DeviceAccount /);
  });
});

describe("ordem das entregas de quem entrega", () => {
  it("sai do aparelho quando a conta sai ou troca", () => {
    for (const next of [null, bia]) {
      open(ana);
      orderStore.set(["pedido-1", "pedido-2"]);
      open(ana);
      expect(orderStore.get()).toHaveLength(2);
      open(next);
      expect(orderStore.get()).toEqual([]);
    }
  });
});
