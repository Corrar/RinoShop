/** Portas de entrada do Assistente: menu, "Como você cobra?" e ajuda. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/painel/produtos/novo", useSearchParams: () => new URLSearchParams() }));
import { AppShell } from "@/components/shell/app-shell";
import { ChargeQuestion } from "@/components/painel/charge/question";
import { GuideInvite, GuideLink } from "@/components/painel/guide-invite";
import { ProductForm, type ProductFormData } from "@/components/painel/product-form";
import { helpFaq } from "@/lib/help";

const HREF = 'href="/painel/assistente"';
const none = () => {};
const ask = (over: object = {}) => renderToStaticMarkup(createElement(ChargeQuestion, { trade: "sweets", value: null, suggested: null, help: null, onPick: none, onHelp: none, onAnswer: none, onContinue: none, ...over }));

describe("convite do Assistente", () => {
  it("o cartão e a linha abrem a página, com o que dá para fazer lá", () => {
    const card = renderToStaticMarkup(createElement(GuideInvite));
    for (const t of [HREF, "Não sabe como cadastrar?", "Conte o que você faz ou tire uma dúvida."]) expect(card).toContain(t);
    const line = renderToStaticMarkup(createElement(GuideLink, null, "Pedir ideias ao Assistente"));
    expect(line).toContain(HREF);
    // alvo de toque de 44 px
    expect(line).toContain("min-h-11");
    expect(card + line).not.toMatch(/[—–]/);
  });
  it("na folha Criar é a linha discreta do fim, e não mais uma ação", () => {
    const html = renderToStaticMarkup(createElement(AppShell, { groups: [], tabs: [{ href: "/painel", label: "Início", icon: null }], create: { label: "Criar", title: "O que você quer fazer?", items: [{ href: "/painel/produtos/novo", label: "Novo produto", icon: null }], help: { href: "/painel/assistente", label: "Não sabe como? Conte ao Assistente", icon: null } } } as never));
    expect(html.indexOf(HREF)).toBeGreaterThan(html.indexOf('href="/painel/produtos/novo"'));
    expect(html).toContain("Não sabe como? Conte ao Assistente");
  });
});

describe("Como você cobra?", () => {
  it("Explicar o meu caso aparece na escolha e em cada pergunta da ajuda", () => {
    for (const help of [null, 0, 1, 2]) {
      const html = ask({ help, onGuide: none });
      expect(html, String(help)).toContain("Explicar o meu caso");
      expect(html).toContain(HREF);
    }
    // trocar o jeito de um item salvo não é caso do Assistente: ele só monta itens novos
    expect(ask()).not.toContain(HREF);
  });
  it("no cadastro, só o item novo tem a porta", () => {
    const NEW: ProductFormData = { name: "", description: "", price: null, promoPrice: null, imageUrl: null, section: "Doces", tags: "", available: true, stock: null, leadTimeDays: null, featured: false, requiresPrescription: false, sortOrder: 0, options: [] };
    const form = (over: Partial<ProductFormData>) =>
      renderToStaticMarkup(createElement(ProductForm, { product: { ...NEW, ...over }, sections: ["Doces"], category: { slug: "acai-e-doces", icon: "" }, kind: "food", trade: "sweets", live: true, action: async () => null }));
    expect(form({})).toContain(HREF);
    expect(form({ id: "p1", name: "Bolo", price: 6000 })).not.toContain(HREF);
  });
});

describe("ajuda", () => {
  const item = helpFaq({ platformName: "Vitraa", billingEnabled: false, walletEnabled: false, emailEnabled: true })
    .find((s) => s.id === "lojistas")!
    .items.find((i) => i.link?.href === "/painel/assistente");
  it("explica em passos, e diz que nada entra sozinho nem com preço inventado", () => {
    expect(item?.q).toMatch(/Não sei como cadastrar/);
    for (const t of [/1\./, /2\./, /3\./, /Assistente/, /Colocar na loja/, /não inventa preço/, /nada entra na loja sem você tocar/i]) expect(item?.a).toMatch(t);
    expect(item?.a).not.toMatch(/[—–]/);
  });
});
