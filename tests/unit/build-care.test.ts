/** Ligar "monta cada um" num item já pronto: o que muda no preço e nos limites, dito antes. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/painel/produtos/novo", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/painel/produtos/check-actions", () => ({ applyItemFix: async () => ({ ok: true }), keepItem: async () => ({ ok: true }) }));

import { dearest } from "@/components/painel/charge/build";
import { CheckCard } from "@/components/painel/item-check/card";
import { ProductForm, type ProductFormData } from "@/components/painel/product-form";
import { buildCare } from "@/lib/build-care";
import type { OptionGroup } from "@/lib/cart";
import { chargeTrade } from "@/lib/charge-mode";
import { saleView, type SaleRow } from "@/lib/combo";
import { checkRules } from "@/lib/item-check/rules";
import { draftOf, fixProduct, itemLook, lookAfter, type FixRow, type ItemRow, type ItemWrong } from "@/lib/item-check/types";
import { listPrice } from "@/lib/list-price";
import { shownPrice } from "@/lib/price-type";

const group = (id: string, name: string, min: number, max: number, choices: [string, number][], over: Partial<OptionGroup> = {}): OptionGroup => ({ id, name, min, max, choices: choices.map(([n, price], i) => ({ id: `${id}${i}`, name: n, price })), ...over });
const ADD = group("a", "Complementos", 0, 3, [["Granola", 0], ["Banana", 0], ["Paçoca", 0]]);
const EXTRA = group("e", "Adicionais", 0, 3, [["Nutella", 400], ["Kiwi", 300], ["Uva", 200]]);
/** 300 ml R$ 25, 500 ml R$ 35, como o cadastro grava */
const PRICED = group("t", "Tamanho", 1, 1, [["300 ml", 0], ["500 ml", 1000]], { role: "flavor" });
/** o preço todo está no tamanho */
const SIZE = group("t", "Tamanho", 1, 1, [["300 ml", 1500], ["500 ml", 2000]]);
const TWO = { units: 2, name: "Açaí" };

const say = (s?: string | null) => s?.replaceAll("\u00a0", " ") ?? s;
type Row = FixRow & ItemRow;
const row = (over: Partial<Row> = {}): Row => ({ name: "Combo 2 açaís", description: "", price: 2500, priceType: "FIXED", promoPrice: null, measure: null, options: [ADD], questions: [], serves: null, leadTimeDays: null, stock: null, build: null, ...over });
const wrong = (r: Row): ItemWrong => {
  const { verdict } = checkRules(draftOf(r, "sweets"));
  if (verdict.ok) throw new Error("devia avisar");
  return verdict;
};

describe("preço nas listas", () => {
  const sale = (r: Row) => saleView({ id: "p", available: true, requiresPrescription: false, comboItems: [], saleHours: null, ...r } as SaleRow, new Map(), "food");
  const both = (r: Row) => {
    const list = listPrice(r);
    // a lista e a página da loja dizem o mesmo
    expect(shownPrice({ ...r, options: sale(r).options })).toEqual(list);
    return list;
  };
  it("preço todo no tamanho: a lista mostra o menor com todos montados", () => {
    expect(both(row({ price: 0, options: [SIZE], build: TWO }))).toEqual({ price: 3000, promoPrice: null, priceType: "FROM" });
    expect(both(row({ price: 0, options: [SIZE] }))).toEqual({ price: 1500, promoPrice: null, priceType: "FROM" });
  });
  it("tamanho com preço próprio continua “a partir de”, com e sem promoção", () => {
    expect(both(row({ options: [PRICED], build: TWO }))).toEqual({ price: 2500, promoPrice: null, priceType: "FROM" });
    expect(both(row({ options: [PRICED], build: TWO, promoPrice: 2000 }))).toEqual({ price: 2500, promoPrice: 2000, priceType: "FROM" });
  });
  it("adicional opcional não muda o preço mostrado", () => {
    expect(both(row({ options: [ADD, EXTRA], build: TWO }))).toEqual({ price: 2500, promoPrice: null, priceType: "FIXED" });
  });
  it("build que não vale (por quantidade, combo ligado, sob orçamento) é ignorado", () => {
    const pack = group("q", "Quantidade", 1, 1, [["Cento", 0]], { role: "pack" });
    expect(listPrice(row({ price: 0, options: [pack, SIZE], build: TWO })).price).toBe(listPrice(row({ price: 0, options: [pack, SIZE] })).price);
    expect(listPrice({ ...row({ price: 0, options: [SIZE], build: TWO }), comboItems: [{ productId: "x", qty: 2 }] }).price).toBe(1500);
    expect(listPrice(row({ priceType: "QUOTE", options: [SIZE], build: TWO }))).toMatchObject({ priceType: "QUOTE", price: 0 });
  });
});

describe("o que muda ao ligar", () => {
  it("nada muda: sem aviso, mesmo com adicional pago", () => {
    expect(buildCare(row({ options: [ADD, EXTRA] }), 2)).toBeNull();
  });
  it("preço por tamanho: diz quanto era e quanto fica", () => {
    expect(say(buildCare(row({ options: [PRICED, ADD] }), 2))).toBe("O preço muda: hoje vai de R$ 25,00 a R$ 35,00 e passa a ir de R$ 25,00 a R$ 45,00.");
    expect(say(buildCare(row({ price: 0, options: [SIZE] }), 2))).toBe("O preço muda: hoje vai de R$ 15,00 a R$ 20,00 e passa a ir de R$ 30,00 a R$ 40,00.");
    expect(say(buildCare(row({ price: 0, options: [group("t", "Tamanho", 1, 1, [["500 ml", 2000]])] }), 3))).toBe("O preço muda: hoje é R$ 20,00 e passa a ser R$ 60,00.");
  });
  it("grupo que já pede um para cada: o limite dobraria", () => {
    const two = group("s", "Sabores", 2, 2, [["Morango", 0], ["Cupuaçu", 0], ["Ninho", 0]]);
    expect(say(buildCare(row({ options: [two, ADD] }), 2))).toBe("“Sabores” já pede 2 escolhas e passa a pedir 2 em cada um.");
    expect(buildCare(row({ options: [two, ADD] }), 3)).toBeNull();
    expect(say(buildCare(row({ options: [PRICED, two] }), 2))).toBe("O preço muda: hoje vai de R$ 25,00 a R$ 35,00 e passa a ir de R$ 25,00 a R$ 45,00. “Sabores” já pede 2 escolhas e passa a pedir 2 em cada um.");
  });
});

