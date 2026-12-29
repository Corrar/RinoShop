/** Sugestões de promoção: motivo verdadeiro, desconto pequeno e nada repetido. */
import { describe, expect, it } from "vitest";
import { dealOf, dealReady } from "@/components/painel/deal-values";
import { DEAL_PLAIN, dealNames, dealRule, dealSaves, parseDeal, type Deal } from "@/lib/deal";
import { countWeeks, medianOf, suggestDeals, weakDay, type DealSuggestion, type SuggestData, type SuggestItem } from "@/lib/deal-suggest";

const item = (id: string, section: string, price: number, over: Partial<SuggestItem> = {}): SuggestItem => ({ id, name: `Item ${id}`, section, price, plain: true, ...over });
const pizzas = [4000, 4500, 4500, 5200].map((p, i) => item(`p${i}`, "Pizzas", p));
const drinks = [600, 800, 1200].map((p, i) => item(`b${i}`, "Bebidas", p));
const deal = (over: Partial<Deal>): Deal =>
  parseDeal({ id: "d", title: "x", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00", sections: [], productIds: [], minQty: 1, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...DEAL_PLAIN, ...over });
const data = (over: Partial<SuggestData> = {}): SuggestData => ({ kind: "food", items: [...drinks, ...pizzas], openDays: [2, 3, 4, 5, 6, 0], fee: 600, week: null, typical: null, deals: [], pix: false, pickup: false, ...over });
const by = (list: DealSuggestion[], key: string) => list.find((s) => s.key === key);
/** a sugestão como promoção, para conferir a conta */
const asDeal = ({ fill }: DealSuggestion) => dealOf(fill);

describe("dia mais fraco", () => {
  const open = [1, 2, 3, 4, 5, 6];
  it("com pedidos suficientes e diferença clara", () => {
    expect(weakDay({ weeks: 8, byDay: [0, 3, 10, 9, 12, 16, 10] }, open)).toEqual({ day: 1, count: 3, others: 11, weeks: 8 });
  });
  it("poucos pedidos, poucas semanas ou dias parecidos: não diz nada", () => {
    expect(weakDay({ weeks: 8, byDay: [0, 1, 3, 3, 4, 4, 4] }, open)).toBeNull();
    expect(weakDay({ weeks: 3, byDay: [0, 3, 10, 9, 12, 16, 10] }, open)).toBeNull();
    expect(weakDay({ weeks: 8, byDay: [0, 9, 10, 9, 12, 13, 10] }, open)).toBeNull();
    expect(weakDay(null, open)).toBeNull();
  });
  it("dia em que a loja fecha não conta como fraco", () => {
    expect(weakDay({ weeks: 8, byDay: [0, 0, 10, 9, 12, 16, 10] }, [2, 3, 4, 5, 6])).toBeNull();
  });
});

describe("contagem por dia", () => {
  const at = (day: string) => ({ day, subtotal: 1000 });
  it("só semanas inteiras, sem contar hoje, desde o primeiro pedido", () => {
    // 2027-02-08 é segunda; o primeiro pedido foi há 15 dias: 2 semanas inteiras
    const r = countWeeks([at("2027-01-24"), at("2027-01-25"), at("2027-02-07"), at("2027-02-08"), at("2027-02-20")], "2027-02-08");
    expect(r?.weeks).toBe(2);
    expect(r?.byDay).toEqual([1, 1, 0, 0, 0, 0, 0]);
  });
  it("menos de uma semana ou nenhum pedido: null", () => {
    expect(countWeeks([at("2027-02-05")], "2027-02-08")).toBeNull();
    expect(countWeeks([], "2027-02-08")).toBeNull();
  });
  it("o pedido típico é o do meio e só existe com 10 pedidos", () => {
    expect(medianOf([1, 2, 3])).toBeNull();
    expect(medianOf([10, 20, 30, 40, 50, 60, 70, 80, 90, 9000])).toBe(60);
  });
});

describe("sugestões", () => {
  it("com dados: a do dia fraco vem primeiro, com os números de verdade e até 15% do pedido", () => {
    const list = suggestDeals(data({ week: { weeks: 8, byDay: [14, 0, 3, 10, 11, 16, 15] }, typical: 5200 }));
    expect(list.map((s) => s.key)).toEqual(["dia", "secao", "entrega", "segundo"]);
    const [weak] = list;
    expect(weak.key).toBe("dia");
    expect(weak.reason).toBe("Em 8 semanas, 3 pedidos na terça. Nos outros dias, média de 13.");
    expect(weak.fill).toMatchObject({ when: "WEEK", days: [2], scope: "ALL", type: "FIXED", value: "8,00", minTotal: "55,00", minQty: 1 });
    expect(weak.rule).toBe("R$ 8 OFF em pedidos a partir de R$ 55");
    // cada uma num dia
    expect(new Set(list.map((s) => s.fill.days[0])).size).toBe(4);
  });

  it("sem dados: usa o cardápio e não fala em pedidos", () => {
    const list = suggestDeals(data());
    expect(list.map((s) => s.key)).toEqual(["secao", "entrega", "segundo", "item"]);
    expect(list.map((s) => s.reason).join(" ")).not.toMatch(/pedidos?\b.*(teve|média)|vend|semana/i);
    expect(by(list, "secao")!.fill).toMatchObject({ scope: "SECTIONS", sections: ["Pizzas"], minQty: 2, type: "FIXED", value: "10,00" });
    expect(by(list, "secao")!.reason).toBe("São 4 itens para o cliente escolher.");
    expect(by(list, "entrega")!.fill).toMatchObject({ type: "DELIVERY", value: "", minTotal: "40,00", scope: "ALL" });
    expect(by(list, "entrega")!.reason).toBe("Sua entrega custa R$ 6: 15% de um pedido de R$ 40.");
  });

  it("nenhuma dá mais que uns 15%, e o texto é o da regra que o formulário vai montar", () => {
    for (const s of suggestDeals(data())) {
      const d = asDeal(s);
      expect(s.rule).toBe(dealRule(d, "food"));
      if (d.discountType === "DELIVERY") continue;
      const i = s.fill.scope === "ITEMS" ? pizzas.concat(drinks).find((x) => x.id === s.fill.productIds[0])! : s.fill.sections[0] === "Bebidas" ? drinks[1] : pizzas[2];
      const qty = d.discountType === "BUY" ? d.minQty + d.getQty : d.minQty;
      const bag = [{ productId: i.id, section: i.section, qty, lineTotal: i.price * qty }];
      expect(dealSaves(d, bag)).toBeGreaterThan(0);
      expect(dealSaves(d, bag) / bag[0].lineTotal).toBeLessThanOrEqual(0.15);
    }
  });

  it("todos com o mesmo preço e sem escolha paga: 2 por um valor redondo", () => {
    const list = suggestDeals(data({ items: [1, 2, 3].map((n) => item(`x${n}`, "Lanches", 2500)) }));
    expect(by(list, "secao")!.fill).toMatchObject({ type: "PRICE", minQty: 2, value: "45,00" });
    const sizes = suggestDeals(data({ items: [1, 2, 3].map((n) => item(`x${n}`, "Lanches", 2500, { plain: false })) }));
    expect(by(sizes, "secao")!.fill.type).toBe("FIXED");
    // tamanho muda o preço: não dá para prometer preço fechado
    expect(by(sizes, "item")).toBeUndefined();
  });

  it("só dias em que a loja abre; fechada todos os dias ou sem item com preço: nada", () => {
    for (const s of suggestDeals(data({ openDays: [5, 6] }))) expect([5, 6]).toContain(s.fill.days[0]);
    expect(suggestDeals(data({ openDays: [] }))).toEqual([]);
    expect(suggestDeals(data({ items: [] }))).toEqual([]);
    expect(suggestDeals(data({ items: [item("g", "Pizzas", 0)] }))).toEqual([]);
  });

  it("não repete o que a loja já tem", () => {
    const week = { weeks: 8, byDay: [14, 0, 3, 10, 11, 16, 15] };
    const list = suggestDeals(data({ week, typical: 5200, deals: [deal({ days: [2], sections: ["pizzas "] }), deal({ days: [3], discountType: "DELIVERY", discountValue: 0 })] }));
    expect(by(list, "dia")).toBeUndefined();
    expect(by(list, "entrega")).toBeUndefined();
    expect(by(list, "secao")!.fill.sections).toEqual(["Bebidas"]);
    for (const s of list) expect([2, 3]).not.toContain(s.fill.days[0]);
  });

  it("sem entrega cobrada, ou com a taxa grande perto do que a loja vende: sem entrega grátis", () => {
    expect(by(suggestDeals(data({ fee: null })), "entrega")).toBeUndefined();
    expect(by(suggestDeals(data({ fee: 2000, items: drinks })), "entrega")).toBeUndefined();
  });

  it("serviço: % na seção, sem pedir dois, e deslocamento no lugar de entrega", () => {
    const cuts = [4000, 5000, 6000].map((p, i) => item(`c${i}`, "Cortes", p));
    const list = suggestDeals(data({ kind: "service", items: cuts }));
    expect(by(list, "secao")!.fill).toMatchObject({ type: "PERCENT", value: "10", minQty: 1 });
    expect(by(list, "entrega")!).toMatchObject({ rule: "Deslocamento grátis em pedidos a partir de R$ 40", reason: "Seu deslocamento custa R$ 6: 15% de um pedido de R$ 40." });
  });

  it("item caro: não pede para levar dois", () => {
    const tvs = [90000, 120000, 150000].map((p, i) => item(`t${i}`, "Eletrônicos", p));
    expect(by(suggestDeals(data({ kind: "retail", items: tvs, fee: null })), "secao")!.fill).toMatchObject({ type: "PERCENT", value: "10", minQty: 1 });
  });

  it("nome comprido cabe no campo", () => {
    const long = "Combo da casa com batata grande, refrigerante de dois litros e sobremesa";
    const list = suggestDeals(data({ items: [item("l", "", 5000, { name: long })], fee: null }));
    expect(list[0].key).toBe("item");
    expect(list[0].title.length).toBeLessThanOrEqual(60);
    expect(list[0].fill.title).toBe(list[0].title);
  });

  it("com todos os dias já com promoção, vai para o dia com menos", () => {
    const list = suggestDeals(data({ deals: [deal({ days: [2, 3, 4, 5, 6, 0], sections: ["Doces"] }), deal({ days: [2, 3, 4], sections: ["Doces"] })] }));
    expect(list.map((s) => s.fill.days[0]).slice(0, 3)).toEqual([5, 6, 0]);
  });
});

describe("prato e bebida", () => {
  const juice = (id: string, name: string, section: string, price = 1000) => item(id, section, price, { name });
  const juices = [juice("j1", "Suco de uva 500 ml", "Sucos"), juice("j2", "Suco de laranja 500ml", "Naturais"), juice("j3", "Suco de uva 1 litro", "Sucos", 1800)];
  const burgers = [3700, 3900, 4100, 4100].map((p, i) => item(`h${i}`, "Hambúrgueres", p, { name: `Hambúrguer ${i}` }));
  const shop = [...burgers, ...juices, juice("c1", "Cerveja lata", "Bebidas", 1000), juice("c2", "Cerveja escura", "Bebidas", 1000), juice("c3", "Vinho em copo", "Bebidas", 1000)];
  const names = dealNames(shop);

  it("junta as bebidas do mesmo preço em qualquer seção, sem álcool, e o motivo é a conta", () => {
    const list = suggestDeals(data({ items: shop }));
    const s = by(list, "junto")!;
    expect(list[0]).toBe(s);
    expect(s.fill).toMatchObject({ scope: "SECTIONS", sections: ["Hambúrgueres"], type: "BUY", value: "6,90", minQty: 1, each: true, getScope: "ITEMS", getProductIds: ["j1", "j2"], getQty: 1, getKind: "PRICE" });
    expect(s.title).toBe("Terça com suco 500 ml a R$ 6,90");
    expect(s.rule).toBe("Compre 1 de Hambúrgueres e leve 1 suco 500 ml por R$ 6,90");
    expect(s.rule).toBe(dealRule(asDeal(s), "food", names));
    expect(s.reason).toBe("Custa R$ 10 hoje. Você dá R$ 3,10 de desconto e ainda vende a bebida.");
    expect(dealReady(s.fill)).toBe(true);
    const bag = [{ productId: "h0", section: "Hambúrgueres", qty: 1, lineTotal: 3700 }, { productId: "j2", section: "Naturais", qty: 1, lineTotal: 1000 }];
    expect(dealSaves(asDeal(s), bag)).toBe(310);
  });
  it("o cliente paga boa parte da bebida, em qualquer preço", () => {
    for (let price = 400; price <= 1500; price += 50) {
      const s = by(suggestDeals(data({ items: [...burgers, juice("x", "Suco de caju", "Sucos", price)] })), "junto")!;
      const paid = price - dealSaves(asDeal(s), [{ productId: "h0", section: "Hambúrgueres", qty: 1, lineTotal: 3700 }, { productId: "x", section: "Sucos", qty: 1, lineTotal: price }]);
      expect(paid / price).toBeGreaterThanOrEqual(0.6);
      expect(paid / price).toBeLessThanOrEqual(0.8);
    }
  });
  it("sem bebida que sirva, com bebida cara ou já com uma dessas: não sugere", () => {
    expect(by(suggestDeals(data({ items: burgers })), "junto")).toBeUndefined();
    expect(by(suggestDeals(data({ items: [...burgers, juice("x", "Suco da casa", "Sucos", 3000)] })), "junto")).toBeUndefined();
    expect(by(suggestDeals(data({ items: [...burgers, { ...juices[0], plain: false }] })), "junto")).toBeUndefined();
    expect(by(suggestDeals(data({ items: shop, deals: [deal({ discountType: "BUY", discountValue: 299, getProductIds: ["j1"] })] })), "junto")).toBeUndefined();
  });
  it("serviço: corte e barba na mesma visita", () => {
    const cuts = [item("c", "Cabelo", 4000, { name: "Corte masculino" }), item("k", "Cabelo", 6500, { name: "Corte e barba" }), item("b", "Barba", 3000, { name: "Barba" })];
    const s = by(suggestDeals(data({ kind: "service", items: cuts })), "junto")!;
    expect(s.fill).toMatchObject({ scope: "ITEMS", productIds: ["c"], getProductIds: ["b"], value: "20,00" });
    expect(s.title).toBe("Terça com barba a R$ 20");
    expect(s.reason).toBe("Custa R$ 30 hoje. Você dá R$ 10 de desconto e faz dois serviços na mesma visita.");
  });
  it("loja de produto não junta bebida", () => {
    expect(by(suggestDeals(data({ kind: "retail", items: shop })), "junto")).toBeUndefined();
  });
});

describe("segundo item, Pix e retirada", () => {
  const shirts = [5000, 6000, 7000].map((p, i) => item(`m${i}`, "Camisetas", p));
  const pants = [9000, 9500].map((p, i) => item(`k${i}`, "Calças", p));
  it("moda: o segundo com 30% OFF, e nunca mais que 15% dos dois", () => {
    const list = suggestDeals(data({ kind: "fashion", items: [...shirts, ...pants], fee: null }));
    const s = by(list, "segundo")!;
    expect(s.fill).toMatchObject({ scope: "SECTIONS", sections: ["Camisetas"], type: "BUY", getScope: "SAME", getKind: "PERCENT", value: "30", minQty: 1, getQty: 1, each: true });
    expect(s.rule).toBe("2º item com 30% OFF em Camisetas");
    expect(by(list, "secao")).toBeUndefined();
    const bag = [{ productId: "m0", section: "Camisetas", qty: 1, lineTotal: 5000 }, { productId: "m2", section: "Camisetas", qty: 1, lineTotal: 7000 }];
    expect(dealSaves(asDeal(s), bag)).toBe(1500);
  });
  it("Pix: só se a loja recebe no Pix e de outra forma; item caro tem teto", () => {
    const only = { items: [item("l", "", 5000)], fee: null };
    expect(by(suggestDeals(data(only)), "pix")).toBeUndefined();
    const s = by(suggestDeals(data({ ...only, pix: true })), "pix")!;
    expect(s).toMatchObject({ rule: "5% OFF no Pix", fill: { scope: "ALL", type: "PERCENT", value: "5", payWith: ["PIX"], maxOff: "" } });
    expect(by(suggestDeals(data({ fee: null, pix: true, kind: "retail", items: [item("t", "TV", 150000)] })), "pix")!.fill.maxOff).toBe("20,00");
    expect(by(suggestDeals(data({ ...only, pix: true, deals: [deal({ payWith: ["PIX"] })] })), "pix")).toBeUndefined();
  });
  it("retirada: só quando a loja entrega de graça e também deixa retirar", () => {
    const s = by(suggestDeals(data({ fee: null, pickup: true })), "retirada")!;
    expect(s).toMatchObject({ rule: "5% OFF na retirada", fill: { receive: "PICKUP", type: "PERCENT", value: "5" } });
    expect(by(suggestDeals(data({ fee: 600, pickup: true })), "retirada")).toBeUndefined();
    expect(by(suggestDeals(data({ fee: null, pickup: true, kind: "service" })), "retirada")).toBeUndefined();
  });
  it("toda ideia abre pronta para publicar, sem travessão", () => {
    for (const kind of ["food", "fashion", "retail", "service"] as const)
      for (const s of suggestDeals(data({ kind, pix: true, pickup: true, fee: null }))) {
        expect(dealReady(s.fill)).toBe(true);
        expect(s.title + s.rule + s.reason).not.toMatch(/[—–]|undefined|NaN/);
      }
  });
});
