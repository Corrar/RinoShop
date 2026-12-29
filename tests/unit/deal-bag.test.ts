/** Promoção na tela do cliente: compre e leve, faixas, Pix e retirada, do cardápio até a sacola. */
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeTotals, type CartCoupon, type CartLine, type FulfillmentMode, type PaymentMethod } from "@/lib/cart";
import { DEAL_PLAIN, dealHint, dealNames, type Deal } from "@/lib/deal";
import { dealPicks, pickPrice } from "@/lib/deal-picks";
import type { MenuProduct } from "@/components/site/store/types";

const { ctx } = vi.hoisted(() => ({ ctx: {} as Record<string, unknown> }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));
vi.mock("@/components/site/store/sheet", () => ({ Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? createElement("div", null, children) : null), SheetClose: () => null, SheetHeader: () => null }));

const { DealCards, DealHint, GiftBar } = await import("@/components/site/store/deal-card");
const { addCost, dealProgress, dealTag, giftMarks, giftPrice, giftStep, menuDeal, oneTap, payPerk } = await import("@/components/site/store/deal-view");
const { CartLineRow } = await import("@/components/site/cart/cart-ui");
const { ProductInfo } = await import("@/components/site/store/sheet-info");
const { StoreMenu } = await import("@/components/site/store/menu");

const deal = (o: Partial<Deal> = {}): Deal => ({
  id: "d1", title: "Suco na promoção", description: "", imageUrl: null, days: [2], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: ["Hambúrgueres"], productIds: [], minQty: 1, each: true, discountType: "BUY", discountValue: 299, payQty: null, minTotal: 0, ...DEAL_PLAIN, getSections: ["Sucos"], ...o,
});
const item = (id: string, name: string, section: string, price: number, o: Partial<MenuProduct> = {}): MenuProduct => ({
  id, name, description: "", price, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: null, section, available: true, stock: null, leadTimeDays: null,
  featured: false, topRank: null, emoji: "🍔", options: [], combo: [], apart: 0, windows: [], offHours: false, durationMin: null, questions: [], asks: [], requiresPrescription: false, ...o,
});
const size = [{ id: "g", name: "Tamanho", min: 1, max: 1, choices: [{ id: "m", name: "Médio", price: 1000 }] }] as never;
const extra = [{ id: "e", name: "Extras", min: 0, max: 2, choices: [{ id: "x", name: "Hortelã", price: 200 }] }] as never;
const burger = item("burger", "Clássico", "Hambúrgueres", 4100);
const uva = item("uva", "Suco de uva 500 ml", "Sucos", 1000);
const manga = item("manga", "Suco de manga 500 ml", "Sucos", 1000, { options: extra });
const jarra = item("jarra", "Suco da casa", "Sucos", 0, { options: size });
const fries = item("fries", "Batata", "Porções", 2000);
const shop = [burger, uva, manga, jarra, fries];
const line = (p: MenuProduct, qty = 1, o: Partial<CartLine> = {}) => ({ key: p.id, productId: p.id, name: p.name, qty, unitPrice: p.price, listPrice: p.price, lineTotal: p.price * qty, note: "", chosen: [], section: p.section, ...o }) as CartLine;
const coupon = { id: "c1", code: "DEZ", title: "", discountType: "FIXED", discountValue: 300, minOrder: null, oncePerCustomer: false, firstOrderOnly: false } as unknown as CartCoupon;
type Page = { deals?: Deal[]; lines?: CartLine[]; products?: MenuProduct[]; coupon?: CartCoupon | null; payment?: PaymentMethod | null; mode?: FulfillmentMode };
const setPage = (o: Page = {}) => {
  const { deals = [deal()], lines = [], products = shop, payment = null, mode = "PICKUP" } = o;
  const totals = computeTotals({ lines, mode, deliveryFee: 500, coupon: o.coupon ?? null, deals, payment });
  Object.assign(ctx, {
    deals, todayDeals: deals, laterDeals: [], lines, products, coupon: o.coupon ?? null, coupons: [], totals, payment, mode, modes: ["DELIVERY", "PICKUP"], enabled: true, qtyByProduct: new Map(lines.map((l) => [l.productId, l.qty])), reward: { applied: false },
    productsById: new Map(products.map((p) => [p.id, p])), add: vi.fn(), openProduct: vi.fn(), openCart: vi.fn(), setMode: vi.fn(), setCustomer: vi.fn(),
    store: { id: "s", name: "Lanches", slug: "lanches", kind: "food", school: false, payments: ["PIX", "CARD", "CASH"], acceptingOrders: true, open: true, openLabel: "Aberto", openingHours: null, tz: "America/Sao_Paulo" },
  });
  return { totals, lines, deals, buying: { mode, payment, kind: "food" as const, names: dealNames(products) } };
};
const html = <P extends object>(c: ComponentType<P>, props: P) => renderToStaticMarkup(createElement(c, props));
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
beforeEach(() => void setPage());

