import { describe, expect, it } from "vitest";
import { checkoutSchema } from "@/lib/orders";

const order = {
  storeId: "store_12345678",
  lines: [{ productId: "prod_12345678", qty: 1 }],
  mode: "DELIVERY",
  coupon: null,
  idemKey: "idem-key-1234567890",
  customer: { name: "Maria", phone: "(18) 99876-5432", address: "Rua das Flores, 123 — Centro", reference: "" },
  payment: "PIX",
};
const parts = { street: "Rua das Flores", number: "123", neighborhood: "Centro", reference: "" };

describe("checkoutSchema.addressParts", () => {
  it("pedido sem as partes continua valendo", () => expect(checkoutSchema.safeParse(order).success).toBe(true));
  it("aceita as partes do endereço", () => {
    const r = checkoutSchema.safeParse({ ...order, addressParts: parts });
    expect(r.success).toBe(true);
    expect(r.success && r.data.addressParts).toEqual(parts);
  });
  it("partes fora do formato não derrubam o pedido: só não são guardadas", () => {
    // endereço antigo (só texto, até 200) vira a rua inteira na sacola
    const r = checkoutSchema.safeParse({ ...order, addressParts: { ...parts, street: "R".repeat(121) } });
    expect(r.success).toBe(true);
    expect(r.success && r.data.addressParts).toBeUndefined();
  });
});
