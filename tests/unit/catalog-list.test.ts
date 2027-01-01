/** Painel › Itens: o que muda na própria lista, a informação de cada linha e os filtros. */
import { describe, expect, it } from "vitest";
import { chipsOf, filterOf, photoCounts, priceEdit, rowNote, stockEdit, type ListItem, type ListSale } from "@/lib/catalog-list";

const item = (over: Partial<ListItem> = {}): ListItem => ({
  available: true, price: 1000, promoPrice: null, priceType: "FIXED", measure: null, course: null, monthly: null, comboItems: [], build: null, options: [],
  stock: null, leadTimeDays: null, durationMin: null, imageUrl: null, featured: false, stockAlerts: [], ...over,
});
const SALE: ListSale = { available: true, short: [], windows: [] };
const group = (min: number, ...prices: number[]) => ({ id: "g", name: "Tamanho", min, max: 1, choices: prices.map((price, i) => ({ id: `c${i}`, name: `C${i}`, price })) });

describe("preço que muda na lista", () => {
  it("preço fechado e 'a partir de'; adicional opcional e escolha sem preço não atrapalham", () => {
    expect(priceEdit(item())).toBe("FIXED");
    expect(priceEdit(item({ priceType: "FROM" }))).toBe("FROM");
    expect(priceEdit(item({ options: [group(0, 300, 500)] }))).toBe("FIXED");
    expect(priceEdit(item({ options: [group(1, 0, 0)] }))).toBe("FIXED");
  });
  it("variação, sabor, kg, orçamento, promoção, curso, por mês, combo e 'vem mais de um' abrem o cadastro", () => {
    for (const over of [
      { options: [group(1, 0, 500)] },
      { options: [{ ...group(1, 500), role: "flavor" }] },
      { options: [{ ...group(1, 500), role: "pack" }] },
      { measure: { unit: "kg", min: 1000, step: 500, weigh: true } },
      { priceType: "QUOTE" },
      { promoPrice: 800 },
      { course: { format: "CLASS" } },
      { monthly: { visits: null } },
      { comboItems: [{ productId: "a", qty: 1 }, { productId: "b", qty: 1 }] },
      { build: { units: 2, name: "" } },
    ])
      expect(priceEdit(item(over)), JSON.stringify(over)).toBeNull();
  });
});

describe("quantidade que muda na lista", () => {
  it("só para quem controla: serviço, roupa (por tamanho), encomenda e kg não", () => {
    expect(stockEdit(item({ stock: 4 }), "retail")).toBe(true);
    expect(stockEdit(item({ stock: 0, available: false }), "food")).toBe(true);
    expect(stockEdit(item(), "retail")).toBe(false);
    expect(stockEdit(item({ stock: 4 }), "service")).toBe(false);
    expect(stockEdit(item({ stock: 4 }), "fashion")).toBe(false);
    expect(stockEdit(item({ stock: 4, leadTimeDays: 2 }), "retail")).toBe(false);
    expect(stockEdit(item({ stock: 4, measure: { unit: "kg", min: 1000, step: 500, weigh: true } }), "food")).toBe(false);
  });
});

describe("uma informação por linha", () => {
  const note = (over: Partial<ListItem>, kind: "food" | "service" | "retail", sale: Partial<ListSale> = {}) => rowNote(item(over), { ...SALE, ...sale }, kind, 0)?.text ?? null;
  it("serviço mostra a duração, encomenda o prazo e o cardápio só o preço", () => {
    expect(note({ durationMin: 90 }, "service")).toBe("1h30");
    expect(note({ leadTimeDays: 2 }, "food")).toBe("Prazo de 2 dias");
    expect(note({ leadTimeDays: 1 }, "retail")).toBe("Prazo de 1 dia");
    expect(note({}, "food")).toBeNull();
    // a duração não é assunto de cardápio
    expect(note({ durationMin: 30 }, "food")).toBeNull();
  });
  it("o problema vem antes: fora de venda, e o que ninguém consegue pedir", () => {
    expect(note({ available: false, leadTimeDays: 2 }, "food")).toBe("Esgotado");
    expect(note({ available: false, durationMin: 30 }, "service")).toBe("Pausado");
    expect(rowNote(item(), { ...SALE, available: false, short: ["Massa", "Molho"] }, "food", 0)).toEqual({ text: "Acabou tudo em Massa", tone: "bad" });
    expect(note({ comboItems: [{ productId: "a", qty: 2 }] }, "food", { available: false })).toBe("Falta item do combo");
  });
  it("curso sem turma avisa", () => {
    const course = { format: "CLASS", enrollFee: null, material: null, months: null, trial: false, lessonMin: null, lessonsMonth: null };
    expect(rowNote(item({ course }), SALE, "service", 0)).toEqual({ text: "Falta criar as turmas", tone: "warn" });
  });
});

