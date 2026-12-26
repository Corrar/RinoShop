/** Pesar um pedido e contar ao cliente: as contas e os textos das telas do pedido. */
import { describe, expect, it } from "vitest";
import type { ItemMeasure } from "@/lib/measure";
import { measureOption, measuredPrice } from "@/lib/measure";
import {
  canReweigh,
  itemLineText,
  measureLine,
  measuredNote,
  optionPriceText,
  openValueText,
  overAsked,
  weighItems,
  weighLines,
  weighTotals,
  weighTypo,
  type WeighLine,
} from "@/lib/weigh-view";

const plain = (s: string) => s.replace(/\u00a0/g, " ");
type Opt = WeighLine["options"][number];
const line = (name: string, m: Partial<ItemMeasure> & { asked: number }, options: Opt[] = [], rate = 6000): WeighLine => {
  const measure: ItemMeasure = { unit: "kg", amount: m.asked, rate, weigh: true, ...m };
  return { name, qty: 1, unitPrice: measuredPrice(rate, options, measure.amount), priceType: measure.weigh && !measure.done ? "ABOUT" : undefined, options: [measureOption(measure), ...options], measure };
};
const LEITINHO: Opt = { id: "s2", group: "Sabor", name: "Leitinho com morango", price: 1500, per: true };
const PASTA: Opt = { id: "a1", group: "Acabamento", name: "Pasta americana", price: 1500, per: true };
const CHANTILLY: Opt = { id: "a0", group: "Acabamento", name: "Chantilly", price: 0 };
const TOPO: Opt = { id: "t1", group: "Quer adicionar?", name: "Topo personalizado", price: 2500 };
const festa = (m: Partial<ItemMeasure> = {}) => line("Bolo de festa", { asked: 2000, ...m }, [LEITINHO, PASTA, TOPO]);
const refri: WeighLine = { name: "Refrigerante", qty: 2, unitPrice: 800, options: [] };
const order = (items: WeighLine[], over: Partial<Parameters<typeof weighTotals>[0]> = {}) => {
  const subtotal = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
  return { items, subtotal, discount: 0, deliveryCharged: null, total: subtotal, ...over };
};

describe("a conta de cada parte (tela 13)", () => {
  it("o sabor leva junto o preço do kg, o material soma por kg e o topo uma vez só", () => {
    expect(weighLines(festa(), 2150).map((p) => [plain(p.label), p.value])).toEqual([
      ["Leitinho com morango · R$ 75,00 /kg", 16125],
      ["Pasta americana · R$ 15,00 /kg", 3225],
      ["Topo personalizado", 2500],
    ]);
  });
  it("as partes somam o que o servidor cobra, em qualquer peso", () => {
    const odd = line("Queijo", { asked: 1000 }, [{ ...LEITINHO, price: 1333 }, { ...PASTA, price: 777 }, TOPO], 5999);
    for (let amount = 1; amount < 4000; amount += 7)
      expect(weighLines(odd, amount).reduce((s, p) => s + p.value, 0)).toBe(measuredPrice(5999, odd.options, amount));
  });
  it("sem sabor, o material não vira o nome do preço do kg; o que já está incluso não é uma linha", () => {
    const it2 = line("Bolo", { asked: 2000 }, [PASTA]);
    expect(weighLines(it2, 2000).map((p) => plain(p.label))).toEqual(["Bolo · R$ 60,00 /kg", "Pasta americana · R$ 15,00 /kg"]);
    expect(weighLines(line("Bolo", { asked: 2000 }, [CHANTILLY]), 2000).map((p) => plain(p.label))).toEqual(["Bolo · R$ 60,00 /kg"]);
  });
  it("o sabor mais barato (diferença zero) aparece com o preço do kg", () => {
    expect(weighLines(line("Bolo", { asked: 1000 }, [{ ...LEITINHO, name: "Brigadeiro", price: 0 }]), 1500)).toEqual([{ label: expect.stringMatching(/^Brigadeiro · R\$\s60,00 \/kg$/), value: 9000 }]);
  });
});

describe("o total do pedido", () => {
  it("telas 9 e 13: 2 kg viram 2,150 kg", () => {
    expect(weighTotals(order([line("Bolo", { asked: 2000 })]), { 0: 2150 })).toMatchObject({ total: 12900, seen: 12000 });
    expect(weighTotals(order([festa()]), { 0: 2150 })).toMatchObject({ total: 21850, seen: 20500, items: 21850 });
  });
  it("outros itens e a entrega continuam na conta, e cada item pesado entra com o seu peso", () => {
    const o = order([festa(), refri, line("Torta", { asked: 1000 })], { deliveryCharged: 500, total: 20500 + 1600 + 6000 + 500 });
    expect(weighTotals(o, { 0: 2150, 2: 1200 })).toEqual({ items: 21850 + 1600 + 7200, total: 21850 + 1600 + 7200 + 500, seen: 28600, others: 1600 });
  });
  it("correção: o que o cliente viu é o pedido, não o primeiro peso", () => {
    const o = order([festa({ amount: 2150, done: true })]);
    expect(o.total).toBe(21850);
    expect(weighTotals(o, { 0: 2100 })).toMatchObject({ total: 21400, seen: 20500 });
  });
  it("com desconto nos itens o total só fecha no servidor (o cupom de porcentagem é refeito)", () => {
    const o = order([festa()], { discount: 2050, total: 18450 });
    expect(weighTotals(o, { 0: 2150 })).toEqual({ items: 21850, total: null, seen: 18450, others: 0 });
    const done = order([festa({ amount: 2150, done: true })], { discount: 2185, total: 19665 });
    expect(weighTotals(done, { 0: 2100 }).seen).toBeNull();
  });
  it("com a regra do desconto (cupom de 10%), o total é o mesmo do servidor, antes e depois de corrigir", () => {
    const off = { pct: 10 };
    expect(weighTotals(order([festa()], { discount: 2050, total: 18450, off }), { 0: 2150 })).toMatchObject({ total: 19665, seen: 18450 });
    expect(weighTotals(order([festa({ amount: 2150, done: true })], { discount: 2185, total: 19665, off }), { 0: 2100 })).toMatchObject({ total: 19260, seen: 18450 });
  });
  it("cupom que pagou a entrega não muda a conta dos itens", () => {
    expect(weighTotals(order([festa()], { discount: 500, deliveryCharged: 0 }), { 0: 2150 }).total).toBe(21850);
  });
  it("peso por escrever: sem total", () => {
    expect(weighTotals(order([festa()]), { 0: null })).toMatchObject({ total: null, items: null });
  });
});

