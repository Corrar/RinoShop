/** Convite para criar conta depois do pedido feito sem conta. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { safeNext } from "@/app/(auth)/safe-next";
import { authQuery, authReason } from "@/app/(auth)/reason";
import { signupPrefill } from "@/app/(auth)/prefill";
import { loginToSaveHref, saveHref, signupToSaveHref } from "@/app/(site)/pedido/[id]/guardar/links";
import { EMPTY_CUSTOMER } from "@/components/site/cart/cart-storage";
import { AccountInvite } from "@/components/site/account-invite";
import { PlacedView } from "@/components/site/cart/placed-view";

vi.mock("@/app/(site)/pedido/[id]/actions", () => ({ amIWatching: null, orderPushKey: null, unwatchMyOrder: null, watchMyOrder: null }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ({ store: { id: "s1", name: "Loja X", kind: "food", source: "DIRECT" }, closeCart: () => undefined }) }));

const ID = "cmb1234567890abcdefghijkl";
const TOKEN = "abc_DEF-123+/=";

describe("endereços", () => {
  it("cadastro volta para a confirmação do pedido", () => {
    const u = new URL(signupToSaveHref(ID, TOKEN), "http://x");
    expect(u.pathname).toBe("/cadastro");
    expect(u.searchParams.get("motivo")).toBe("pedido");
    expect(safeNext(u.searchParams.get("next"))).toBe(saveHref(ID, TOKEN));
    // nada de nome ou telefone na URL
    expect([...u.searchParams.keys()].sort()).toEqual(["motivo", "next"]);
  });
  it("convite do selo passa por entrar com o mesmo motivo: o cadastro também vem preenchido", () => {
    const u = new URL(loginToSaveHref(ID, TOKEN), "http://x");
    expect(u.pathname).toBe("/entrar");
    expect(authReason(u.searchParams.get("motivo"))).toBe("pedido");
    expect(safeNext(u.searchParams.get("next"))).toBe(saveHref(ID, TOKEN));
  });
  it("o motivo e o destino seguem pela escolha, pelo e-mail e pela troca com entrar", () => {
    const next = saveHref(ID, TOKEN);
    for (const reason of ["pedido", "favorito"] as const) {
      const q = new URLSearchParams(authQuery({ next, reason }, { com: "email" }));
      expect([q.get("next"), q.get("motivo"), q.get("com")]).toEqual([next, reason, "email"]);
    }
    expect(authQuery({ next: undefined, reason: null })).toBe("");
    expect([authReason("pedido"), authReason("favorito"), authReason("outro"), authReason(["pedido"])]).toEqual(["pedido", "favorito", null, null]);
  });
});

describe("signupPrefill", () => {
  it("nome e telefone completos da sacola", () => {
    expect(signupPrefill({ ...EMPTY_CUSTOMER, name: " Ana ", phone: "(18) 99876-5432" })).toEqual({ name: "Ana", phone: "(18) 99876-5432" });
  });
  it("telefone pela metade não vai: o campo é opcional e travaria o cadastro", () => {
    expect(signupPrefill({ ...EMPTY_CUSTOMER, name: "Ana", phone: "1899" })).toEqual({ name: "Ana", phone: "" });
    expect(signupPrefill(EMPTY_CUSTOMER)).toEqual({ name: "", phone: "" });
  });
});

describe("onde o convite aparece", () => {
  it("sem conta leva ao cadastro; com conta, direto a guardar", () => {
    const guest = renderToStaticMarkup(createElement(AccountInvite, { orderId: ID, token: TOKEN, loggedIn: false }));
    expect(guest).toContain("/cadastro?motivo=pedido&amp;next=");
    const logged = renderToStaticMarkup(createElement(AccountInvite, { orderId: ID, token: TOKEN, loggedIn: true }));
    expect(logged).toContain(`href="${saveHref(ID, TOKEN)}"`);
    expect(logged).not.toContain("/cadastro");
  });
  it("Pedido enviado: depois dos botões, e só quando a sacola manda", () => {
    const placed = { number: 7, href: `/pedido/${ID}?t=x`, whatsapp: "https://wa.me/5518999990000" };
    const view = (invite: boolean) => renderToStaticMarkup(createElement(PlacedView, { titleId: "t", placed: { ...placed, ...(invite ? { guest: { id: ID, token: TOKEN } } : {}) } }));
    expect(view(false)).not.toContain("/cadastro");
    const h = view(true);
    expect(h.indexOf("/cadastro")).toBeGreaterThan(h.indexOf("Acompanhar pedido"));
    expect(h.indexOf("Acompanhar pedido")).toBeGreaterThan(h.indexOf("Enviar no WhatsApp"));
  });
});