describe("etiqueta no cardápio", () => {
  const names = dealNames(shop);
  it("quem se compra diz o que ganha; quem se leva diz a condição", () => {
    expect(dealTag(deal(), "food", "buy", names)).toBe("Leve 1 de Sucos por R$ 2,99");
    expect(dealTag(deal({ getSections: [], getProductIds: ["uva", "manga"] }), "food", "buy", names)).toBe("Leve 1 suco 500 ml por R$ 2,99");
    expect(dealTag(deal({ minQty: 2 }), "food", "buy", names)).toBe("Compre 2 e leve 1 de Sucos por R$ 2,99");
    expect(dealTag(deal(), "food", "get", names)).toBe("R$ 2,99 levando 1 de Hambúrgueres");
    expect(dealTag(deal({ sections: [], productIds: ["burger"] }), "food", "get", names)).toBe("R$ 2,99 levando 1 clássico");
    expect(dealTag(deal({ sections: [] }), "food", "both", names)).toBe("R$ 2,99 levando outro item");
    expect(dealTag(deal({ getKind: "FREE", discountValue: 0 }), "food", "get", names)).toBe("Grátis levando 1 de Hambúrgueres");
    expect(dealTag(deal({ getKind: "FREE", discountValue: 0 }), "food", "buy", names)).toBe("Ganhe 1 de Sucos");
    expect(dealTag(deal({ getKind: "PERCENT", discountValue: 50, payWith: ["PIX"] }), "food", "get", names)).toBe("50% OFF levando 1 de Hambúrgueres no Pix");
    // sem saber o nome, não aparece "lista"
    expect(dealTag(deal({ sections: [], productIds: ["burger", "x"] }), "food", "get")).toBe("R$ 2,99 levando 1 item da promoção");
  });
  it("com a compra na sacola, passa a dizer que já dá para levar", () => {
    expect(dealTag(deal(), "food", "get", names, true)).toBe("Leve por R$ 2,99");
    expect(dealTag(deal({ getKind: "FREE", discountValue: 0 }), "food", "get", names, true)).toBe("Leve grátis");
  });
  it("compra de qualquer item: só quem se leva ganha etiqueta", () => {
    const any = deal({ sections: [] });
    expect(menuDeal(uva, [any])?.id).toBe("d1");
    expect(menuDeal(fries, [any])).toBeNull();
    expect(menuDeal(burger, [deal()])?.id).toBe("d1");
    expect(menuDeal(fries, [deal({ discountType: "PERCENT", sections: [] })])).toBeNull();
  });
  it("na lista: o suco mantém o preço de hoje e a condição", () => {
    const t = text(html(StoreMenu, { title: "Cardápio" }));
    expect(t).toContain("Suco de uva 500 ml R$ 2,99 levando 1 de Hambúrgueres R$ 10,00");
    setPage({ lines: [line(burger)] });
    expect(text(html(StoreMenu, { title: "Cardápio" }))).toContain("Suco de uva 500 ml Leve por R$ 2,99 R$ 10,00");
  });
  it("pedido agendado para outro dia: a promoção de hoje não vale nele, então o cardápio não diz que já dá para levar", () => {
    setPage({ lines: [line(burger)], deals: [] });
    Object.assign(ctx, { todayDeals: [deal()] });
    expect(text(html(StoreMenu, { title: "Cardápio" }))).not.toContain("Leve por R$ 2,99");
  });
});

