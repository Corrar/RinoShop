/** Loja recusada ou suspensa: o aviso leva ao WhatsApp do suporte. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoreStatusBanner } from "@/components/painel/status-banner";

const WA = "https://wa.me/5518999990000?text=Oi";
const html = (status: string, supportHref: string | null) =>
  renderToStaticMarkup(createElement(StoreStatusBanner, { status, supportHref, billingEnabled: false, subscription: null }));
const text = (h: string) => h.replace(/<[^>]+>/g, "");

describe("StoreStatusBanner", () => {
  it("suspensa: com o WhatsApp do suporte, o link vai no texto", () => {
    const h = html("SUSPENDED", WA);
    expect(h).toContain(`href="${WA}"`);
    expect(text(h)).toContain("Fale com o suporte do Vitraa pelo WhatsApp para entender o motivo e reativar a sua página.");
  });
  it("suspensa sem WhatsApp cadastrado: só o texto", () => {
    const h = html("SUSPENDED", null);
    expect(h).not.toContain("<a ");
    expect(text(h)).toContain("Fale com o suporte do Vitraa para entender o motivo e reativar a sua página.");
  });
  it("recusada continua igual", () => {
    expect(html("REJECTED", WA)).toContain(`href="${WA}"`);
    expect(text(html("REJECTED", WA))).toContain("fale com o suporte do Vitraa pelo WhatsApp: a gente revê com uma pessoa.");
    expect(text(html("REJECTED", null))).toContain("fale com o suporte do Vitraa: a gente revê com uma pessoa.");
  });
  it("em análise: frases curtas, sem travessão", () => {
    const t = text(html("PENDING", null));
    expect(t).toContain("Enquanto isso, deixe a página pronta. Assim que for aprovada, ela aparece para toda a Região.");
    expect(t).not.toContain("\u2014");
  });
});
