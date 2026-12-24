import { describe, expect, it } from "vitest";
import { attentionItems, type AttentionInput } from "@/lib/painel-attention";

const calm: AttentionInput = {
  newOrders: 0, pixToCheck: 0, unanswered: 0, soldOut: 0, noPhoto: 0, pendingPayments: 0, alertsOff: false, inApp: false, live: true,
};
const keys = (over: Partial<AttentionInput>) => attentionItems({ ...calm, ...over }).map((i) => i.key);

describe("Para resolver (início do painel)", () => {
  it("nada pendente: lista vazia", () => expect(keys({})).toEqual([]));

  it("o que faz perder venda vem primeiro", () => {
    expect(keys({ noPhoto: 3, unanswered: 1, newOrders: 2, pixToCheck: 1, soldOut: 1, pendingPayments: 1, alertsOff: true})).toEqual([
      "pedidos", "pix", "avisos", "avaliacoes", "esgotados", "pagamento", "fotos",
    ]);
  });

  it("textos no singular e no plural, com destino certo", () => {
    expect(attentionItems({ ...calm, newOrders: 1 })[0]).toMatchObject({ label: "1 pedido novo esperando", href: "/painel/pedidos", urgent: true });
    expect(attentionItems({ ...calm, newOrders: 3 })[0].label).toBe("3 pedidos novos esperando");
    expect(attentionItems({ ...calm, soldOut: 2 })[0]).toMatchObject({ label: "2 itens esgotados", href: "/painel/produtos?filtro=esgotados" });
  });

  it("app da Play Store: nada de pagamento pendente", () => expect(keys({ inApp: true, pendingPayments: 2 })).toEqual([]));

  it("loja que ainda não está no ar: não cobra avisos de pedido", () => expect(keys({ live: false, alertsOff: true })).toEqual([]));
});