describe("conferente", () => {
  it("quando muda o preço ou o limite, avisa e não arruma sozinho", () => {
    const v = wrong(row({ options: [PRICED, ADD] }));
    expect(v.fix.build).toEqual(TWO);
    expect(say(v.care)).toContain("passa a ir de R$ 25,00 a R$ 45,00");
    expect(wrong(row()).care).toBeUndefined();
  });
  it("preço no tamanho não aparece como grátis", () => {
    const d = draftOf(row({ price: 0, options: [SIZE] }), "sweets");
    expect(say(itemLook(d).price)).toBe("a partir de R$ 15,00");
    expect(say(lookAfter(d, { mode: "fixed", build: TWO }).price)).toBe("a partir de R$ 30,00");
  });
  const card = (r: Row) => {
    const d = draftOf(r, "sweets");
    const v = wrong(r);
    const item = { id: "p1", name: r.name, imageUrl: null, digest: "x", verdict: v, before: itemLook(d), after: lookAfter(d, v.fix), loses: null };
    return renderToStaticMarkup(createElement(CheckCard, { item, emoji: "", answers: {}, onAnswers: () => {}, onDone: () => {}, onStale: () => {} })).replaceAll("\u00a0", " ");
  };
  it("no cartão, o botão abre o cadastro em vez de arrumar", () => {
    const html = card(row({ options: [PRICED, ADD] }));
    expect(html).toContain("O preço muda");
    expect(html).toContain("Abrir o item");
    expect(html).not.toMatch(/>\s*Arrumar\s*</);
    expect(card(row())).toMatch(/>\s*Arrumar\s*</);
  });
});

describe("“por quantidade” com o combo no nome", () => {
  const pack = (name: string, units: number, price = 0) => group("q", "Quantidade", 1, 1, [[name, price]], { role: "pack", choices: [{ id: "q0", name, price, units }] });
  it("2 açaís por quantidade, com grupos: troca para preço fixo e liga", () => {
    const r = row({ options: [pack("2 açaís", 2), ADD] });
    const v = wrong(r);
    expect(v).toMatchObject({ reason: "Vêm 2 açaís, mas o cliente monta só um.", fix: { mode: "fixed", price: 2500, build: TWO }, asks: [] });
    const p = fixProduct(r, v.fix, "sweets");
    expect(p.ok && p.data).toMatchObject({ price: 2500, priceType: "FIXED", options: [ADD], build: TWO });
  });
  it("com mais de uma quantidade, sem grupo ou com outra conta, fica como está", () => {
    const many: OptionGroup = { ...pack("2 açaís", 2), choices: [{ id: "q0", name: "2 açaís", price: 0, units: 2 }, { id: "q1", name: "4 açaís", price: 2000, units: 4 }] };
    for (const r of [row({ options: [many, ADD] }), row({ options: [pack("2 açaís", 2)] }), row({ name: "Cento de brigadeiro", options: [pack("Cento", 100), ADD] })]) expect(checkRules(draftOf(r, "sweets")).verdict).toEqual({ ok: true });
  });
});

describe("cadastro", () => {
  const NEW: ProductFormData = { id: "p1", name: "Combo 2 açaís", description: "", price: 2500, promoPrice: null, imageUrl: null, section: "Açaí", tags: "", available: true, stock: null, leadTimeDays: null, featured: false, requiresPrescription: false, sortOrder: 0, options: [ADD] };
  const render = (product: Partial<ProductFormData> = {}) =>
    renderToStaticMarkup(createElement(ProductForm, { product: { ...NEW, ...product }, sections: ["Açaí"], category: { slug: "acai-e-doces", icon: "" }, kind: "food", trade: chargeTrade({ categorySlug: "acai-e-doces", offersServices: false }), live: true, action: async () => null }))
      .replace(/<!-- -->/g, "")
      .replaceAll("\u00a0", " ");
  it("a sugestão só diz que o preço não muda quando não muda", () => {
    expect(render()).toContain("O preço não muda.");
    const html = render({ options: [PRICED, ADD] });
    expect(html).not.toContain("O preço não muda.");
    expect(html).toContain("passa a ir de R$ 25,00 a R$ 45,00");
  });
  it("ligado, com o preço no tamanho: diz de quanto a quanto fica", () => {
    expect(render({ price: 0, options: [SIZE], build: TWO })).toContain("de R$ 30,00 a R$ 40,00");
    expect(dearest(0, [SIZE], 2)).toEqual({ name: "500 ml", low: 3000, total: 4000 });
    expect(dearest(2500, [PRICED], 2)).toEqual({ name: "500 ml", low: 2500, total: 4500 });
  });
  it("por quantidade, oferece trocar para montar cada um", () => {
    const pack: OptionGroup = { id: "q", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "q0", name: "2 açaís", price: 0, units: 2 }] };
    expect(render({ options: [pack, ADD] })).toContain("Vêm 2 açaís, mas o cliente monta só um.");
  });
});
