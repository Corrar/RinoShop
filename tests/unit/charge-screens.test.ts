/** Telas do cadastro: a pergunta para todo tipo de loja e o formulário só do jeito do item. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { chargeTrade } from "@/lib/charge-mode";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/painel/produtos/novo", useSearchParams: () => new URLSearchParams() }));

import { FlavorPrices } from "@/components/painel/charge/flavors";
import { emptyCharge, turnFlavors, type ChargeForm } from "@/components/painel/charge/form";
import { Finishes, MeasureFields, type PartProps } from "@/components/painel/charge/price-fields";
import { ChargeQuestion } from "@/components/painel/charge/question";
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
  it("começa em Como você cobra?, com os cinco jeitos; roupa abre direto no preço fixo", () => {
    for (const [kind, slug] of SHOPS) {
      if (kind === "fashion") {
        expect(render({}, kind, slug)).not.toMatch(/<form[^>]*hidden=""/);
        continue;
      }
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

  it("serviço: quando o cliente costuma voltar fica junto da duração e some com ela", () => {
    const html = render({ id: "p1", name: "Manicure", price: 5000, durationMin: 60, returnDays: 20 }, "service", "beleza");
    expect(html).toContain("Quando o cliente costuma voltar?");
    expect(html).toContain('name="returnDays" value="20"');
    expect(html).toMatch(/aria-checked="true"[^>]*>20 dias/);
    expect(render({ id: "p1", name: "Corte", price: 3500 }, "service", "beleza")).toMatch(/aria-checked="true"[^>]*>Sem aviso/);
    // por hora não tem duração: o lembrete antigo sai ao salvar, em vez de continuar escondido
    const hour = { unit: "hora", min: 1000, step: 500, weigh: false, serves: null };
    const byHour = render({ id: "p1", name: "Aula", price: 5000, measure: hour, returnDays: 20 }, "service", "beleza");
    expect(byHour).not.toContain("Quando o cliente costuma voltar?");
    expect(byHour).toContain('name="returnDays" value=""');
    expect(render({ id: "p1", name: "Bolo", price: 5000 })).not.toContain('name="returnDays"');
  });

  it("serve quantas pessoas: só em comida e mercado, com preço do item inteiro", () => {
    const field = (p: Partial<ProductFormData>, kind: "food" | "retail" | "fashion" | "service", slug: string) => /name="serves"/.test(render({ id: "p1", name: "Item", price: 4000, ...p }, kind, slug));
    for (const [kind, slug] of [["food", "acai-e-doces"], ["food", "pizzarias"], ["retail", "mercados"]] as const) expect(field({}, kind, slug), slug).toBe(true);
    for (const [kind, slug] of [["fashion", "moda"], ["retail", "presentes"], ["service", "beleza"]] as const) expect(field({}, kind, slug), slug).toBe(false);
    // já gravado: continua aparecendo para a loja poder tirar
    expect(render({ id: "p1", name: "Cesta", price: 4000, serves: 6 }, "retail", "presentes")).toMatch(/name="serves"[^>]*value="6"/);
    // por kg a pergunta é a da medida
    expect(field({ measure: kg, serves: 6 }, "food", "acai-e-doces")).toBe(false);
    expect(field({ priceType: "QUOTE" }, "food", "acai-e-doces")).toBe(false);
  });

  it("prazo gravado fora dos botões continua escolhido", () => {
    expect(render({ id: "p1", name: "Bolo", price: 6000, leadTimeDays: 45 })).toMatch(/aria-checked="true"[^>]*>45 dias/);
  });
});

/** uma parte do formulário sozinha, com os erros que a tela receberia */
const part = (C: (p: PartProps) => React.ReactNode, form: ChargeForm, errors: Record<string, string> = {}, trade: PartProps["trade"] = "sweets") =>
  renderToStaticMarkup(createElement(C, { form, change: () => {}, trade, err: (k) => errors[k], wire: "{}" }));

describe("erro geral do jeito de cobrar", () => {
  const f = turnFlavors(emptyCharge("sweets", "qty"), true);
  it("fica na barra de salvar, não escondido no fim do bloco", () => {
    expect(part(FlavorPrices, f, { charge: "São até 40 sabores por item." })).not.toContain("São até 40");
    expect(part(MeasureFields, emptyCharge("sweets", "measure"), { charge: "Confira o pedido mínimo" })).not.toContain("Confira o pedido");
  });
  it("sabores demais nos grupos: avisa na hora, com quantos tirar", () => {
    const items = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `s${from + i}`, name: `Sabor ${from + i}` }));
    const many = (n: number) => part(FlavorPrices, { ...f, qty: { ...f.qty, tiers: [{ key: "a", name: "Um", prices: {}, items: items(20) }, { key: "b", name: "Dois", prices: {}, items: items(n - 20, 20) }] } });
    expect(many(40)).not.toContain("São até");
    expect(many(42)).toContain("São até 40 sabores por item, somando os grupos. Tire 2.");
  });
});