describe("ficha do item", () => {
  it("compra feita: o suco mostra de e por; sem a compra, o preço de sempre", () => {
    const a = setPage();
    expect(giftPrice(uva, a.deals, a.lines, a.totals, a.buying)).toBeNull();
    const b = setPage({ lines: [line(burger)] });
    expect(giftPrice(uva, b.deals, b.lines, b.totals, b.buying)).toMatchObject({ price: 1000, promoPrice: 299 });
    expect(giftPrice(fries, b.deals, b.lines, b.totals, b.buying)).toBeNull();
    // já levou o dele, tem cupom valendo ou falta o Pix: não promete
    const c = setPage({ lines: [line(burger), line(uva)] });
    expect(giftPrice(uva, c.deals, c.lines, c.totals, c.buying)).toBeNull();
    const d = setPage({ lines: [line(burger)], coupon });
    expect(giftPrice(uva, d.deals, d.lines, d.totals, d.buying)).toBeNull();
    const e = setPage({ lines: [line(burger)], deals: [deal({ payWith: ["PIX"] })] });
    expect(giftPrice(uva, e.deals, e.lines, e.totals, e.buying)).toBeNull();
    const f = setPage({ lines: [line(burger)], deals: [deal({ payWith: ["PIX"] })], payment: "PIX" });
    expect(giftPrice(uva, f.deals, f.lines, f.totals, f.buying)).toMatchObject({ promoPrice: 299 });
  });
  it("etiqueta com a condição, sem repetir a regra", () => {
    const info = (p: MenuProduct) => text(html(ProductInfo, { product: p, titleId: "t", titleRef: { current: null }, timeText: null, offHours: false, inBag: null }));
    expect(info(burger)).toBe("Clássico R$ 41,00 Leve 1 de Sucos por R$ 2,99");
    expect(info(uva)).toBe("Suco de uva 500 ml R$ 10,00 R$ 2,99 levando 1 de Hambúrgueres");
    expect(info(manga)).toContain("Adicionais são cobrados à parte.");
  });
  it("faixas: a ficha conta a regra", () => {
    setPage({ deals: [tiers()] });
    const info = text(html(ProductInfo, { product: burger, titleId: "t", titleRef: { current: null }, timeText: null, offHours: false, inBag: null }));
    expect(info).toContain("10% OFF levando 2 e 15% OFF levando 3 em Hambúrgueres");
  });
  it("quanto custa pôr mais isto, já com a promoção", () => {
    const p = setPage({ lines: [] });
    const [b, u] = [line(burger), line(uva)];
    expect(addCost(p.deals, [b], [u], 0, {})).toBe(299);
    expect(addCost(p.deals, [b], [line(uva, 2)], 0, {})).toBe(1299);
    expect(addCost(p.deals, [], [u], 0, {})).toBe(1000);
    expect(addCost([deal({ payWith: ["PIX"] })], [b], [u], 0, {})).toBe(1000);
    expect(addCost([deal({ payWith: ["PIX"] })], [b], [u], 0, { payment: "PIX" })).toBe(299);
  });
  it("um toque quando não há escolha obrigatória", () => {
    expect([uva, manga, jarra].map(oneTap)).toEqual([true, true, false]);
    expect(oneTap({ ...uva, asks: [{ key: "Sabor" }] as never })).toBe(false);
  });
  it("o que dá para levar junto conta o item que ainda vai entrar", () => {
    const p = setPage();
    expect(giftStep(p.deals, p.lines, p.totals, p.buying)).toBeNull();
    expect(giftStep(p.deals, [line(burger, 2)], p.totals, p.buying)).toMatchObject({ gift: 2 });
    // o mesmo item com desconto não é "leve junto"
    expect(giftStep([deal({ getSections: [], getKind: "PERCENT", discountValue: 50 })], [line(burger)], p.totals, p.buying)).toBeNull();
  });
});

