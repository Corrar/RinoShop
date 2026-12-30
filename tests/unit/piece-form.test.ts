/** Cadastro da peça de roupa: "Tamanhos e quantidade" logo depois do preço, sem o que não ajuda. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { chargeTrade } from "@/lib/charge-mode";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/painel/produtos/novo", useSearchParams: () => new URLSearchParams() }));

import { emptyCharge } from "@/components/painel/charge/form";
import { emptyGrid, placeFix } from "@/components/painel/pieces/grid";
import { ProductForm, type ProductFormData } from "@/components/painel/product-form";
import type { Variant } from "@/lib/variants";

const choice = (id: string) => ({ id, name: id.toUpperCase(), price: 0 });
const BASE: ProductFormData = { id: "x1", name: "Vestido", description: "", price: 9900, promoPrice: null, imageUrl: null, section: "Vestidos", tags: "", available: true, stock: null, leadTimeDays: null, featured: false, requiresPrescription: false, sortOrder: 0, options: [] };
const SIZE = { id: "t", name: "Tamanho", min: 1, max: 1, axis: "size" as const, choices: ["p", "m"].map(choice) };
const COLOR = { id: "c", name: "Cor", min: 1, max: 1, axis: "color" as const, choices: ["azul", "preto"].map(choice) };
const v = (s: string, c: string, q: number): Variant => ({ s, c, q });
const render = (p: Partial<ProductFormData>, variants?: Variant[], kind: "fashion" | "retail" = "fashion", slug = "moda") =>
  renderToStaticMarkup(createElement(ProductForm, { product: { ...BASE, ...p }, sections: ["Vestidos"], category: { slug, icon: "" }, kind, trade: chargeTrade({ categorySlug: slug, offersServices: false }), live: true, variants, comboChoices: [{ id: "o", name: "Cinto", price: 1000, section: "Acessórios" }], action: async () => null }));
const hidden = (html: string, name: string) => JSON.parse((html.match(new RegExp(`<input type="hidden" name="${name}" value="([^"]*)"`))?.[1] ?? "null").replaceAll("&quot;", '"') || "null");

describe("cadastro da peça", () => {
  it("por tamanho: a grade logo depois do preço, a soma pronta e nada de Quantos você tem?", () => {
    const html = render({ stock: 3, options: [SIZE] }, [v("p", "", 1), v("m", "", 2)]);
    expect(html).toContain("Tamanhos e quantidade");
    expect(html.indexOf('aria-label="Preço"')).toBeLessThan(html.indexOf('aria-label="Tamanhos e quantidade"'));
    expect(html.indexOf("Tamanhos e quantidade")).toBeLessThan(html.indexOf("O preço muda pelo tamanho?"));
    expect(html).toMatch(/<b[^>]*>3<\/b> no total/);
    expect(html).not.toContain("Quantos você tem");
    expect(html).not.toContain('name="stock"');
    expect(hidden(html, "variants")).toEqual([v("p", "", 1), v("m", "", 2)]);
    expect(hidden(html, "variantsBefore")).toEqual([v("p", "", 1), v("m", "", 2)]);
    expect(hidden(html, "axes")[0]).toMatchObject({ id: "t", axis: "size" });
    expect(html).toContain("Peça com quantidade por tamanho não entra em combo.");
  });
  it("tamanho e cor: um quadro por cor com um campo por tamanho", () => {
    const html = render({ stock: 4, options: [SIZE, COLOR] }, [v("p", "azul", 1), v("m", "azul", 2), v("p", "preto", 1), v("m", "preto", 0)]);
    for (const l of ["AZUL, P", "AZUL, M", "PRETO, P", "PRETO, M"]) expect(html, l).toContain(`aria-label="${l}"`);
    expect(html).toContain("3 peças");
  });
  it("peça antiga com Tamanho e sem quantidade: pergunta, sem perder os tamanhos nem mandar zeros", () => {
    const html = render({ options: [{ ...SIZE, axis: undefined }, { id: "g", name: "Presente", min: 0, max: 1, choices: [choice("caixa")] }] }, []);
    expect(html).toContain("Quantas tem de cada?");
    expect(html).toMatch(/name="variants" value=""/);
    expect(hidden(html, "axes")[0].choices).toHaveLength(2);
    // o outro grupo segue no editor
    expect(html).toContain('value="Presente"');
    expect(html).not.toContain('value="Tamanho"');
  });
  it("tamanho único usa só a quantidade da peça", () => {
    const html = render({ stock: 5 }, []);
    expect(html).toContain("Quantas você tem?");
    expect(html).toMatch(/type="hidden" name="stock" value="5"/);
    expect(html).toMatch(/name="stockBefore" value="5"/);
    expect(hidden(html, "axes")).toEqual([]);
  });
  it("sob encomenda: só os nomes, sem quantidade", () => {
    const html = render({ leadTimeDays: 5, options: [SIZE] }, []);
    expect(html).not.toContain("Menos um: P");
    expect(html).toMatch(/name="variants" value=""/);
  });
  it("outra loja não muda: Tamanho segue no editor e o estoque também", () => {
    const html = render({ stock: 2, options: [SIZE] }, undefined, "retail", "presentes");
    expect(html).not.toContain("Tamanhos e quantidade");
    expect(html).not.toContain('name="axes"');
    expect(html).toContain('value="Tamanho"');
    expect(html).toContain('name="stock"');
  });
  /** o que fica à vista e o que fica fechado em "Mais opções" */
  const parts = (html: string) => {
    const [out, more = ""] = html.split('id="mais-opcoes"');
    return { out, more };
  };
  const EXTRA = ['aria-label="O preço muda pelo tamanho?"', 'aria-label="Pronto ou por encomenda"', 'aria-label="Opções e adicionais"', "Você cobra"];

  it("peça comum: só foto, nome, preço e tamanhos; o resto espera em Mais opções", () => {
    for (const html of [render({ stock: 3, options: [SIZE] }, [v("p", "", 1), v("m", "", 2)]), render({ id: undefined, name: "" })]) {
      const { out, more } = parts(html);
      for (const x of EXTRA) {
        expect(out, x).not.toContain(x);
        expect(more, x).toContain(x);
      }
      for (const x of ["O cliente paga este valor", "Conte cada cor separada", "Tem cores?"]) expect(html).not.toContain(x);
    }
  });
  it("à vista só o que a loja mudou nesta peça", () => {
    const shows = (p: Partial<ProductFormData>, i: number, variants: Variant[] = []) => {
      const { out, more } = parts(render(p, variants));
      EXTRA.forEach((x, n) => {
        expect(out.includes(x), `${x} fora`).toBe(n === i);
        expect(more.includes(x), `${x} dentro`).toBe(n !== i);
      });
    };
    shows({ options: [{ ...SIZE, choices: [choice("p"), { ...choice("m"), price: 1000 }] }] }, 0, [v("p", "", 1), v("m", "", 1)]);
    shows({ leadTimeDays: 5, options: [SIZE] }, 1);
    shows({ options: [SIZE, { id: "g", name: "Presente", min: 0, max: 1, choices: [choice("caixa")] }] }, 2, [v("p", "", 1), v("m", "", 1)]);
    // "a partir de": o jeito de cobrar aparece, sem o contorno preto
    const from = parts(render({ priceType: "FROM", options: [SIZE] }, [v("p", "", 1), v("m", "", 1)]));
    expect(from.out).toContain("Você cobra");
    expect(from.out).not.toMatch(/border-ink bg-card px-3 py-2\.5[^>]*>.{0,900}Você cobra/);
  });
  it("sem foto: o mesmo desenho de linha da lista e da vitrine, sem o vestido 3D", () => {
    const box = (kind: "fashion" | "retail", slug: string) => /aria-label="Foto e nome"[\s\S]*?name="name"/.exec(render({}, [], kind, slug))![0];
    expect(box("fashion", "moda")).toContain("lucide-shirt");
    expect(box("retail", "presentes")).not.toContain("lucide-shirt");
  });
  it("salvar volta para as peças: um botão preto só, sem as abas embaixo", () => {
    const html = render({ options: [SIZE] }, [v("p", "", 1), v("m", "", 2)]);
    expect(html).not.toContain("Salvar e ver na loja");
    expect(html).not.toContain('name="ver"');
    expect(html).toContain('data-save-bar="so"');
    expect(html).toMatch(/<button[^>]*bg-ink[^>]*type="submit"[^>]*>Salvar</);
    // outra loja segue como estava
    const other = render({ stock: 2 }, undefined, "retail", "presentes");
    expect(other).toContain("Salvar e ver na loja");
    expect(other).toContain("O cliente paga este valor");
  });
  it("peça com tamanhos abre só com as quantidades; a nova, com os botões", () => {
    const saved = render({ stock: 3, options: [SIZE] }, [v("p", "", 1), v("m", "", 2)]);
    expect(saved).toContain("Mudar tamanhos e cores");
    expect(saved).not.toContain('aria-label="Outro tamanho"');
    expect(saved).not.toContain("Mudar um nome");
    expect(saved).toContain('aria-label="Quantidade: P"');
    const fresh = render({ id: undefined, name: "" });
    expect(fresh).toContain('aria-label="Outro tamanho"');
    expect(fresh).not.toContain("Mudar tamanhos e cores");
    // já abre no cadastro: "Como você cobra?" fica em Mais opções
    expect(fresh).not.toContain("O que você vende?");
  });
  it("a prévia é o cartão da vitrine: foto em pé e os tamanhos que têm", () => {
    const html = render({ stock: 1, options: [SIZE] }, [v("p", "", 1), v("m", "", 0)]);
    const box = html.slice(html.indexOf('aria-label="Assim o cliente vê"'), html.indexOf("Mais opções"));
    expect(box).toContain("aspect-[3/4]");
    expect(box).toMatch(/>P<\/span>/);
    expect(box).not.toContain("Escolha 1");
    expect(box).toContain("99,00");
  });
});

describe("kit com tamanho ou cor", () => {
  const build = { units: 2, name: "Camiseta" };
  it("com preço por tamanho, não oferece o que o servidor recusa", () => {
    const options = [{ ...SIZE, choices: [choice("p"), { ...choice("m"), price: 1000 }] }];
    for (const axis of ["size" as const, undefined]) expect(render({ name: "Kit 2 camisetas", options: [{ ...options[0], axis }] }, [])).not.toContain("montar cada um");
  });
  it("“Arrumar para mim” com a montagem deixa a cor fora da grade; sem ela, a cor vai para a grade", () => {
    const form = emptyCharge("fashion", "fixed");
    const cor = { id: "n1", name: "Cor", min: 1, max: 1, choices: [choice("azul"), choice("preto")] };
    expect(placeFix(emptyGrid(), { form, options: [cor], build })).toEqual({ form, grid: emptyGrid(), options: [cor] });
    const piece = placeFix(emptyGrid(), { form, options: [cor], build: null });
    expect(piece.options).toEqual([]);
    expect(piece.grid.colors.map((c) => c.id)).toEqual(["azul", "preto"]);
  });
});