describe("quem precisa pesar", () => {
  const metro = line("Tecido", { asked: 3000, unit: "m", weigh: false });
  it("só os itens que a loja pesa, na posição deles no pedido", () => {
    expect(weighItems([refri, festa(), metro, line("Torta", { asked: 1000 })]).map((x) => x.index)).toEqual([1, 3]);
  });
  it("dá para corrigir com o pedido pronto, até o cliente pagar ou avisar que pagou", () => {
    const done = [festa({ amount: 2150, done: true })];
    const at = (status: string, state?: string, items = done) => canReweigh({ status, items, pix: state ? { state } : null });
    expect(at("READY")).toBe(true);
    expect(at("READY", "PAY")).toBe(true);
    expect(at("READY", "CLAIMED")).toBe(false);
    expect(at("READY", "PAID")).toBe(false);
    expect(at("ACCEPTED")).toBe(false);
    expect(at("COMPLETED")).toBe(false);
    expect(at("READY", undefined, [metro as never])).toBe(false);
  });
  it("mais de 15% acima do pedido: diz quanto deu e quanto foi pedido", () => {
    const items = [festa(), line("Torta", { asked: 1000 })];
    expect(overAsked(items, { 0: 2300, 1: 1150 })).toEqual([]);
    expect(overAsked(items, { 0: 2301, 1: 1200 })).toEqual(["Bolo de festa: pediu 2 kg, pesou 2,301 kg", "Torta: pediu 1 kg, pesou 1,2 kg"]);
    expect(overAsked(items, { 0: null, 1: 900 })).toEqual([]);
  });
  it("peso que não deu para ler: diz como escrever naquela medida", () => {
    expect(weighTypo("kg")).toBe("Escreva o peso em kg, como 2,15.");
    expect(weighTypo("100g")).toBe("Escreva o peso em gramas, como 350.");
    expect(weighTypo("m2")).toBe("Escreva a medida em m², como 2,5.");
  });
});

describe("como a quantidade é lida", () => {
  it("antes de pesar é o pedido; depois, o pedido e o peso", () => {
    expect(measureLine(festa().measure!)).toBe("2 kg");
    expect(measureLine(festa({ amount: 2150, done: true }).measure!)).toBe("Pediu 2 kg, pesou 2,15 kg");
    expect(measureLine(festa({ done: true }).measure!)).toBe("2 kg");
    expect(measureLine({ unit: "m2", asked: 2000, amount: 2500, rate: 1, weigh: true, done: true })).toBe("Pediu 2 m², deu 2,5 m²");
  });
  it("nas listas: '2 kg' no lugar de '1×'; item comum como sempre", () => {
    expect(itemLineText(refri)).toBe("2× Refrigerante");
    expect(itemLineText(festa())).toBe("Bolo de festa (2 kg)");
    expect(itemLineText(festa({ amount: 2150, done: true }))).toBe("Bolo de festa (pediu 2 kg, pesou 2,15 kg)");
  });
  it("na lista do aparelho, só as quantidades", () => {
    expect(measuredNote([refri])).toBeNull();
    expect(measuredNote([refri, festa()])).toBe("2 kg");
    expect(measuredNote([festa({ amount: 2150, done: true })])).toBe("pediu 2 kg, pesou 2,15 kg");
    expect(measuredNote([festa(), line("Torta", { asked: 1000 })])).toBe("2 kg + 1 kg");
  });
  it("acréscimo por kg diz que é por kg; por peça, como antes", () => {
    const m = festa().measure;
    expect(plain(optionPriceText(PASTA, m)!)).toBe("+R$ 15,00 /kg");
    expect(plain(optionPriceText(TOPO, m)!)).toBe("+R$ 25,00");
    expect(optionPriceText(CHANTILLY, m)).toBeNull();
  });
  it("valor em aberto: pesar é outra coisa que combinar", () => {
    expect(openValueText([refri])).toBeNull();
    expect(openValueText([refri, festa()])).toEqual({ store: "Valor aproximado: ao marcar pronto, você diz quanto pesou e o cliente recebe o total certo.", customer: "Valor aproximado. A loja pesa quando ficar pronto, e o total certo aparece aqui." });
    expect(openValueText([festa({ unit: "m2" })])!.customer).toContain("A loja mede");
    // um item a combinar manda na frase
    expect(openValueText([festa(), { ...refri, priceType: "FROM" }])!.customer).toBe("O valor final a loja confirma com você.");
  });
});