describe("sacola: compre e leve", () => {
  it("compra feita: os sucos com de e por, para pôr com um toque", () => {
    setPage({ lines: [line(burger)] });
    const h = html(DealHint, { confirm: true });
    expect(text(h)).toContain("Leve 1 de Sucos por R$ 2,99");
    expect(h).toContain('aria-label="Pôr Suco de uva 500 ml na sacola"');
    expect(h).toContain('aria-label="Pôr Suco de manga 500 ml na sacola"');
    expect(h).toContain('aria-label="Escolher Suco da casa"');
    expect(text(h)).toMatch(/Suco de uva 500 ml (de )?R\$ 10,00 (por )?R\$ 2,99/);
  });
  it("só o suco: falta o hambúrguer, sem preço de promoção em lugar nenhum da linha", () => {
    const p = setPage({ lines: [line(uva)] });
    const h = html(DealHint, { confirm: true });
    expect(text(h)).toContain("Falta 1 de Hambúrgueres para levar 1 de Sucos por R$ 2,99");
    expect(h).toContain("Clássico");
    expect(giftMarks(p.deals, p.lines, p.totals).size).toBe(0);
  });
  it("levou: marca no item e o valor certo", () => {
    const p = setPage({ lines: [line(burger), line(uva)] });
    expect([...giftMarks(p.deals, p.lines, p.totals)]).toEqual([["uva", "Sai por R$ 2,99"]]);
    expect(text(html(CartLineRow, { line: p.lines[1], product: uva, onQty: () => undefined, mark: "Sai por R$ 2,99" }))).toContain("Sai por R$ 2,99");
    const h = text(html(DealHint, { confirm: true }));
    expect(h).toBe("Você economiza R$ 7,01 com Suco na promoção");
  });
  it("marca: parte da linha, brinde, porcentagem com teto e adicional à parte", () => {
    const mark = (d: Deal, lines: CartLine[]) => { const p = setPage({ deals: [d], lines }); return [...giftMarks(p.deals, p.lines, p.totals).values()]; };
    expect(mark(deal(), [line(burger), line(uva, 2)])).toEqual(["1 sai por R$ 2,99"]);
    expect(mark(deal({ getKind: "FREE", discountValue: 0 }), [line(burger), line(uva)])).toEqual(["Sai grátis"]);
    expect(mark(deal({ getKind: "PERCENT", discountValue: 50 }), [line(burger), line(uva)])).toEqual(["Sai com 50% OFF"]);
    expect(mark(deal({ getKind: "PERCENT", discountValue: 50, maxOff: 300 }), [line(burger), line(uva)])).toEqual(["Sai com R$ 3 OFF"]);
    expect(mark(deal(), [line(burger), line(manga, 1, { lineTotal: 1200, extras: 200 })])).toEqual(["Sai por R$ 2,99 + adicionais"]);
  });
  it("mais uma compra: confirma o que já economiza e oferece o próximo", () => {
    setPage({ lines: [line(burger, 2), line(uva)] });
    const t = text(html(DealHint, { confirm: true }));
    expect(t).toContain("Você economiza R$ 7,01");
    expect(t).toContain("Leve mais 1 de Sucos por R$ 2,99");
  });
  it("levando mais de um, o preço é de cada um", () => {
    const d = deal({ getQty: 2 });
    setPage({ deals: [d], lines: [line(burger)] });
    expect(text(html(DealHint, {}))).toContain("Leve 2 de Sucos por R$ 2,99 cada");
    setPage({ deals: [d], lines: [line(uva)] });
    expect(text(html(DealHint, {}))).toContain("Falta 1 de Hambúrgueres para levar 2 de Sucos por R$ 2,99 cada");
    expect(dealTag(d, "food", "buy")).toBe("Leve 2 de Sucos por R$ 2,99 cada");
    expect(dealTag(d, "food", "get")).toBe("R$ 2,99 levando 1 de Hambúrgueres");
  });
  it("com cupom valendo não acena", () => {
    setPage({ lines: [line(burger)], coupon });
    expect(html(DealHint, { confirm: true })).toBe("");
    expect(html(GiftBar, {})).toBe("");
  });
  it("todos os que dá para levar aparecem, e não só três", () => {
    const many = [burger, ...["a", "b", "c", "d", "e"].map((x) => item(x, `Suco ${x}`, "Sucos", 1000))];
    const lines = [line(burger)];
    expect(dealPicks(dealHint([deal()], lines)!, many, lines, { kind: "food" })).toHaveLength(5);
  });
  it("com pedido mínimo por alcançar, o preço da promoção só aparece no item que fecha a conta", () => {
    const lines = [line(burger)];
    const hint = dealHint([deal({ minTotal: 5000 })], lines)!;
    expect(hint.missingMoney).toBe(900);
    expect(pickPrice(hint, uva, lines)).toBe(299);
    expect(pickPrice(hint, { ...uva, price: 800 }, lines)).toBe(800);
  });
  it("2º item: quem sai mais barato é o de menor preço, então o preço na foto é o que a conta sobe de verdade", () => {
    const d = deal({ getSections: [], getKind: "PERCENT", discountValue: 50, each: false });
    const cheap = item("cheap", "Simples", "Hambúrgueres", 2800);
    const lines = [line(cheap)];
    const hint = dealHint([d], lines)!;
    // pôr o de R$ 41 deixa o de R$ 28 pela metade: a conta sobe R$ 27, e não R$ 20,50
    expect(pickPrice(hint, burger, lines)).toBe(2700);
    expect(pickPrice(hint, cheap, lines)).toBe(1400);
    // com o mais caro já na sacola, o barato sai pela metade
    expect(pickPrice(dealHint([d], [line(burger)])!, cheap, [line(burger)])).toBe(1400);
  });
  it("teto já gasto: o próximo não aparece com um desconto que não vem", () => {
    const d = deal({ getKind: "PERCENT", discountValue: 50, maxOff: 600 });
    const lines = [line(burger, 2), line(uva)];
    expect(pickPrice(dealHint([d], lines)!, uva, lines)).toBe(900);
  });
  it("na barra de baixo, só quando a compra está feita", () => {
    setPage({ lines: [line(burger)] });
    expect(text(html(GiftBar, {}))).toBe("Leve 1 de Sucos por R$ 2,99");
    setPage({ lines: [line(uva)] });
    expect(html(GiftBar, {})).toBe("");
    setPage({ lines: [line(burger), line(uva)] });
    expect(html(GiftBar, {})).toBe("");
  });
});

