/** Ficha do produto com a loja pausada ou fechada: o botão e o aviso não prometem que dá para enviar agora. */
import { describe, expect, it } from "vitest";
import { pausedNotice, savesForLater } from "@/components/site/store/save-for-later";

describe("savesForLater: o item vai para a sacola só para enviar depois", () => {
  const open = { acceptingOrders: true, closed: false };
  it("loja aberta e recebendo: adiciona", () => expect(savesForLater(open, { goesClosed: false })).toBe(false));
  it("pausada: guarda, aberta ou fechada, e também orçamento, encomenda e hora marcada", () => {
    for (const closed of [false, true])
      for (const goesClosed of [false, true]) expect(savesForLater({ acceptingOrders: false, closed }, { goesClosed })).toBe(true);
  });
  it("só fechada: guarda, a não ser o que a loja recebe fechada", () => {
    expect(savesForLater({ ...open, closed: true }, { goesClosed: false })).toBe(true);
    expect(savesForLater({ ...open, closed: true }, { goesClosed: true })).toBe(false);
  });
});

describe("pausedNotice", () => {
  it("diz a hora em que a loja volta, quando há uma", () => {
    expect(pausedNotice({ acceptingOrders: false, pausedLabel: "volta às 14:40" })).toBe("A loja volta às 14:40. Guarde na sacola e envie depois.");
    expect(pausedNotice({ acceptingOrders: false, pausedLabel: null })).toBe("Guarde na sacola e envie quando a loja voltar.");
  });
  it("recebendo pedidos: nenhum aviso", () => expect(pausedNotice({ acceptingOrders: true, pausedLabel: null })).toBeNull());
});
