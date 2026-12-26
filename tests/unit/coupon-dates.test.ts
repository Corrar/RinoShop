import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CouponForm, type CouponFormData } from "@/components/painel/coupon-form";
import { addDays, isDay } from "@/components/painel/coupon-utils";

/* Digitar a data no computador passa por valores vazios e por ano de cinco dígitos: nada disso pode derrubar a tela */

describe("dia digitado pela metade", () => {
  it("só aaaa-mm-dd é dia", () => {
    expect(isDay("2026-12-26")).toBe(true);
    for (const v of ["", "22026-03-11", "2026-3-1", "2026-12", "hoje"]) expect(isDay(v)).toBe(false);
  });

  it("soma os dias da validade, ou devolve vazio", () => {
    expect(addDays("2026-12-26", 6)).toBe("2027-01-01");
    expect(addDays("", 6)).toBe("");
    expect(addDays("22026-03-11", 6)).toBe("");
  });
});

const coupon: CouponFormData = {
  id: "c1",
  code: "BEMVINDO10",
  title: "10% OFF na primeira compra",
  description: "",
  discountType: "PERCENT",
  discountValue: 10,
  minOrder: null,
  startsAt: "2026-12-26",
  endsAt: "",
  maxUses: null,
  oncePerCustomer: true,
  firstOrderOnly: true,
  active: true,
};
const html = (over: Partial<CouponFormData> = {}) =>
  renderToStaticMarkup(
    createElement(CouponForm, {
      coupon: { ...coupon, ...over },
      store: { name: "Loja", brandColor: "#FF5A1F", logoUrl: null, tz: "America/Sao_Paulo", idle: null, noBag: false },
      copies: 3,
      action: async () => null,
    }),
  );
/** os atalhos marcados ("1 semana", "Sem fim"…) */
const pressed = (page: string) => [...page.matchAll(/aria-pressed="true"[^>]*>([^<]+)</g)].map((m) => m[1]);
const disabled = (page: string) => [...page.matchAll(/<button[^>]*\sdisabled=""[^>]*>([^<]+)</g)].map((m) => m[1]);

describe("formulário do cupom", () => {
  it("abre com a data apagada, ou com cinco dígitos no ano", () => {
    for (const over of [{ startsAt: "" }, { startsAt: "20266-12-26" }, { endsAt: "20266-12-26" }]) expect(html(over)).toContain("Começa em");
  });

  it("sem a data de início, os atalhos de duração esperam e só “Sem fim” fica marcado", () => {
    const page = html({ startsAt: "" });
    expect(pressed(page)).toEqual(["Sem fim"]);
    expect(disabled(page)).toEqual(["1 semana", "15 dias", "1 mês"]);
  });

  it("com a data, o atalho certo fica marcado", () => {
    expect(pressed(html({ endsAt: "2027-01-01" }))).toEqual(["1 semana"]);
    expect(disabled(html())).toEqual([]);
  });
});