const tiers = (o: Partial<Deal> = {}) => deal({ title: "Mais por menos", discountType: "TIERS", discountValue: 0, getSections: [], tiers: [{ by: "QTY", from: 2, kind: "PERCENT", value: 10 }, { by: "QTY", from: 3, kind: "PERCENT", value: 15 }], ...o });
describe("faixas", () => {
  it("a sacola diz quanto falta para a próxima mesmo com uma valendo, com a barra", () => {
    setPage({ deals: [tiers()], lines: [line(burger, 2)] });
    const h = html(DealHint, { confirm: true });
    expect(text(h)).toBe("Você economiza R$ 8,20 com Mais por menos Falta 1 de Hambúrgueres para ganhar 15% OFF");
    expect(h).toContain("width:67%");
    setPage({ deals: [tiers()], lines: [line(burger, 3)] });
    expect(text(html(DealHint, { confirm: true }))).toBe("Você economiza R$ 18,45 com Mais por menos");
  });
  it("por valor também tem barra, na sacola e no cartão", () => {
    const d = tiers({ sections: [], tiers: [{ by: "MONEY", from: 5000, kind: "FIXED", value: 500 }, { by: "MONEY", from: 10000, kind: "FIXED", value: 1500 }] });
    const p = setPage({ deals: [d], lines: [line(burger)] });
    expect(html(DealHint, {})).toContain("width:82%");
    expect(dealProgress(d, p.lines, p.totals, p.buying)).toMatchObject({ state: "missing", bar: 0.82 });
    const two = setPage({ deals: [d], lines: [line(burger, 2)] });
    expect(dealProgress(d, two.lines, two.totals, two.buying)).toMatchObject({ state: "applied", next: "Faltam R$ 18 para ganhar R$ 15 OFF", bar: 0.82 });
    expect(text(html(DealCards, {}))).toContain("Desconto aplicado na sacola Faltam R$ 18 para ganhar R$ 15 OFF");
  });
});