describe("filtros", () => {
  const chips = (list: ListItem[], o: { active?: "todos" | "repor" | "semfoto"; photos?: boolean; kind?: "retail" | "service"; short?: number[] } = {}) => {
    const rows = list.map((p, i) => ({ p, sale: o.short?.includes(i) ? { ...SALE, short: ["Massa"] } : SALE }));
    return chipsOf(rows, { active: o.active ?? "todos", photos: o.photos ?? true, kind: o.kind ?? "retail" }).map((c) => `${c.label}${c.count ? ` ${c.count}` : ""}`);
  };
  const photo = { imageUrl: "/x.jpg" };
  it("nada a separar: nenhum filtro, nem 'Todos'", () => {
    expect(chips([item(photo), item(photo)])).toEqual([]);
    // todos sem foto: o filtro daria a mesma lista
    expect(chips([item(), item()])).toEqual([]);
    // com outro filtro na linha, ele entra nela em vez de pedir uma linha só dele
    expect(chips([item(), item({ stock: 1 })])).toEqual(["Todos", "Acabando 1", "Sem foto 2"]);
  });
  it("só os que têm conteúdo, e 'Todos' sem número", () => {
    expect(chips([item(), item({ ...photo, stock: 3 }), item({ ...photo, stock: 4 }), item({ ...photo, available: false })])).toEqual(["Todos", "Acabando 1", "Esgotados 1", "Sem foto 1"]);
    expect(chips([item(photo), item({ ...photo, available: false })], { kind: "service" })).toEqual(["Todos", "Pausados 1"]);
  });
  it("profissão sem foto não cobra foto; o que ninguém consegue pedir vem primeiro", () => {
    expect(chips([item(), item(photo)], { photos: false })).toEqual([]);
    expect(chips([item(photo), item({ ...photo, available: false })], { short: [0] })).toEqual(["Todos", "Não dá para pedir 1", "Esgotados 1"]);
  });
  it("o filtro do endereço aparece escolhido, mesmo vazio", () => {
    expect(chips([item(photo)], { active: "repor" })).toEqual(["Todos", "Para repor"]);
    expect(filterOf("repor")).toBe("repor");
    for (const k of [undefined, "xyz", "constructor", ["repor"]]) expect(filterOf(k)).toBe("todos");
  });
});

describe("onde foto importa", () => {
  it("segue a profissão: consulta, aula e papel não pedem foto; corte, comida e produto pedem", () => {
    const s = (over: Record<string, unknown>) => photoCounts({ name: "Loja Teste", categorySlug: "servicos", offersServices: true, ...over });
    expect(s({ categorySlug: "saude", name: "Psicóloga Teste" })).toBe(false);
    expect(s({ categorySlug: "saude", name: "Clínica Teste" })).toBe(false);
    expect(s({ serviceKind: "health" })).toBe(false);
    expect(s({ name: "Contador Teste", trade: "contador" })).toBe(false);
    expect(s({ categorySlug: "beleza", offersServices: false, trade: "barbeiro" })).toBe(true);
    expect(s({ categorySlug: "lanches", offersServices: false })).toBe(true);
    expect(s({ categorySlug: "farmacias", offersServices: false })).toBe(true);
  });
});
