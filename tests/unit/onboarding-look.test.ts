/** O cadastro na tela: palavras que servem a quem atende e exemplo de frase do ramo de cada loja. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OnboardingWizard } from "@/components/painel/onboarding-wizard";
import { taglineExample } from "@/lib/trade-fill";
import { PACKS } from "@/lib/trade-packs";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => "/cadastro/empresa" }));

describe("exemplo da frase de destaque", () => {
  it("cada profissão vê o que ela faz, curto e sem promessa", () => {
    expect(taglineExample({ trade: "barbeiro", categorySlug: "beleza" })).toMatch(/corte/i);
    for (const id of Object.keys(PACKS)) {
      const t = taglineExample({ trade: id, categorySlug: "servicos" });
      expect(t.length, id).toBeLessThanOrEqual(34);
      expect(t, id).not.toMatch(/[—–]|pão|promo|gr[aá]tis|garant|melhor/i);
    }
  });
  it("comida, roupa, confeitaria e o resto têm o seu", () => {
    const all = [{ categorySlug: "pizzarias" }, { categorySlug: "moda" }, { categorySlug: "acai-e-doces", trade: "confeitaria" }, { categorySlug: "mercados" }, { categorySlug: "servicos" }].map(taglineExample);
    expect(new Set(all).size).toBe(5);
    expect(all[2]).toMatch(/encomenda/);
  });
});

describe("textos do cadastro", () => {
  const html = renderToStaticMarkup(createElement(OnboardingWizard, { loggedUser: { name: "Ana Prado", email: "ana@teste.local" }, categories: [], neighborhoods: [], plan: { headline: "", detail: "" }, action: async () => null, support: { phone: "", email: "" } }));
  it("não fala de venda nem de padaria para quem atende", () => {
    expect(html).toContain("O que sua loja faz?");
    expect(html).toContain("Em qual WhatsApp os clientes chamam?");
    expect(html).not.toMatch(/vende\?|chegam os pedidos|Pão/);
    expect(html.replace(/<[^>]*>/g, " ")).not.toMatch(/[—–]/);
    expect(html).toContain("Falta preencher");
  });
  it("a profissão vai sempre no envio, com ou sem a pergunta à vista", () => {
    expect(html.match(/name="trade"/g)).toHaveLength(1);
  });
});
