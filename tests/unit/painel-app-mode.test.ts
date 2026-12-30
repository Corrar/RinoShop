import { describe, expect, it } from "vitest";
import { KITS } from "@/lib/trade-kits";
import { growthLinks, painelCreateActions, painelTabExtra, planNoteFor, planPageView, promoShortcut } from "@/lib/painel-app-mode";

// Regra da Play (ver lib/app-mode.ts): no app Android nada de preço, "a pagar", contador
// de pagamento pendente ou convite de compra de plano/destaque.
const hasPrice = (s: string) => /R\$|\/mês|pagar|cobran|assin/i.test(s);

describe("menu e abas do painel", () => {
  it("no site: Destaques com o selo de pagamentos pendentes e Plano", () => {
    const links = growthLinks(false, 2);
    expect(links.map((l) => l.href)).toEqual(["/painel/divulgar", "/painel/destaques", "/painel/plano"]);
    expect(links.find((l) => l.href === "/painel/destaques")?.badge).toBe(2);
    expect(painelTabExtra(false, 2)).toMatchObject({ href: "/painel/destaques", badge: 2 });
  });

  it("no app: sem Destaques e sem selo de pagamento", () => {
    const links = growthLinks(true, 3);
    expect(links.map((l) => l.href)).not.toContain("/painel/destaques");
    expect(links.every((l) => !l.badge)).toBe(true);
    const tab = painelTabExtra(true, 3);
    expect(tab.href).not.toBe("/painel/destaques");
    expect(tab.badge).toBeUndefined();
  });
});

describe("atalho de destaques na visão geral", () => {
  it("no site avisa o que falta pagar", () => {
    expect(promoShortcut(false, 1, 0)).toEqual({ caption: "1 a pagar", alert: true });
    expect(promoShortcut(false, 0, 2)).toEqual({ caption: "2 no ar", alert: false });
    expect(promoShortcut(false, 0, 0)).toEqual({ caption: "Anunciar", alert: false });
  });

  it("no app o atalho não aparece", () => {
    expect(promoShortcut(true, 1, 0)).toBeNull();
    expect(promoShortcut(true, 0, 3)).toBeNull();
  });
});

describe("página Plano", () => {
  it("no app mostra só o plano atual e o uso, com ou sem cobrança ligada", () => {
    for (const billing of [true, false]) {
      const v = planPageView(true, billing);
      expect(v).toMatchObject({ plans: false, launchCard: false, payments: false });
      expect(hasPrice(v.description)).toBe(false);
    }
  });

  it("no site continua com planos, preços e pagamentos", () => {
    expect(planPageView(false, true)).toMatchObject({ plans: true, payments: true, launchCard: false });
    expect(planPageView(false, false)).toMatchObject({ plans: true, launchCard: true });
  });
});

describe("aviso do plano no cadastro de empresa", () => {
  const plan = { name: "Essencial", priceMonthly: 49.9 };

  it("no site mostra o preço depois do teste", () => {
    const n = planNoteFor({ billingEnabled: true, trialDays: 30, plan, inApp: false });
    expect(n.detail).toContain("/mês depois do teste");
  });

  it("no app não fala de preço nem de cobrança futura", () => {
    for (const billingEnabled of [true, false]) {
      const n = planNoteFor({ billingEnabled, trialDays: 30, plan, inApp: true });
      for (const text of [n.headline, n.pill, n.detail]) expect(hasPrice(text)).toBe(false);
    }
  });
});

describe("painelCreateActions: botão central Criar da barra do celular", () => {
  it("no site: produto, assistente, promoção do dia, cupom, destaque e divulgar", () =>
    expect(painelCreateActions(false).map((a) => a.href)).toEqual([
      "/painel/produtos/novo",
      "/painel/assistente",
      "/painel/promocoes/novo",
      "/painel/cupons/novo",
      "/painel/destaques/novo",
      "/painel/divulgar",
    ]));
  it("loja de roupa: Novas peças no lugar de Novo produto", () => {
    expect(painelCreateActions(false, KITS.fashion)[0]).toMatchObject({ href: "/painel/produtos/pecas", label: "Novas peças" });
    expect(painelCreateActions(false, KITS.fashion).map((a) => a.label)).not.toContain("Novo produto");
  });
  it("no app Android: sem destaque (nada de compra dentro do app)", () => {
    const hrefs = painelCreateActions(true).map((a) => a.href);
    expect(hrefs).not.toContain("/painel/destaques/novo");
    expect(hrefs).toContain("/painel/produtos/novo");
    expect(hrefs).toContain("/painel/promocoes/novo");
  });
  it("todo atalho tem nome e explicação curta", () => {
    for (const a of painelCreateActions(false)) {
      expect(a.label.length).toBeGreaterThan(2);
      expect(a.description.length).toBeLessThanOrEqual(40);
    }
  });
});
