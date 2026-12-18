import { describe, expect, it } from "vitest";
import { pixBadge } from "@/components/painel/order-format";
import type { OrderPixView } from "@/lib/order-pix";

const v = (state: OrderPixView["state"]): OrderPixView => ({ state, payload: null, amount: 1000, storeName: "" });

describe("pixBadge", () => {
  it("sem Pix pelo app, sem selo", () => expect(pixBadge(null)).toBeNull());
  it("aguardando aceite e a pagar", () => {
    expect(pixBadge(v("WAITING"))).toBe("Pix pelo app");
    expect(pixBadge(v("PAY"))).toBe("Pix pelo app");
  });
  it("cliente avisou", () => expect(pixBadge(v("CLAIMED"))).toBe("Cliente avisou que pagou"));
  it("recebido", () => expect(pixBadge(v("PAID"))).toBe("Pix recebido"));
  it("cancelado depois do Pix: lembra de conferir a devolução", () => expect(pixBadge(v("CANCELLED"))).toBe("Conferir devolução do Pix"));
});
