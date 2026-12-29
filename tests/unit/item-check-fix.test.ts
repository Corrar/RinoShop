import { describe, expect, it } from "vitest";
import { checkRules } from "@/lib/item-check/rules";
import { completeFix, draftAfter, draftOf, fixProduct, itemLook, lookAfter, type FixRow, type ItemAnswers } from "@/lib/item-check/types";
import type { ChargeTrade } from "@/lib/charge-mode";
import type { OptionGroup } from "@/lib/cart";

const row = (over: Partial<FixRow & { description: string }>): FixRow & { description: string } => ({
  name: "Item", description: "", price: 1000, priceType: "FIXED", promoPrice: null, measure: null, options: [], questions: [], serves: null, leadTimeDays: null, stock: null, ...over,
});
/** regra → respostas → o que vai para o banco */
function run(p: ReturnType<typeof row>, trade: ChargeTrade, answers: ItemAnswers = {}) {
  const v = checkRules(draftOf(p, trade)).verdict;
  if (v.ok) throw new Error("devia avisar");
  const done = completeFix(v.fix, v.asks, answers);
  if (!done.ok) return { errors: done.errors, data: null, verdict: v };
  const r = fixProduct(p, done.fix, trade);
  if (!r.ok) throw new Error(r.message);
  return { errors: null, data: r.data, verdict: v };
}
const EXTRA: OptionGroup = { id: "g1", name: "Embalagem", min: 0, max: 1, choices: [{ id: "c1", name: "Caixa", price: 500 }] };
const slices = row({ name: "Fatias de bolo", description: "Bolos de vários sabores", price: 2300, priceType: "QUOTE", options: [EXTRA], questions: [{ id: "q1", label: "Para que dia?", kind: "text", required: false }] });
const brig = row({ name: "Brigadeiros", description: "No cento, você escolhe até 3 sabores\nPedido mínimo de 25 unidades", price: 0, priceType: "QUOTE" });

describe("fatias de bolo", () => {
  it("confirmado o preço e ditos os sabores, vira preço fixo com a lista, sem perder o adicional", () => {
    const { data } = run(slices, "sweets", { flavors: "Chocolate, Ninho, chocolate" });
    expect(data).toMatchObject({ price: 2300, priceType: "FIXED", questions: [], measure: null });
    expect(data?.options.map((g) => [g.name, g.min, g.max, g.choices.map((c) => c.name)])).toEqual([["Embalagem", 0, 1, ["Caixa"]], ["Sabor", 1, 1, ["Chocolate", "Ninho"]]]);
  });
  it("o que falta diz qual campo", () => {
    expect(run(slices, "sweets").errors).toEqual({ flavors: "Escreva pelo menos dois sabores." });
    expect(run(slices, "sweets", { flavors: "A, B", price: "" }).errors).toEqual({ price: "Coloque o preço." });
    expect(run(slices, "sweets", { flavors: "A, B", price: "abc" }).errors).toHaveProperty("price");
    expect(run(slices, "sweets", { flavors: "A, B", price: "0" }).errors).toHaveProperty("price");
  });
});

describe("brigadeiros", () => {
  it("meio cento em branco não entra; cliente escolhe até 3", () => {
    const { data } = run(brig, "sweets", { "pack:25": "40", "pack:50": "", "pack:100": "140,00", flavors: "Ninho, Coco, Café, Limão" });
    const d = draftOf({ ...brig, ...data! }, "sweets");
    expect(d.packs).toEqual([{ name: "25 unidades", units: 25, price: 4000 }, { name: "Cento", units: 100, price: 14000 }]);
    expect(d.groups).toEqual([{ name: "Sabor", max: 3, choices: ["Ninho", "Coco", "Café", "Limão"] }]);
    expect(data).toMatchObject({ stock: null, promoPrice: null });
  });
});

describe("depois de arrumar, a regra não reclama de novo", () => {
  const cases: [string, ChargeTrade, ReturnType<typeof row>, ItemAnswers][] = [
    ["fatias", "sweets", slices, { flavors: "A, B" }],
    ["brigadeiros", "sweets", brig, { "pack:25": "40", "pack:100": "140", flavors: "A, B, C" }],
    ["kg", "food", row({ name: "Picanha (kg)", stock: 5, promoPrice: 900 }), {}],
    ["100 g", "food", row({ name: "Queijo minas 100g" }), {}],
    ["a partir de", "other", row({ name: "Troca de tela (a partir de)" }), {}],
    ["reforma por R$ 1", "install", row({ name: "Reforma completa", price: 100, promoPrice: 50 }), {}],
    ["tamanhos", "food", row({ name: "Açaí", description: "300 ml R$ 12,00\n500 ml R$ 18,00", price: 1200 }), {}],
    ["sabores escritos", "sweets", row({ name: "Bolo no pote", description: "Sabores: ninho e coco" }), {}],
    ["pedido mínimo", "sweets", row({ name: "Brigadeiro", description: "Pedido mínimo de 25 unidades", price: 150 }), { "pack:25": "37,50" }],
  ];
  it.each(cases)("%s", (_n, trade, p, answers) => {
    const { data, errors } = run(p, trade, answers);
    expect(errors).toBeNull();
    expect(checkRules(draftOf({ ...p, ...data! }, trade)).verdict).toEqual({ ok: true });
  });
  it("por kg o estoque sai e a promoção continua", () => expect(run(cases[2][2], "food").data).toMatchObject({ stock: null, promoPrice: 900, measure: { unit: "kg" } }));
  it("tamanhos ficam cada um com o seu preço", () => {
    const { data } = run(cases[6][2], "food");
    expect(data?.price).toBe(1200);
    expect(data?.options[0].choices.map((c) => [c.name, data.price + c.price])).toEqual([["300 ml", 1200], ["500 ml", 1800]]);
  });
  it("sob orçamento sai a promoção e entram as perguntas do ramo", () => expect(run(cases[5][2], "install").data).toMatchObject({ priceType: "QUOTE", price: 0, promoPrice: null }));
});

describe("antes e depois", () => {
  it("mostra o que falta em branco, nunca grátis", () => {
    const d = draftOf(slices, "sweets");
    const v = checkRules(d).verdict;
    if (v.ok) throw new Error();
    expect(itemLook(d).price).toMatch(/^Sob orçamento/);
    const after = lookAfter(d, v.fix);
    expect(after).toMatchObject({ how: "Preço fixo", price: "", questions: [] });
    expect(after.choices.at(-1)).toEqual({ title: "Sabor", names: [], max: 1 });
    expect(draftAfter(d, v.fix).mode).toBe("fixed");
  });
});
