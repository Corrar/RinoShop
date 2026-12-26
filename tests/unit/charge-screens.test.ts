/** Telas do cadastro: a pergunta para todo tipo de loja e o formulário só do jeito do item. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { chargeTrade } from "@/lib/charge-mode";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/painel/produtos/novo", useSearchParams: () => new URLSearchParams() }));

import { ProductForm, type ProductFormData } from "@/components/painel/product-form";

const NEW: ProductFormData = { name: "", description: "", price: null, promoPrice: null, imageUrl: null, section: "Doces", tags: "", available: true, stock: null, leadTimeDays: null, featured: false, requiresPrescription: false, sortOrder: 0, options: [] };
const render = (product: Partial<ProductFormData>, kind: "food" | "retail" | "fashion" | "service" = "food", slug = "acai-e-doces") =>
  renderToStaticMarkup(
    createElement(ProductForm, {
      product: { ...NEW, ...product },
      sections: ["Doces"],
      category: { slug, icon: "" },
      kind,
      trade: chargeTrade({ categorySlug: slug, offersServices: kind === "service" }),
      live: true,
      action: async () => null,
    }),
  );
const SHOPS = [["food", "acai-e-doces"], ["food", "lanches"], ["fashion", "moda"], ["retail", "presentes"], ["service", "beleza"], ["service", "pet"], ["service", "automotivo"], ["service", "servicos"]] as const;
const kg = { unit: "kg", min: 1000, step: 500, weigh: true, serves: 10 };

describe("item novo", () => {
  it("começa em Como você cobra?, em toda loja, com os cinco jeitos", () => {
    for (const [kind, slug] of SHOPS) {
      const html = render({}, kind, slug);
      expect(html, slug).toContain("Como você cobra?");
      expect(html.match(/role="radio" aria-checked="false"/g)!.length, slug).toBeGreaterThanOrEqual(5);
      expect(html).toContain("Não sei, me ajude a escolher");
      // o formulário fica montado, mas escondido
      expect(html).toMatch(/<form[^>]*hidden=""/);
    }
  });
});

describe("item salvo abre direto no jeito dele", () => {
  it("por kg", () => {
    const html = render({ id: "p1", name: "Bolo", price: 6000, measure: kg });
    expect(html).not.toContain("me ajude a escolher");
    for (const t of ["Por kg ou medida", "Trocar", "Qual medida?", "Preço de 1 kg", "Aumenta de meio em meio kg", "1 kg serve quantas pessoas?", "O preço muda pelo sabor?", "Algum material ou acabamento muda o preço?", "Já tem pronto ou faz por encomenda?", "Assim o cliente vê", "Mais opções", "Salvar e ver na loja"]) expect(html, t).toContain(t);
    expect(html).not.toContain('name="stock"');
  });

  it("por quantidade: sem promoção e sem estoque", () => {
    const html = render({ id: "p1", name: "Docinho", price: 7500, options: [{ id: "q", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "a", name: "Meio cento", price: 0 }, { id: "b", name: "Cento", price: 5500 }] }] });
    for (const t of ["Quais quantidades você vende?", "50 unidades", "cada", "Outra", "Unidade"]) expect(html, t).toContain(t);
    expect(html).not.toContain('name="promoPrice"');
    expect(html).not.toContain('name="stock"');
  });

  it("fixo: preço, promoção e estoque; os outros grupos ficam no editor", () => {
    const html = render({ id: "p1", name: "Fatia", price: 1200, stock: 4, options: [{ id: "g", name: "Embalagem", min: 0, max: 1, choices: [{ id: "c", name: "Caixa", price: 100 }] }] });
    for (const t of ['name="promoPrice"', 'name="stock"', 'value="Embalagem"', 'name="stockBefore"']) expect(html, t).toContain(t);
  });

  it("orçamento: perguntas e valor de referência", () => {
    const html = render({ id: "p1", name: "Lembrancinha", price: 400, priceType: "QUOTE", questions: [{ id: "x", label: "Qual é o tema?", kind: "text", required: false }] });
    for (const t of ["O que você precisa saber do cliente?", "Qual é o tema?", "Outra pergunta", "Mostrar um valor de referência?", "Pedir orçamento"]) expect(html, t).toContain(t);
    expect(html).not.toContain("O preço muda pelo");
  });

  it("serviço: duração no lugar de estoque e encomenda", () => {
    const html = render({ id: "p1", name: "Corte", price: 3500, durationMin: 30 }, "service", "beleza");
    expect(html).toContain("Quanto tempo leva?");
    expect(html).not.toContain("Já tem pronto");
    expect(html).not.toContain('name="stock"');
  });

  it("prazo gravado fora dos botões continua escolhido", () => {
    expect(render({ id: "p1", name: "Bolo", price: 6000, leadTimeDays: 45 })).toMatch(/aria-checked="true"[^>]*>45 dias/);
  });
});
