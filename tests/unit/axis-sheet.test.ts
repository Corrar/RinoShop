/** Ficha e sacola da roupa: tamanho e cor em botões, o que acabou riscado e a quantidade no limite de cada tamanho. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { addLine, resolveLines, type OptionGroup, type StoredLine } from "@/lib/cart";
import type { MenuProduct } from "@/components/site/store/types";

const { ctx } = vi.hoisted(() => ({ ctx: {} as Record<string, unknown> }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));
vi.mock("@/components/site/cart/fly-to-cart", () => ({ flyToCart: vi.fn(), reducedMotion: () => true }));
vi.mock("@/components/site/store/sheet", () => ({ Sheet: ({ children }: { children: ReactNode }) => createElement("div", null, children), SheetClose: () => null }));
const { ProductSheet } = await import("@/components/site/store/product-sheet");
const { CartLineRow, lineMaxQty } = await import("@/components/site/cart/cart-ui");

const choice = (id: string, name: string, price = 0) => ({ id, name, price });
const size: OptionGroup = { id: "tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: [choice("p", "P"), choice("m", "M"), choice("g", "G", 500)] };
const color: OptionGroup = { id: "cor", name: "Cor", min: 1, max: 1, axis: "color", choices: [choice("az", "Azul"), choice("pr", "Preto")] };
const v = (s: string, q: number, c = "") => ({ s, c, q });
const base: MenuProduct = {
  id: "vest", name: "Vestido floral", description: "", price: 9900, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: null, section: "", available: true,
  stock: 4, leadTimeDays: null, featured: false, topRank: null, emoji: "👗", options: [size], combo: [], apart: 0, windows: [], offHours: false,
  durationMin: null, questions: [], asks: [], requiresPrescription: false, variants: [v("p", 0), v("m", 1), v("g", 3)],
};
const both: MenuProduct = { ...base, options: [size, color], variants: [v("p", 0, "az"), v("p", 1, "pr"), v("m", 1, "az"), v("m", 0, "pr"), v("g", 0, "az"), v("g", 0, "pr")] };
const show = (p: MenuProduct, stored: StoredLine[] = [], editKey: string | null = null, openWith: string[] = []) => {
  const all = new Map([[p.id, p]]);
  Object.assign(ctx, {
    productId: p.id, openWith, productsById: all, products: [p], closeProduct: vi.fn(), editKey, enabled: true, add: vi.fn(), openInfo: vi.fn(), qtyByProduct: new Map(), toast: vi.fn(), saveEdit: vi.fn(), cart: { lines: stored }, lines: resolveLines(stored, all),
    store: { id: "s", name: "Boutique da Praça", slug: "loja", kind: "fashion", acceptingOrders: true, open: true, openLabel: "Aberto", openingHours: null, timeBooking: false, acceptsScheduled: false, whatsapp: null, tz: "America/Sao_Paulo", brandColor: "#c8371f", logoUrl: null, deliveryZones: [], deliveryAvailable: true, pickupAvailable: true },
    mode: "DELIVERY", neighborhood: "", deliveryServed: true, quoteFee: null, feeRange: { min: null, max: null },
  });
  return renderToStaticMarkup(createElement(ProductSheet));
};
/** o botão de uma escolha: marcado, desligado */
const pill = (html: string, id: string) => {
  const input = new RegExp(`<input[^>]*value="${id}"[^>]*>`).exec(html)?.[0];
  if (!input) throw new Error(`sem ${id}`);
  return { on: /\schecked=""/.test(input), off: /\sdisabled=""/.test(input) };
};
const bag = (options: string[], qty = 1) => addLine([], "vest", qty, "", options);

