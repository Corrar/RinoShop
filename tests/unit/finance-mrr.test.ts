import { describe, expect, it } from "vitest";
import { mrr } from "@/lib/finance";

const now = new Date("2026-12-10T12:00:00Z");
const paid = { priceMonthly: 4900 };
const live = { status: "ACTIVE", deletedAt: null };

describe("MRR", () => {
  it("conta só assinatura paga em dia de loja no ar", () => {
    const subs = [
      { status: "ACTIVE", plan: paid, currentPeriodEnd: new Date("2026-12-30T00:00:00Z"), store: live },
      // pagou outubro e não renovou
      { status: "ACTIVE", plan: paid, currentPeriodEnd: new Date("2026-11-01T00:00:00Z"), store: live },
      // loja suspensa ou excluída
      { status: "ACTIVE", plan: paid, currentPeriodEnd: new Date("2026-12-30T00:00:00Z"), store: { status: "SUSPENDED", deletedAt: null } },
      { status: "ACTIVE", plan: paid, currentPeriodEnd: new Date("2026-12-30T00:00:00Z"), store: { status: "DELETED", deletedAt: now } },
      // plano grátis e assinatura atrasada
      { status: "ACTIVE", plan: { priceMonthly: 0 }, currentPeriodEnd: null, store: live },
      { status: "PAST_DUE", plan: paid, currentPeriodEnd: null, store: live },
      // ajuste manual do admin sem data de fim: conta
      { status: "ACTIVE", plan: paid, currentPeriodEnd: null, store: live },
    ];
    expect(mrr(subs, now)).toBe(2 * 4900);
  });
});
