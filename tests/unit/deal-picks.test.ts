/** Sacola esperta: os itens que completam a promoção, prontos para pôr com um toque. */
import { describe, expect, it } from "vitest";
import type { CartLine } from "@/lib/cart";
import { DEAL_PLAIN, dealHint, type Deal } from "@/lib/deal";
import { dealPicks } from "@/lib/deal-picks";
import type { MenuProduct } from "@/components/site/store/types";

const deal = (o: Partial<Deal> = {}): Deal => ({
  id: "d1", title: "Leve dois", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: ["Esfihas"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...DEAL_PLAIN, ...o,
});
const p = (id: string, price: number, o: Partial<MenuProduct> = {}): MenuProduct => ({
  id, name: id, description: "", price, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: null, section: "Esfihas", available: true, stock: null, leadTimeDays: null,
  featured: false, topRank: null, emoji: "🥟", options: [], combo: [], apart: 0, windows: [], offHours: false, durationMin: null, questions: [], asks: [], requiresPrescription: false, ...o,
});
const line = (id: string, price: number, qty = 1, section = "Esfihas") => ({ key: id, productId: id, name: id, qty, unitPrice: price, listPrice: price, lineTotal: price * qty, note: "", chosen: [], section, priceType: "FIXED" }) as unknown as CartLine;
const picks = (d: Deal, lines: CartLine[], products: MenuProduct[], o: { fee?: number; kind?: "food" | "service" } = {}) => {
  const hint = dealHint([d], lines, o.fee);
  return hint ? dealPicks(hint, products, lines, { kind: o.kind ?? "food" }).map((x) => x.id) : null;
};

describe("faltam itens", () => {
  it("até 3 que participam: o mais pedido antes, depois a ordem do cardápio, e o que já está na sacola por último", () => {
    const products = [p("carne", 700), p("queijo", 700), p("suco", 700, { section: "Bebidas" }), p("frango", 700), p("top", 700, { topRank: 1 })];
    expect(picks(deal(), [line("carne", 700)], products)).toEqual(["top", "queijo", "frango"]);
    expect(picks(deal(), [line("carne", 700)], products.slice(0, 3))).toEqual(["queijo", "carne"]);
  });
  it("só o que dá para comprar agora", () => {
    const products = [
      p("fora", 700, { available: false }), p("hora", 700, { offHours: true }), p("receita", 700, { requiresPrescription: true }), p("orca", 0, { priceType: "QUOTE" }), p("curso", 700, { course: {} as never }), p("gratis", 0),
      p("ultimo", 700, { stock: 1 }), p("encomenda", 700, { leadTimeDays: 3 }), p("bom", 700),
    ];
    expect(picks(deal(), [line("ultimo", 700)], products)).toEqual(["bom"]);
  });
  it("encomenda pode quando a sacola já é de encomenda", () => {
    const products = [p("bolo", 700, { leadTimeDays: 3 }), p("torta", 700, { leadTimeDays: 2 }), p("naked", 700, { leadTimeDays: 5 })];
    expect(picks(deal(), [line("bolo", 700)], products)).toEqual(["torta", "bolo"]);
  });
  it("conjunto com preço: não sugere o que não baixaria nada", () => {
    const d = deal({ discountType: "PRICE", discountValue: 7000 });
    // 45 + 20 = 65: já sai por menos que 70
    expect(picks(d, [line("grande", 4500)], [p("grande", 4500), p("mini", 2000), p("media", 4000)])).toEqual(["media", "grande"]);
  });
  it("valor só no tamanho: conta pelo preço mostrado", () => {
    const sized = p("pizza", 0, { options: [{ id: "g", name: "Tamanho", min: 1, max: 1, choices: [{ id: "m", name: "Média", price: 3000 }] }] as never });
    expect(picks(deal(), [line("carne", 700)], [sized])).toEqual(["pizza"]);
  });
  it("serviço é um por pedido: o que já está na sacola não volta", () => {
    expect(picks(deal(), [line("corte", 700)], [p("corte", 700), p("barba", 700)], { kind: "service" })).toEqual(["barba"]);
  });
});

describe("falta valor", () => {
  const free = deal({ discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [], minTotal: 5000 });
  const products = [p("pizza", 4500), p("suco", 900, { section: "Bebidas" }), p("agua", 400, { section: "Bebidas" }), p("pudim", 1200), p("borda", 850)];
  it("os que fecham a conta, do mais barato para o mais caro, sem exagero", () => {
    // faltam R$ 8: a pizza de R$ 45 fecha, mas é exagero
    expect(picks(free, [line("x", 4200)], products, { fee: 700 })).toEqual(["borda", "suco", "pudim"]);
  });
  it("nenhum fecha sozinho: os que mais ajudam", () => {
    expect(picks(free, [line("x", 1500)], products.slice(1), { fee: 700 })).toEqual(["pudim", "suco", "borda"]);
  });
  it("vale qualquer item da loja quando a quantidade já foi atingida", () => {
    const d = deal({ minTotal: 2000 });
    expect(picks(d, [line("carne", 700, 2)], [p("carne", 700), p("suco", 700, { section: "Bebidas" })])).toEqual(["suco", "carne"]);
  });
  it("faltam os dois: item da promoção, e antes o que já fecha o valor", () => {
    const d = deal({ minTotal: 3000 });
    expect(picks(d, [line("carne", 700)], [p("queijo", 700), p("gigante", 2500), p("suco", 2500, { section: "Bebidas" })])).toEqual(["gigante", "queijo"]);
  });
});