describe("palavras do grupo", () => {
  it("a pergunta usa o nome do grupo gravado, não o do ramo", () => {
    const opt = (name: string, per?: { per: true }) => [{ id: "sab", name, role: "flavor" as const, min: 1, max: 1, choices: [{ id: "a", name: "Um", price: 0, ...per }, { id: "b", name: "Dois", price: 500, ...per }] }];
    expect(render({ id: "p1", name: "Pizza", price: 1000, options: opt("Tamanho") })).toContain("O preço muda pelo tamanho?");
    expect(render({ id: "p1", name: "Tecido", price: 1000, measure: { ...kg, unit: "m" }, options: opt("Sabor", { per: true }) }, "fashion", "moda")).toContain("O preço muda pelo sabor?");
    expect(render({ id: "p1", name: "Boné", price: 1000, options: opt("Cor") }, "fashion", "moda")).toContain("O preço muda pela opção?");
  });
});

describe("sob orçamento e o prazo", () => {
  it("prazo já gravado no orçamento aparece, com como tirar, e na prévia", () => {
    const html = render({ id: "p1", name: "Mesa de festa", price: 0, priceType: "QUOTE", leadTimeDays: 5 });
    expect(html).toContain("Prazo de até 5 dias");
    expect(html).toContain("Tirar o prazo");
    expect(html).toContain("Sob encomenda · até 5 dias");
    expect(html).toContain('name="leadTimeDays" value="5"');
  });
  it("item novo com o prazo do último item: não vai escondido", () => {
    // o item novo monta o formulário (escondido) no preço fixo: ali o prazo aparece na tela
    expect(render({ leadTimeDays: 5 })).toMatch(/aria-checked="true"[^>]*>5 dias/);
    expect(render({ id: "p1", name: "Mesa", price: 0, priceType: "QUOTE" })).not.toContain('name="leadTimeDays"');
  });
  it("resumo de Mais opções: começa com maiúscula, sem estoque, e diz a seção", () => {
    const quote = render({ id: "p1", name: "Mesa de festa", price: 0, priceType: "QUOTE", section: "Festas" });
    expect(quote).toContain("Horários · Seção: Festas");
    expect(quote).not.toContain('name="stock"');
    // estoque que já estava gravado no orçamento não some sem a loja ver
    expect(render({ id: "p1", name: "Mesa", price: 0, priceType: "QUOTE", stock: 3 })).toContain('name="stock"');
    expect(render({ id: "p1", name: "Fatia", price: 1200, section: "Bolos" })).toContain("Descrição, promoção, quantas pessoas serve, estoque, horários · Seção: Bolos");
    expect(render({ id: "p1", name: "Fatia", price: 1200, section: "" })).toContain("horários, seção");
  });
});

describe("a ajuda diz o resultado", () => {
  const ask = (suggested: "quote" | null, value: "quote" | "fixed") =>
    renderToStaticMarkup(createElement(ChargeQuestion, { trade: "sweets", value, suggested, help: null, onPick: () => {}, onHelp: () => {}, onAnswer: () => {}, onContinue: () => {} }));
  const names = (html: string) => [...html.matchAll(/leading-tight text-ink">([^<]+)<\/span>/g)].map((m) => m[1]);
  it("com o nome do jeito, e ele vem primeiro na lista", () => {
    const html = ask("quote", "quote");
    expect(html).toContain("Pelo que você contou, o seu jeito é <b");
    expect(html).toMatch(/>Sob orçamento<\/b>/);
    expect(names(html)[0]).toBe("Sob orçamento");
    expect(names(ask(null, "quote"))[0]).not.toBe("Sob orçamento");
  });
  it("escolheu outro: o aviso sai e a lista não pula", () => {
    const html = ask("quote", "fixed");
    expect(html).not.toContain("Pelo que você contou");
    expect(names(html)[0]).toBe("Sob orçamento");
  });
  it("o título recebe o foco a cada etapa", () => {
    expect(ask(null, "quote")).toMatch(/<h1[^>]*tabindex="-1"[^>]*data-step/);
    expect(render({ id: "p1", name: "Fatia", price: 1200 })).toMatch(/<button[^>]*data-step/);
  });
});

describe("preço e nome cabem na linha", () => {
  it("campo de preço com largura para 12.500,00 em sabor e material", () => {
    const f = turnFlavors(emptyCharge("sweets", "measure"), true);
    f.measure.rows = [{ id: "a", name: "Ninho com morango", price: "12.500,00" }];
    f.measure.finishes = [{ id: "x", name: "Pasta americana", how: "per", price: "12.500,00" }];
    for (const html of [part(FlavorPrices, f), part(Finishes, f)]) {
      expect(html).toContain("w-[124px]");
      expect(html).not.toContain("w-[108px]");
    }
  });
});