describe("ficha", () => {
  it("o tamanho que acabou aparece desligado, e diz isso para quem não vê", () => {
    const html = show(base);
    expect(pill(html, "p")).toEqual({ on: false, off: true });
    expect(pill(html, "m")).toEqual({ on: false, off: false });
    expect(html).toContain("line-through");
    expect(html).toMatch(/P<\/span>[^P]*acabou/);
    // "Últimas 4 unidades" somaria os tamanhos
    expect(html).not.toContain("Últimas");
  });
  it("o que acabou não parece com o que tem: letra fraca e risco, sem fundo", () => {
    const chip = (html: string, id: string) => new RegExp(`<label class="([^"]*)"><input[^>]*value="${id}"`).exec(html)![1].split(" ");
    const html = show(base);
    expect(chip(html, "m")).toEqual(expect.arrayContaining(["text-ink", "font-semibold"]));
    const out = chip(html, "p");
    expect(out).toEqual(expect.arrayContaining(["text-fg-3", "font-medium"]));
    for (const c of ["text-ink", "font-semibold", "bg-sunken"]) expect(out, c).not.toContain(c);
  });
  it("um fundo só e pouco texto: o título, e Obrigatório até escolher", () => {
    const html = show(base);
    const box = /<section[^>]*data-group="tam"[\s\S]*?<\/section>/.exec(html)![0];
    expect(box).toContain("Obrigatório");
    expect(box).not.toContain("Escolha o tamanho");
    expect(box).not.toContain("bg-(--group)");
    const g = bag(["g"]);
    const done = /<section[^>]*data-group="tam"[\s\S]*?<\/section>/.exec(show(base, g, g[0].key))![0];
    expect(done).not.toContain("Obrigatório");
    expect(done).not.toContain("Escolhido");
  });
  it("aberta pelo filtro M: o M já vem marcado; o que acabou, não", () => {
    expect(pill(show(base, [], null, ["m"]), "m").on).toBe(true);
    expect(pill(show(base, [], null, ["p"]), "p").on).toBe(false);
  });
  it("no celular a foto da roupa aparece em pé, a partir do alto", () => {
    const html = show({ ...base, imageUrl: "/api/uploads/a.webp" });
    expect(html).toContain("h-[min(125vw,56svh)]");
    expect(html).toContain("max-sm:object-top");
  });
  it("a cor vem antes do tamanho e ajusta os tamanhos", () => {
    const html = show(both, bag(["m", "az"]), bag(["m", "az"])[0].key);
    expect(html.indexOf(">Cor<")).toBeLessThan(html.indexOf(">Tamanho<"));
    expect(pill(html, "m")).toEqual({ on: true, off: false });
    expect(pill(html, "p").off).toBe(true);
    expect(pill(html, "pr").off).toBe(false);
    // sem cor escolhida, vale o que há em qualquer uma
    const fresh = show(both);
    expect([pill(fresh, "p").off, pill(fresh, "m").off, pill(fresh, "g").off]).toEqual([false, false, true]);
  });
  it("última unidade é do tamanho escolhido", () => {
    const m = bag(["m"]);
    expect(show(base, m, m[0].key)).toContain("Última unidade");
    const g = bag(["g"]);
    expect(show(base, g, g[0].key)).not.toContain("Última unidade");
  });
  it("editar uma linha cujo tamanho acabou: abre sem ele e diz o motivo", () => {
    const p = bag(["p"]);
    const html = show(base, p, p[0].key);
    expect(pill(html, "p").on).toBe(false);
    expect(html).toContain("O tamanho P acabou. Escolha outro.");
  });
  it("tudo daquele tamanho já está na sacola: a ficha avisa", () => {
    const lines = [...bag(["m"]), ...addLine([], "vest", 1, "para presente", ["m"])];
    expect(show(base, lines, lines[1].key)).toContain("Já está na sua sacola");
  });
  it("a observação não sugere tamanho; peça antiga segue em lista", () => {
    expect(show(base)).toContain("para presente");
    expect(show(base)).not.toContain("tamanho M");
    const old = show({ ...base, options: [{ ...size, axis: undefined }], variants: undefined, stock: null });
    expect(old).not.toContain("line-through");
  });
  it("tamanho único não vira pergunta", () => {
    const html = show({ ...base, stock: 1, options: [{ ...size, choices: [choice("tam_unico", "Único")] }], variants: [v("tam_unico", 1)] });
    expect(html).not.toContain(">Tamanho<");
    expect(html).toContain("Tamanho único");
    expect(html).toContain("Última unidade");
  });
  it("peça de uma unidade só, vendida: sem o aviso de volta", () => {
    const sold = show({ ...base, available: false, stock: 0, options: [], variants: undefined });
    expect(sold).toContain("Vendida");
    expect(sold).not.toContain("Avise-me");
    expect(show({ ...base, available: false, stock: 0, variants: [v("p", 0), v("m", 0)] })).not.toContain("Vendida");
  });
});

describe("sacola", () => {
  const row = (stored: StoredLine[], p = base) => {
    const [line] = resolveLines(stored, new Map([[p.id, p]]));
    return renderToStaticMarkup(createElement(CartLineRow, { line, product: p, onQty: vi.fn(), onEdit: vi.fn(), onNote: vi.fn() }));
  };
  it("mostra tamanho e cor, com Editar para trocar", () => {
    const html = row(bag(["az", "m"]), both);
    expect(html).toContain("Tamanho M, Azul");
    expect(html).toContain("Editar");
  });
  it("acabou com a peça na sacola: avisa e deixa trocar", () => {
    const html = row(bag(["p"]));
    expect(html).toContain("O tamanho P acabou");
    expect(html).toContain("Escolher de novo");
  });
  it("o contador para no que há daquele tamanho", () => {
    const lines = resolveLines([...bag(["g"], 1), ...addLine([], "vest", 1, "para presente", ["g"]), ...bag(["m"])], new Map([[base.id, base]]));
    expect(lines.map((l) => lineMaxQty(lines, l, base))).toEqual([2, 2, 1]);
  });
});

describe("editar o que a loja mudou depois", () => {
  const gift = (id: string, was?: string): OptionGroup => ({ id: "emb", name: "Embalagem", min: 0, max: 1, choices: [{ ...choice(id, "Presente", 500), ...(was ? { was } : {}) }] });
  it("o adicional que trocou de id continua marcado", () => {
    const p = { ...base, options: [size, gift("novo1", "pres")] };
    const stored = bag(["m", "pres"]);
    const html = show(p, stored, stored[0].key);
    expect(pill(html, "m").on).toBe(true);
    expect(html).toMatch(/104,00/);
  });
  it("a peça ganhou tamanho único: ele não aparece, então já vai marcado", () => {
    const only: OptionGroup = { ...size, choices: [choice("u", "Único")] };
    const p = { ...base, options: [only, color], variants: [v("u", 2, "az"), v("u", 1, "pr")] };
    // com o tamanho marcado, a cor Preto só tem 1: o botão já soma uma só
    const stored = bag(["pr"], 2);
    expect(show(p, stored, stored[0].key)).toMatch(/Salvar[\s\S]*99,00/);
    expect(show(p, stored, stored[0].key)).not.toContain("198,00");
  });
});