describe("pagar e receber", () => {
  const pix = () => deal({ title: "Pix vale mais", discountType: "PERCENT", discountValue: 5, sections: [], getSections: [], payWith: ["PIX"] });
  it("dica com um toque; escolheu, vira desconto; trocou, volta a dica", () => {
    setPage({ deals: [pix()], lines: [line(burger)] });
    const h = html(DealHint, { confirm: true });
    expect(text(h)).toBe("Pague no Pix e ganhe 5% OFF Usar");
    expect(h).toContain('aria-label="Pagar no Pix"');
    setPage({ deals: [pix()], lines: [line(burger)], payment: "PIX" });
    expect(text(html(DealHint, { confirm: true }))).toBe("Você economiza R$ 2,05 com Pix vale mais");
    setPage({ deals: [pix()], lines: [line(burger)], payment: "CARD" });
    expect(text(html(DealHint, { confirm: true }))).toContain("Pague no Pix");
  });
  it("duas formas servem: a pessoa escolhe no pagamento", () => {
    setPage({ deals: [{ ...pix(), payWith: ["PIX", "CASH"] }], lines: [line(burger)] });
    expect(text(html(DealHint, { confirm: true }))).toBe("Pague no Pix ou dinheiro e ganhe 5% OFF");
  });
  it("retirada: muda o recebimento", () => {
    setPage({ deals: [{ ...pix(), payWith: [], receive: "PICKUP" }], lines: [line(burger)], mode: "DELIVERY" });
    expect(html(DealHint, { confirm: true })).toContain('aria-label="Retirar na loja"');
  });
  it("no botão da forma de pagamento, quanto ela tira", () => {
    const p = setPage({ deals: [pix()], lines: [line(burger)] });
    expect(payPerk("PIX", p.deals, p.lines, p.totals, "PICKUP")).toBe("−R$ 2,05");
    expect(payPerk("CARD", p.deals, p.lines, p.totals, "PICKUP")).toBeNull();
    const c = setPage({ deals: [pix()], lines: [line(burger)], coupon });
    expect(payPerk("PIX", c.deals, c.lines, c.totals, "PICKUP")).toBeNull();
    // promoção sem condição não é mérito do Pix
    const n = setPage({ deals: [{ ...pix(), payWith: [] }], lines: [line(burger)] });
    expect(payPerk("PIX", n.deals, n.lines, n.totals, "PICKUP")).toBeNull();
  });
});

describe("cartão da promoção", () => {
  it("compra feita: leva até o que se ganha", () => {
    const p = setPage({ lines: [line(burger)] });
    expect(dealProgress(p.deals[0], p.lines, p.totals, p.buying)).toMatchObject({ state: "missing", gift: true, have: 1, need: 2 });
    setPage({ lines: [line(uva)] });
    const q = setPage({ lines: [line(uva)] });
    expect(dealProgress(q.deals[0], q.lines, q.totals, q.buying)).toMatchObject({ state: "missing", gift: false, have: 1, need: 2 });
  });
});
