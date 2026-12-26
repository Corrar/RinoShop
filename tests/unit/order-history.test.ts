import { describe, expect, it } from "vitest";
import { ordersSummary, reviewsToAsk, savingsInsight } from "@/lib/order-history";

const day = (d: number) => new Date(Date.UTC(2026, 11, d, 15));
const order = (id: string, storeId: string, over: Partial<{ channel: string; status: string; total: number; at: Date; store: { status: string } }> = {}) => {
  const { at = day(20), ...rest } = over;
  return { id, storeId, channel: "APP", status: "COMPLETED", total: 1500, createdAt: at, completedAt: at, store: { status: "ACTIVE" }, ...rest };
};
const review = (storeId: string, over: Partial<{ orderId: string | null; visitKey: string | null; createdAt: Date }> = {}) => ({
  storeId,
  orderId: null,
  visitKey: null,
  createdAt: day(1),
  ...over,
});
const nobody = new Set<string>();

describe("resumo dos pedidos", () => {
  it("os três números saem dos mesmos pedidos: a loja do único pedido cancelado não conta", () => {
    expect(ordersSummary([order("1", "a"), order("2", "a", { total: 2000 }), order("3", "b", { status: "CANCELLED", total: 9900 })])).toEqual({
      count: 2,
      spent: 3500,
      shops: 1,
    });
  });
  it("pedido enviado só pelo WhatsApp conta, como já contava", () => {
    expect(ordersSummary([order("1", "a"), order("2", "b", { channel: "WHATSAPP", status: "NEW" })])).toEqual({ count: 2, spent: 3000, shops: 2 });
  });
  it("sem pedidos", () => expect(ordersSummary([])).toEqual({ count: 0, spent: 0, shops: 0 }));
});

describe("pedidos que pedem nota", () => {
  const ask = (...args: Parameters<typeof reviewsToAsk>) => [...reviewsToAsk(...args)];

  it("só o último concluído de cada loja", () => {
    expect(ask([order("3", "a", { at: day(22) }), order("2", "b", { at: day(21) }), order("1", "a", { at: day(20) })], [], nobody)).toEqual(["3", "2"]);
  });
  it("na loja da pessoa, ou em que ela trabalha, não pede: a loja recusaria a nota", () => {
    expect(ask([order("1", "minha"), order("2", "b")], [], new Set(["minha"]))).toEqual(["2"]);
  });
  it("cancelado, em andamento ou só pelo WhatsApp não pede e não tira a vez do concluído", () => {
    const rows = [
      order("4", "a", { at: day(24), status: "CANCELLED" }),
      order("3", "a", { at: day(23), status: "ACCEPTED" }),
      order("2", "a", { at: day(22), channel: "WHATSAPP", status: "NEW" }),
      order("1", "a", { at: day(20) }),
    ];
    expect(ask(rows, [], nobody)).toEqual(["1"]);
  });
  it("já avaliado não pede, nem o mais antigo da mesma loja", () => {
    expect(ask([order("2", "a", { at: day(22) }), order("1", "a", { at: day(20) })], [review("a", { orderId: "2" })], nobody)).toEqual([]);
  });
  it("nota sem pedido cobre o que veio antes dela, só na mesma loja", () => {
    const rows = [order("1", "a", { at: day(20) }), order("2", "b", { at: day(20) })];
    expect(ask(rows, [review("a", { createdAt: day(21) }), review("b", { createdAt: day(19) })], nobody)).toEqual(["2"]);
  });
  it("loja fora do ar não pede", () => expect(ask([order("1", "a", { store: { status: "SUSPENDED" } })], [], nobody)).toEqual([]));
});

describe("quanto a pessoa já economizou (Perfil)", () => {
  // o desconto do pedido soma cupom, entrega grátis e o prêmio do cartão fidelidade
  it("diz desconto, e não cupom: pode ter sido o prêmio do cartão", () => {
    const one = savingsInsight([{ discount: 2000 }, { discount: 0 }]);
    expect(one).toEqual({ tag: "Economia", title: "Você já economizou R$\u00a020,00", caption: "em 1 pedido com desconto" });
    expect(savingsInsight([{ discount: 2000 }, { discount: 550 }])?.caption).toBe("em 2 pedidos com desconto");
    expect(JSON.stringify(one)).not.toMatch(/cupo/i);
  });
  it("sem desconto, não aparece", () => expect(savingsInsight([{ discount: 0 }])).toBeNull());
});
