import { describe, expect, it } from "vitest";
import { changeText, convertInput, convertItem, leftKey, receivers, startStep, stepIssue, twinItems, type ConvertItem } from "@/lib/addon-convert";
import { addonSuspects, suspectsKey, type SuspectProduct } from "@/lib/addon-suspects";

const p = (id: string, name: string, section: string, price: number, over: Partial<SuspectProduct> = {}): SuspectProduct & { imageUrl: null; available: boolean } => ({ id, name, section, price, imageUrl: null, available: true, ...over });
const group = (name: string, lib?: string) => ({ id: name, name, min: 0, max: 1, choices: [{ id: `${name}-a`, name: "A", price: 100 }], ...(lib ? { lib } : {}) });
const menu = [
  p("x1", "X-Um", "Lanches", 3000, { options: [group("Adicionais", "g1")] }),
  p("x2", "X-Dois", "Lanches", 2800),
  p("s", "Suco de uva", "Bebidas", 900),
  p("a1", "Adicional bacon", "Adicionais", 300),
  p("a2", "Adicional ovo", "Adicionais", 250),
  p("m1", "Cheddar", "Molhos", 300),
];
const s = addonSuspects(menu, "food")!;
const items: ConvertItem[] = menu.map((x, i) => convertItem(x, i, "🍔"));
const nb = (t: string) => t.replace(/\u00a0/g, " ");

describe("transformar em adicionais: o que a janela mostra e manda", () => {
  it("sinal forte vem marcado, o resto não; a regra começa em quantos quiser", () => {
    expect(startStep(s.sets[0])).toEqual({ picked: ["a1", "a2"], name: "Adicionais", min: 0, max: 20, targets: ["x1", "x2"] });
    expect(startStep(s.sets[1]).picked).toEqual([]);
  });

  it("quem parece adicional não aparece entre os itens que recebem, nem desmarcado", () => {
    expect(receivers(items, s.sets).map((x) => x.id)).toEqual(["x1", "x2", "s"]);
  });

  it("manda só o marcado, na ordem da tela, com o nome limpo; item que virou adicional não recebe", () => {
    const step = { ...startStep(s.sets[0]), picked: ["a2", "a1"], targets: ["x1", "a1", "sumiu"] };
    expect(convertInput(s.sets[0], step, receivers(items, s.sets))).toEqual({
      name: "Adicionais", min: 0, max: 20, targets: ["x1"], choices: [{ productId: "a1", name: "Bacon" }, { productId: "a2", name: "Ovo" }],
    });
  });

  it("item com 8 grupos não entra na conta dos que recebem", () => {
    const full = convertItem(p("f", "Cheio", "Lanches", 100, { options: Array.from({ length: 8 }, (_, i) => group(`G${i}`)) }), 9, "🍔");
    expect(full.full).toBe(true);
    expect(convertInput(s.sets[0], { ...startStep(s.sets[0]), targets: ["f", "x1"] }, [...items, full]).targets).toEqual(["x1"]);
  });

  it("diz o que falta antes de enviar", () => {
    const ok = convertInput(s.sets[0], startStep(s.sets[0]), items);
    expect(stepIssue(ok)).toBeNull();
    expect(stepIssue({ ...ok, targets: [] })).toEqual({ field: "targets", message: "Marque em quais itens valem." });
    expect(stepIssue({ ...ok, name: " " })).toMatchObject({ field: "name" });
    expect(stepIssue({ ...ok, choices: [ok.choices[0], { ...ok.choices[1], name: "bacon" }] })).toMatchObject({ field: "choice:1" });
  });

  it("“Criar outro” com o mesmo nome bate nos itens que já têm", () => {
    expect(twinItems(items, ["x1", "x2"], "adicionais").map((x) => x.id)).toEqual(["x1"]);
    expect(twinItems(items, ["x2"], "Adicionais")).toEqual([]);
  });

  it("o que a loja disse que não é adicional não volta a ser oferecido", () => {
    expect(leftKey(s.sets, new Set(["a1", "a2"]))).toBeNull();
    expect(leftKey(s.sets, new Set(["a1"]))).toBe(suspectsKey(["a2"]));
    expect(leftKey(s.sets, new Set())).toBe(s.key);
  });

  it("explica a mudança num grupo que já existe", () => {
    const price = (name: string) => ({ name, from: 300, to: 400 });
    expect(nb(changeText({ prices: [price("Bacon")], added: [{ name: "Ovo", price: 100 }], stay: [] }, 8))).toBe("Entra Ovo. Bacon passa de R$ 3,00 para R$ 4,00, também nos 8 itens de hoje.");
    expect(nb(changeText({ prices: ["A", "B", "C"].map(price), added: ["D", "E", "F"].map((name) => ({ name, price: 1 })), stay: [] }, 1))).toBe("Entram D, E e mais 1. A passa de R$ 3,00 para R$ 4,00 e mais 2 preços mudam, também no item de hoje.");
    expect(nb(changeText({ prices: [price("Bacon")], added: [], stay: [] }, 0))).toBe("Bacon passa de R$ 3,00 para R$ 4,00.");
  });
});
