/** Promoção do dia no painel: o formulário vira a regra certa, com os limites e os textos que a loja lê. */
import { describe, expect, it } from "vitest";
import { dealRule, type Deal } from "@/lib/deal";
import { dealClosed, dealExample, dealSchema, dealState, dealWarning, joining, type DealItem } from "@/components/painel/deal-utils";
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
      sections: ["Pizza"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500,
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

  it("foto só do nosso envio", () => {
    expect(wrong({ imageUrl: "https://exemplo.com/arte.png" })).toEqual(["imageUrl"]);
    expect(wrong({ imageUrl: "/api/uploads/11111111-2222-3333-4444-555555555555.webp" })).toEqual([]);
  });
});

const deal = (o: Partial<Deal> = {}): Deal => ({
  id: "d1", title: "Leve dois", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: ["Pizza"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, ...o,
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
