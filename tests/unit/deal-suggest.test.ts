/** Sugestões de promoção: motivo verdadeiro, desconto pequeno e nada repetido. */
import { describe, expect, it } from "vitest";
import { dealRule, dealSaves, parseDeal, type Deal } from "@/lib/deal";
import { countWeeks, medianOf, suggestDeals, weakDay, type DealSuggestion, type SuggestData, type SuggestItem } from "@/lib/deal-suggest";
import { parseMoney } from "@/lib/format";

const item = (id: string, section: string, price: number, over: Partial<SuggestItem> = {}): SuggestItem => ({ id, name: `Item ${id}`, section, price, plain: true, ...over });
const pizzas = [4000, 4500, 4500, 5200].map((p, i) => item(`p${i}`, "Pizzas", p));
const drinks = [600, 800, 1200].map((p, i) => item(`b${i}`, "Bebidas", p));
const deal = (over: Partial<Deal>): Deal =>
  parseDeal({ id: "d", title: "x", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00", sections: [], productIds: [], minQty: 1, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...over });
const data = (over: Partial<SuggestData> = {}): SuggestData => ({ kind: "food", items: [...drinks, ...pizzas], openDays: [2, 3, 4, 5, 6, 0], fee: 600, week: null, typical: null, deals: [], ...over });
const by = (list: DealSuggestion[], key: string) => list.find((s) => s.key === key);
/** a sugestão como promoção, para conferir a conta */
const asDeal = ({ fill: f }: DealSuggestion) =>
  deal({ days: f.days, sections: f.sections, productIds: f.productIds, minQty: f.minQty, discountType: f.type, discountValue: f.type === "PERCENT" ? Number(f.value) : parseMoney(f.value), payQty: f.type === "PAY" ? f.payQty : null, minTotal: parseMoney(f.minTotal) });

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
    expect(list).toHaveLength(3);
    const [weak] = list;
    expect(weak.key).toBe("dia");
    expect(weak.reason).toBe("Em 8 semanas, 3 pedidos na terça. Nos outros dias, média de 13.");
    expect(weak.fill).toMatchObject({ when: "WEEK", days: [2], scope: "ALL", type: "FIXED", value: "8,00", minTotal: "55,00", minQty: 1 });
    expect(weak.rule).toBe("R$ 8 OFF em pedidos a partir de R$ 55");
    // cada uma num dia
    expect(new Set(list.map((s) => s.fill.days[0])).size).toBe(3);
  });

  it("sem dados: usa o cardápio e não fala em pedidos", () => {
    const list = suggestDeals(data());
    expect(list.map((s) => s.key)).toEqual(["secao", "entrega", "item"]);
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
      const i = s.fill.scope === "ITEMS" ? pizzas.concat(drinks).find((x) => x.id === s.fill.productIds[0])! : pizzas[2];
      const bag = [{ productId: i.id, section: i.section, qty: d.minQty, lineTotal: i.price * d.minQty }];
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
});
