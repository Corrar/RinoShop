import { describe, expect, it } from "vitest";
import { buildPixPayload } from "@/lib/pix-code";
import { orderPixAmount, orderPixView, storePixKeyInput } from "@/lib/order-pix";

const base = {
  pixKey: "loja@ex.com",
  status: "ACCEPTED" as const,
  number: 12,
  total: 2550,
  mode: "PICKUP",
  deliveryCharged: null,
  items: [{ priceType: null }],
  pixClaimedAt: null,
  paidAt: null,
  store: { name: "Doceria da Ana", city: "Rinópolis" },
};

describe("buildPixPayload", () => {
  it("continua gerando o mesmo código de antes", () =>
    expect(buildPixPayload({ key: "loja@ex.com", amount: 1000, txid: "PED12", merchantName: "Doceria da Ana", city: "Rinópolis", info: "Pedido 12" })).toBe(
      "00020126460014br.gov.bcb.pix0111loja@ex.com0209Pedido 12520400005303986540510.005802BR5914Doceria da Ana6009Rinopolis62090505PED12630469D7",
    ));
  it("sem valor omite o campo 54", () => {
    const p = buildPixPayload({ key: "loja@ex.com", amount: null, txid: "PED12" });
    expect(p).toContain("53039865802BR");
    expect(p).toMatch(/6304[0-9A-F]{4}$/);
  });
});

/** lê o BR Code campo a campo (id de 2 dígitos + tamanho de 2 dígitos + valor) */
function tlv(payload: string) {
  const fields: Record<string, string> = {};
  for (let i = 0; i < payload.length; ) {
    const id = payload.slice(i, i + 2);
    const len = Number(payload.slice(i + 2, i + 4));
    expect(Number.isInteger(len)).toBe(true);
    fields[id] = payload.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  return fields;
}

describe("buildPixPayload com chave longa", () => {
  it("e-mail de 77 caracteres continua um código legível, com a chave inteira", () => {
    const key = `${"a".repeat(64)}@exemplo.com.b`.slice(0, 77);
    expect(key.length).toBe(77);
    const p = buildPixPayload({ key, amount: 1000, txid: "PED12", info: "Pedido 12" });
    const f = tlv(p);
    expect(f["26"].length).toBeLessThanOrEqual(99);
    expect(tlv(f["26"])["01"]).toBe(key);
    expect(f["54"]).toBe("10.00");
    expect(p).toMatch(/6304[0-9A-F]{4}$/);
  });
});

describe("orderPixView", () => {
  it("pedido sem chave Pix não tem Pix", () => expect(orderPixView({ ...base, pixKey: null })).toBeNull());
  it("total zero não tem o que pagar", () => expect(orderPixView({ ...base, total: 0 })).toBeNull());
  it("antes do aceite só avisa", () => expect(orderPixView({ ...base, status: "NEW" })).toEqual({ state: "WAITING", payload: null, amount: 2550, storeName: "Doceria da Ana" }));
  it("aceito: QR com o valor exato", () => {
    const v = orderPixView(base)!;
    expect(v.state).toBe("PAY");
    expect(v.amount).toBe(2550);
    expect(v.payload).toMatch(/^000201/);
    expect(v.payload).toContain("br.gov.bcb.pix");
    expect(v.payload).toContain("540525.50");
    expect(v.payload).toContain("PED12");
    expect(v.payload).toMatch(/6304[0-9A-F]{4}$/);
  });
  it("pronto e entregue continuam mostrando o QR", () => {
    expect(orderPixView({ ...base, status: "READY" })!.state).toBe("PAY");
    expect(orderPixView({ ...base, status: "COMPLETED" })!.state).toBe("PAY");
  });
  it("entrega com taxa a combinar: código sem valor", () => {
    const v = orderPixView({ ...base, mode: "DELIVERY", deliveryCharged: null })!;
    expect(v.amount).toBeNull();
    expect(v.payload).toContain("53039865802BR");
  });
  it("entrega com taxa conhecida: com valor", () => expect(orderPixView({ ...base, mode: "DELIVERY", deliveryCharged: 500 })!.amount).toBe(2550));
  it("item 'a partir de': código sem valor", () => expect(orderPixView({ ...base, items: [{ priceType: "FROM" }] })!.amount).toBeNull());
  it("item sob orçamento: código sem valor, mesmo com total zero", () => {
    const v = orderPixView({ ...base, total: 0, items: [{ priceType: "QUOTE" }] })!;
    expect(v.state).toBe("PAY");
    expect(v.amount).toBeNull();
  });
  it("cliente avisou: continua com o código", () => {
    const v = orderPixView({ ...base, pixClaimedAt: new Date() })!;
    expect(v.state).toBe("CLAIMED");
    expect(v.payload).toBeTruthy();
  });
  it("loja confirmou: sem código", () => expect(orderPixView({ ...base, pixClaimedAt: new Date(), paidAt: "2026-12-18T10:00:00.000Z" })).toMatchObject({ state: "PAID", payload: null }));
  it("cancelado depois do aviso: lembra a devolução, sem código", () =>
    expect(orderPixView({ ...base, status: "CANCELLED", pixClaimedAt: new Date() })).toMatchObject({ state: "CANCELLED", payload: null }));
  it("cancelado: diz se houve pagamento avisado ou confirmado", () => {
    expect(orderPixView({ ...base, status: "CANCELLED", pixClaimedAt: new Date() })?.paid).toBe(true);
    expect(orderPixView({ ...base, status: "CANCELLED", paidAt: new Date() })?.paid).toBe(true);
    expect(orderPixView({ ...base, status: "CANCELLED", acceptedAt: new Date() })?.paid).toBeUndefined();
  });
  it("cancelado sem Pix: nada a dizer", () => expect(orderPixView({ ...base, status: "CANCELLED" })).toBeNull());
  it("cancelado depois do aceite, sem 'Já paguei': o cliente pode ter pago, lembra a devolução", () =>
    expect(orderPixView({ ...base, status: "CANCELLED", acceptedAt: new Date() })).toMatchObject({ state: "CANCELLED", payload: null }));
  it("horário trocado volta a esperar o aceite: quem já viu o código e cancelou também é lembrado; sem pesar, nunca viu", () => {
    const moved = { ...base, acceptedAt: null, slotMoves: 1 };
    expect(orderPixView({ ...moved, status: "NEW" })).toMatchObject({ state: "WAITING", payload: null });
    expect(orderPixView({ ...moved, status: "CANCELLED" })).toMatchObject({ state: "CANCELLED", payload: null });
    expect(orderPixView({ ...moved, status: "CANCELLED", slotMoves: 0 })).toBeNull();
    expect(orderPixView({ ...moved, status: "CANCELLED", items: [{ priceType: "ABOUT" }] })).toBeNull();
  });
});

describe("orderPixAmount", () => {
  it("retirada com preço fechado = total", () => expect(orderPixAmount(base)).toBe(2550));
});

describe("storePixKeyInput", () => {
  it("vazio desliga", () => expect(storePixKeyInput("  ")).toEqual({ ok: true, key: null }));
  it("normaliza", () => expect(storePixKeyInput("Loja@Ex.com")).toEqual({ ok: true, key: "loja@ex.com" }));
  it("recusa chave inválida", () => expect(storePixKeyInput("abc").ok).toBe(false));
});
