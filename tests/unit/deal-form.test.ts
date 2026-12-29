/** Promoção do dia no painel: o formulário vira a regra certa, com os limites e os textos que a loja lê. */
import { describe, expect, it } from "vitest";
import { DEAL_PLAIN, dealRule, type Deal } from "@/lib/deal";
import { dealClosed, dealDelivery, dealExample, dealSchema, dealState, dealWarning, joining, type DealItem } from "@/components/painel/deal-utils";
import { followRenamedSections } from "@/lib/menu-order";

const TODAY = "2026-12-28"; // segunda
const form = (over: Record<string, string> = {}) => ({
  id: "", title: "Segunda em dobro", description: "", imageUrl: "",
  when: "WEEK", days: "1", day: "", timed: "", from: "18:00", to: "20:00",
  scope: "SECTIONS", sections: '["Pizza"]', productIds: "[]",
  minQty: "2", each: "", discountType: "FIXED", discountValue: "5,00", ...over,
});
const read = (over: Record<string, string> = {}) => dealSchema(TODAY).safeParse(form(over));
/** campos com erro */
const wrong = (over: Record<string, string>) => {
  const r = read(over);
  return r.success ? [] : [...new Set(r.error.issues.map((i) => String(i.path[0])))];
};

describe("formulário da promoção", () => {
  it("toda segunda, leve 2 de Pizza e ganhe R$ 5", () => {
    const r = read();
    expect(r.success && r.data).toEqual({
      title: "Segunda em dobro", description: "", imageUrl: null,
      days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00",
      sections: ["Pizza"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...DEAL_PLAIN,
    });
  });

  it("só guarda o que está escolhido na tela", () => {
    const r = read({ when: "DAY", day: TODAY, scope: "ALL", productIds: '["p1"]', minQty: "1", discountType: "PERCENT", discountValue: "20", each: "1", timed: "1" });
    expect(r.success && r.data).toMatchObject({ days: [], startDay: TODAY, endDay: TODAY, sections: [], productIds: [], each: false, discountType: "PERCENT", discountValue: 20, from: "18:00", to: "20:00" });
    const items = read({ scope: "ITEMS", productIds: '["p1","p1","p2"]' });
    expect(items.success && items.data).toMatchObject({ sections: [], productIds: ["p1", "p2"] });
    const each = read({ each: "1" });
    expect(each.success && each.data.each).toBe(true);
  });

  it("nome e observação têm limite", () => {
    expect(wrong({ title: " " })).toEqual(["title"]);
    expect(wrong({ title: "a".repeat(60) })).toEqual([]);
    expect(wrong({ title: "a".repeat(61) })).toEqual(["title"]);
    expect(wrong({ description: "a".repeat(200) })).toEqual([]);
    expect(wrong({ description: "a".repeat(201) })).toEqual(["description"]);
  });

  it("dias: pelo menos um, e o dia único não pode ter passado nem ser inventado", () => {
    expect(wrong({ days: "" })).toEqual(["days"]);
    expect(wrong({ days: "7,x" })).toEqual(["days"]);
    const all = read({ days: "0,6,1,1" });
    expect(all.success && all.data.days).toEqual([0, 1, 6]);
    for (const day of ["", "2026-12-27", "2027-02-31", "2027-13-01", "amanhã"]) expect(wrong({ when: "DAY", day }), day).toEqual(["day"]);
    expect(wrong({ when: "DAY", day: "2026-12-29" })).toEqual([]);
  });

  it("horário: começo e fim de verdade, e pode passar da meia-noite", () => {
    expect(wrong({ timed: "1", from: "18:00", to: "18:00" })).toEqual(["from"]);
    expect(wrong({ timed: "1", from: "", to: "20:00" })).toEqual(["from"]);
    expect(wrong({ timed: "1", from: "22:00", to: "02:00" })).toEqual([]);
    // desligado: o que ficou nos campos não vale
    expect(wrong({ timed: "", from: "", to: "" })).toEqual([]);
  });

  it("o que participa: seção ou item escolhido", () => {
    expect(wrong({ sections: "[]" })).toEqual(["sections"]);
    expect(wrong({ sections: "estragado" })).toEqual(["sections"]);
    expect(wrong({ scope: "ITEMS", productIds: "[]" })).toEqual(["productIds"]);
    expect(wrong({ scope: "OUTRO" })).toEqual(["scope"]);
  });

  it("quantidade de 1 a 20", () => {
    for (const minQty of ["0", "21", "1,5", "", "-1"]) expect(wrong({ minQty }), minQty).toEqual(["minQty"]);
    for (const minQty of ["1", "20"]) expect(wrong({ minQty }), minQty).toEqual([]);
  });

  it("desconto: % de 1 a 100, reais acima de zero", () => {
    for (const discountValue of ["0", "101", "", "dez", "10,5"]) expect(wrong({ discountType: "PERCENT", discountValue }), discountValue).toEqual(["discountValue"]);
    for (const discountValue of ["1", "100", "15%"]) expect(wrong({ discountType: "PERCENT", discountValue }), discountValue).toEqual([]);
    for (const discountValue of ["0", "", "-5", "abc", "99999999999"]) expect(wrong({ discountValue }), discountValue).toEqual(["discountValue"]);
    expect(wrong({ discountType: "FREE_DELIVERY" })).toContain("discountType");
  });

  it("leve N, pague M: paga menos do que leva, e o que ficou no campo do desconto não vale", () => {
    const r = read({ discountType: "PAY", minQty: "3", payQty: "2", discountValue: "abc", each: "1" });
    expect(r.success && r.data).toMatchObject({ discountType: "PAY", minQty: 3, payQty: 2, discountValue: 0, each: false });
    for (const payQty of ["0", "3", "4", "", "x"]) expect(wrong({ discountType: "PAY", minQty: "3", payQty }), payQty).toEqual(["payQty"]);
    expect(wrong({ discountType: "PAY", minQty: "1", payQty: "1" })).toEqual(["minQty"]);
  });

  it("N por R$ X e entrega grátis", () => {
    const r = read({ discountType: "PRICE", discountValue: "70,00", payQty: "1", each: "1" });
    expect(r.success && r.data).toMatchObject({ discountType: "PRICE", minQty: 2, payQty: null, discountValue: 7000, each: false });
    for (const discountValue of ["", "0", "-1", "abc", "99999999999"]) expect(wrong({ discountType: "PRICE", discountValue }), discountValue).toEqual(["discountValue"]);
    const d = read({ discountType: "DELIVERY", minQty: "1", scope: "ALL", discountValue: "" });
    expect(d.success && d.data).toMatchObject({ discountType: "DELIVERY", discountValue: 0, payQty: null });
  });

  it("sem escolha nenhuma: diz tudo o que falta de uma vez", () => {
    expect(wrong({ scope: "", discountType: "", minQty: "0", days: "" }).sort()).toEqual(["days", "discountType", "minQty", "scope"]);
    // nenhum tipo marcado: o campo nem vai no envio
    const r = dealSchema(TODAY).safeParse({ ...form({ days: "" }), discountType: undefined });
    expect(r.success ? [] : r.error.issues.map((i) => i.path[0])).toEqual(["days", "discountType"]);
  });

  it("pedido mínimo: opcional, em reais, em qualquer tipo", () => {
    const r = read({ minTotal: "50,00" });
    expect(r.success && r.data.minTotal).toBe(5000);
    for (const minTotal of ["", " ", "0", "0,00"]) {
      const z = read({ minTotal });
      expect(z.success && z.data.minTotal, minTotal).toBe(0);
    }
    for (const minTotal of ["abc", "-5", "99999999999"]) expect(wrong({ minTotal }), minTotal).toEqual(["minTotal"]);
  });

  it("foto só do nosso envio", () => {
    expect(wrong({ imageUrl: "https://exemplo.com/arte.png" })).toEqual(["imageUrl"]);
    expect(wrong({ imageUrl: "/api/uploads/11111111-2222-3333-4444-555555555555.webp" })).toEqual([]);
  });
});

const deal = (o: Partial<Deal> = {}): Deal => ({
  id: "d1", title: "Leve dois", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: ["Pizza"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...DEAL_PLAIN, ...o,
});
const at = (s: string) => new Date(`${s}-03:00`);
const state = (o: Partial<Deal>, when: string, active = true) => dealState(deal(o), active, at(when));

describe("situação na lista", () => {
  it("no ar, volta, começa, pausada e terminou", () => {
    expect(state({}, "2026-12-28T12:00:00")).toEqual({ key: "LIVE", label: "No ar hoje" });
    expect(state({}, "2026-12-29T12:00:00")).toEqual({ key: "NEXT", label: "Volta segunda-feira 04/01" });
    expect(state({}, "2026-12-27T12:00:00")).toEqual({ key: "NEXT", label: "Volta amanhã" });
    expect(state({ from: "18:00", to: "20:00" }, "2026-12-28T12:00:00")).toEqual({ key: "NEXT", label: "Hoje às 18:00" });
    expect(state({ from: "18:00", to: "20:00" }, "2026-12-28T19:00:00")).toEqual({ key: "LIVE", label: "No ar até 20:00" });
    const once = { days: [], startDay: "2027-01-02", endDay: "2027-01-02" };
    expect(state(once, "2026-12-28T12:00:00")).toEqual({ key: "NEXT", label: "Começa sábado 02/01" });
    expect(state(once, "2027-01-03T12:00:00")).toEqual({ key: "OVER", label: "Terminou" });
    expect(state({}, "2026-12-28T12:00:00", false)).toEqual({ key: "PAUSED", label: "Pausada" });
    // vale hoje, mas a loja não abre mais: não diz "No ar"
    expect(dealState(deal(), true, at("2026-12-28T12:00:00"), undefined, '{"1":[],"2":[["11:00","14:00"]]}')).toEqual({ key: "NEXT", label: "Loja fechada agora" });
    expect(dealState(deal(), true, at("2026-12-28T10:00:00"), undefined, '{"1":[["11:00","14:00"]]}').key).toBe("LIVE");
    // terminou vence pausada: ligar não adianta, tem que mudar o dia
    expect(state(once, "2027-01-03T12:00:00", false).key).toBe("OVER");
  });
});

/** money() usa espaço que não quebra */
const plain = (s: string | null) => s && s.replace(/\u00a0/g, " ");
const items: DealItem[] = [
  { id: "p1", name: "Pizza calabresa", section: "Pizza", price: 4500 },
  { id: "p2", name: "Pizza portuguesa", section: "pizza ", price: 5000 },
  { id: "p3", name: "Refrigerante lata", section: "Bebidas", price: 400 },
];

describe("resumo do formulário", () => {
  it("quem participa", () => {
    expect(joining(deal(), items).map((i) => i.id)).toEqual(["p1", "p2"]);
    expect(joining(deal({ sections: ["Massas"] }), items)).toEqual([]);
    expect(joining(deal({ sections: [] }), items)).toHaveLength(3);
  });

  it("exemplo de conta com um item de verdade", () => {
    expect(dealRule(deal())).toBe("Leve 2 de Pizza e ganhe R$ 5 OFF");
    expect(plain(dealExample(deal({ sections: [], productIds: ["p1"] }), items))).toBe("2x Pizza calabresa: de R$ 90,00 por R$ 85,00");
    expect(plain(dealExample(deal({ sections: [], productIds: ["p1"], minQty: 1, discountType: "PERCENT", discountValue: 10 }), items))).toBe("1x Pizza calabresa: de R$ 45,00 por R$ 40,50");
    expect(dealExample(deal({ sections: ["Massas"] }), items)).toBeNull();
    expect(dealExample(deal({ discountValue: 0 }), items)).toBeNull();
    // por quilo: "2" não diz quanto pesa
    expect(dealExample(deal(), items.map((i) => ({ ...i, loose: true })))).toBeNull();
  });

  it("avisa quando o desconto passa do item mais barato, sem travar", () => {
    expect(dealWarning(deal(), items)).toBeNull();
    expect(plain(dealWarning(deal({ sections: [] }), items))).toBe("O desconto é maior que o preço do item mais barato (Refrigerante lata, R$ 4,00).");
    expect(plain(dealWarning(deal({ discountType: "PERCENT", discountValue: 100 }), items))).toBe("Com 100%, os itens da promoção saem de graça.");
    expect(dealWarning(deal({ discountType: "PERCENT", discountValue: 50 }), items)).toBeNull();
  });
});

describe("resumo dos tipos novos", () => {
  const pay = (o: Partial<Deal> = {}) => deal({ discountType: "PAY", minQty: 3, payQty: 2, discountValue: 0, ...o });
  const price = (o: Partial<Deal> = {}) => deal({ discountType: "PRICE", discountValue: 8000, ...o });
  const free = (o: Partial<Deal> = {}) => deal({ discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [], ...o });

  it("exemplo", () => {
    expect(plain(dealExample(pay(), items))).toBe("3x Pizza portuguesa: de R$ 150,00 por R$ 100,00");
    expect(plain(dealExample(price(), items))).toBe("2x Pizza portuguesa: de R$ 100,00 por R$ 80,00");
    // o do meio não muda de preço, o mais caro sim
    const three = [...items, { id: "p4", name: "Pizza doce", section: "Pizza", price: 6000 }];
    expect(plain(dealExample(price({ discountValue: 11000 }), three))).toBe("2x Pizza doce: de R$ 120,00 por R$ 110,00");
    expect(dealExample(price({ discountValue: 12000 }), items)).toBeNull();
    // com pedido mínimo o exemplo leva itens suficientes
    expect(plain(dealExample(deal({ minTotal: 12000 }), items))).toBe("3x Pizza portuguesa: de R$ 150,00 por R$ 145,00");
    expect(dealExample(free(), items)).toBeNull();
    expect(plain(dealExample(free({ minTotal: 9500 }), items, { fee: 700 }))).toBe("Pedido de R$ 95,00: a entrega de R$ 7,00 sai de graça");
    expect(plain(dealExample(free(), items, { fee: 700 }))).toBe("A entrega de R$ 7,00 sai de graça");
  });

  it("preço especial que não dá desconto, ou que dá demais", () => {
    expect(dealWarning(price(), items)).toBeNull();
    expect(plain(dealWarning(price({ discountValue: 10000 }), items))).toBe("Com esse preço ninguém ganha desconto: 2x Pizza portuguesa, o item mais caro, já custa R$ 100,00.");
    expect(plain(dealWarning(price({ minQty: 1, discountValue: 5000 }), items))).toBe("Com esse preço ninguém ganha desconto: Pizza portuguesa, o item mais caro, já custa R$ 50,00.");
    expect(plain(dealWarning(price({ discountValue: 9500 }), items))).toBe("Nem todo item ganha desconto: 2x Pizza calabresa já custa R$ 90,00.");
    expect(plain(dealWarning(price({ discountValue: 3000 }), items))).toBe("2x Pizza portuguesa sai por menos da metade: de R$ 100,00 por R$ 30,00.");
  });

  it("preço especial: avisa quando o tamanho grande também sai por ele", () => {
    const sized = [{ id: "p1", name: "Pizza", section: "Pizza", price: 3000, top: 5200 }, { id: "p2", name: "Calzone", section: "Pizza", price: 3200 }];
    expect(plain(dealWarning(price({ minQty: 1, discountValue: 2900 }), sized))).toBe("O preço vale para qualquer escolha do item: Pizza, que vai até R$ 52,00, também sai por R$ 29,00.");
    expect(plain(dealWarning(price({ minQty: 2, discountValue: 5000 }), sized))).toBe("O preço vale para qualquer escolha do item: 2x Pizza, que vai até R$ 104,00, também sai por R$ 50,00.");
    // o grande ainda ganha desconto: não é "ninguém ganha"
    expect(plain(dealWarning(price({ minQty: 1, discountValue: 4000 }), sized))).toMatch(/^O preço vale para qualquer escolha/);
  });

  it("leve e pague: avisa quando sai quase tudo de graça", () => {
    expect(dealWarning(pay(), items)).toBeNull();
    expect(dealWarning(pay({ minQty: 2, payQty: 1 }), items)).toBeNull();
    expect(dealWarning(pay({ minQty: 5, payQty: 2 }), items)).toBe("De cada 5 itens, 3 saem de graça. Confira se é isso mesmo.");
  });

  it("por peso não entra em leve e pague nem em preço especial", () => {
    const kilo = [{ id: "k1", name: "Bolo", section: "Pizza", price: 6000, loose: true }];
    expect(joining(pay(), kilo)).toEqual([]);
    expect(joining(deal(), kilo)).toHaveLength(1);
    expect(dealWarning(pay(), kilo)).toBe("Itens vendidos por peso ou medida não entram nesse tipo de promoção.");
    expect(dealWarning(price(), [...items, ...kilo])).toBeNull();
  });

  it("entrega grátis em loja sem taxa para tirar", () => {
    expect(dealWarning(free(), items)).toBeNull();
    expect(dealWarning(free(), items, { idle: "sem-entrega" })).toBe("Sua loja não faz entrega. Ninguém vai aproveitar essa promoção.");
    expect(dealWarning(free(), items, { idle: "gratis" })).toBe("Sua entrega já é grátis. Ninguém vai aproveitar essa promoção.");
    expect(dealWarning(free(), items, { idle: "a-combinar" })).toBe("Sua taxa de entrega é combinada com o cliente. Cadastre a taxa para a promoção valer.");
    expect(dealWarning(deal(), items, { idle: "gratis" })).toBeNull();
  });
});

describe("dia em que a loja não abre", () => {
  const hours = JSON.stringify({ "0": [], "1": [], "2": [["11:00", "14:00"]], "3": [["11:00", "14:00"]], "4": [["11:00", "14:00"]], "5": [["18:00", "02:00"]], "6": [["18:00", "23:00"]] });
  const closed = (o: Partial<Deal>, h: string | null = hours) => dealClosed(deal(o), h);
  it("diz qual dia, e se sobra algum para a promoção valer", () => {
    expect(closed({ days: [1] })).toEqual({ text: "Sua loja não abre às segundas. Nesse dia a promoção não aparece.", all: true });
    expect(closed({ days: [0, 1, 2] })).toEqual({ text: "Sua loja não abre às segundas e aos domingos. Nesses dias a promoção não aparece.", all: false });
    expect(closed({ days: [], startDay: "2026-12-28", endDay: "2026-12-28" })).toEqual({ text: "Sua loja não abre nesse dia. A promoção não vai aparecer.", all: true });
  });
  it("não acusa nada quando a loja abre, ou não informou o horário", () => {
    expect(closed({ days: [2, 5] })).toBeNull();
    expect(closed({ days: [], startDay: "2026-12-29", endDay: "2026-12-29" })).toBeNull();
    for (const h of [null, "", "{}"]) expect(closed({ days: [1] }, h)).toBeNull();
    expect(closed({ days: [], startDay: null, endDay: null })).toBeNull();
  });
});

describe("seção renomeada", () => {
  const p = (id: string, before: string, after = before) => ({ id, before, after });
  it("todos os produtos foram para um nome novo: a promoção acompanha", () => {
    expect(followRenamedSections(["Pizza"], [p("1", "Pizza", "Pizzas"), p("2", "Pizza", "Pizzas"), p("3", "Bebidas")])).toEqual(["Pizzas"]);
    // maiúscula e acento não separam seção
    expect(followRenamedSections(["pízza"], [p("1", "Pizza", "Pizzas")])).toEqual(["Pizzas"]);
  });
  it("trocar dois nomes entre si não troca a promoção de itens", () => {
    expect(followRenamedSections(["A"], [p("1", "A", "B"), p("2", "B", "A")])).toEqual(["B"]);
  });
  it("juntou duas que já estavam na promoção: fica uma", () => {
    expect(followRenamedSections(["A", "B"], [p("1", "A", "B"), p("2", "B")])).toEqual(["B"]);
  });
  it("dividiu, saiu só uma parte ou foi para uma seção com outros itens: não mexe", () => {
    expect(followRenamedSections(["A"], [p("1", "A", "X"), p("2", "A", "Y")])).toBeNull();
    expect(followRenamedSections(["A"], [p("1", "A", "X"), p("2", "A")])).toBeNull();
    expect(followRenamedSections(["A"], [p("1", "A", "B"), p("2", "B")])).toBeNull();
    expect(followRenamedSections(["Sumiu"], [p("1", "A", "B")])).toBeNull();
    expect(followRenamedSections(["A"], [p("1", "A"), p("2", "B", "C")])).toBeNull();
  });
});

describe("entrega da loja no formulário", () => {
  const shop = { deliveryAvailable: true, deliveryFee: 500, deliveryZones: [], deliveryZonesOnly: false };
  it("uma taxa que a loja cobra mesmo, ou o motivo de não servir", () => {
    expect(dealDelivery(shop)).toEqual({ idle: null, fee: 500 });
    expect(dealDelivery({ ...shop, deliveryAvailable: false })).toEqual({ idle: "sem-entrega", fee: null });
    expect(dealDelivery({ ...shop, deliveryFee: 0 })).toEqual({ idle: "gratis", fee: null });
    expect(dealDelivery({ ...shop, deliveryFee: null })).toEqual({ idle: "a-combinar", fee: null });
    // grátis num bairro e R$ 7 no outro: o exemplo usa a que é cobrada
    expect(dealDelivery({ ...shop, deliveryFee: 700, deliveryZones: [{ name: "Centro", fee: 0 }] })).toEqual({ idle: null, fee: 700 });
  });
});
