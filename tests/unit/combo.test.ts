import { describe, expect, it, vi } from "vitest";
import { addLine, OPTION_ID_MAX, resolveLines, resolveOptions } from "@/lib/cart";
import { splitCombo } from "@/components/painel/combo-lost";
import { comboEligible, comboSaves, parseComboItems, saleView, type SaleRow } from "@/lib/combo";
import { onSaleAt, parseSaleHours, saleText } from "@/lib/sale-hours";
import { isScheduleTime, scheduleDays } from "@/lib/scheduled-order";

const row = (over: Partial<SaleRow> & { id: string }): SaleRow => ({
  name: over.id, description: "", price: 1000, promoPrice: null, priceType: "FIXED", available: true, stock: null, leadTimeDays: null,
  requiresPrescription: false, options: [], questions: [], comboItems: [], saleHours: null, ...over,
});
const map = (...rows: SaleRow[]) => new Map(rows.map((r) => [r.id, r]));
const burger = row({ id: "burger", name: "X-Burguer", price: 2000, options: [{ id: "ponto", name: "Ponto", min: 1, max: 1, choices: [{ id: "mal", name: "Mal passado", price: 0 }, { id: "bem", name: "Bem passado", price: 100 }] }] });
const soda = row({ id: "soda", name: "Refrigerante lata", description: "Coca cola\nGuaraná\nFanta uva", price: 600, stock: 5 });
const fries = row({ id: "fries", name: "Batata", price: 1500 });
const combo = (items: unknown, over: Partial<SaleRow> = {}) => row({ id: "combo", name: "Combo da casa", price: 3500, comboItems: items, ...over });

describe("combo", () => {
  it("limpa a lista: soma repetidos, limita itens e quantidade, ignora lixo", () => {
    expect(parseComboItems([{ productId: "a", qty: 1 }, { productId: "a", qty: 20 }, { productId: "b", qty: 0 }, null, { qty: 2 }])).toEqual([{ productId: "a", qty: 9 }]);
    expect(parseComboItems(Array.from({ length: 10 }, (_, i) => ({ productId: `p${i}`, qty: 1 })))).toHaveLength(6);
    expect(parseComboItems("x")).toEqual([]);
  });

  it("traz as opções de cada item, uma escolha por unidade, e os itens entram sozinhos no pedido", () => {
    const c = combo([{ productId: "burger", qty: 1 }, { productId: "soda", qty: 2 }]);
    const v = saleView(c, map(c, burger, soda), "food");
    expect(v.options.map((g) => g.name)).toEqual([
      "Vem com", "X-Burguer: Ponto", "Vem com", "Refrigerante lata 1: sabor", "Refrigerante lata 2: sabor",
    ]);
    const pick = (group: number, choice: number) => v.options[group].choices[choice].id;
    expect(resolveOptions(v.options, []).ok).toBe(false);
    const r = resolveOptions(v.options, [pick(1, 1), pick(3, 0), pick(4, 2)]);
    expect(r.ok).toBe(true);
    expect(r.extra).toBe(100);
    expect(r.chosen.map((o) => o.name)).toEqual(["1× X-Burguer", "Bem passado", "2× Refrigerante lata", "Coca cola", "Fanta uva"]);
    // cabem no limite de id da sacola e não se repetem
    const ids = v.options.flatMap((g) => g.choices.map((x) => x.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(Math.max(...ids.map((i) => i.length))).toBeLessThanOrEqual(40);
  });

  it("item por medida ou por quantidade não entra em combo nem é combo", () => {
    const measure = { unit: "kg", min: 1000, step: 500, weigh: true };
    const packs = [{ id: "q", name: "Quantidade", role: "pack", choices: [{ id: "c", name: "Cento", price: 0 }] }];
    expect(comboEligible(fries)).toBe(true);
    expect(comboEligible({ ...fries, measure })).toBe(false);
    expect(comboEligible({ ...fries, options: packs })).toBe(false);
    const bad = row({ id: "kg", measure });
    const c = combo([{ productId: "kg", qty: 1 }, { productId: "fries", qty: 1 }]);
    expect(saleView(c, map(c, bad, fries), "food").available).toBe(false);
    for (const over of [{ measure, stock: 3 }, { options: packs }]) {
      const v = saleView(combo([{ productId: "fries", qty: 2 }], over), map(fries), "food");
      expect(v.parts).toEqual([]);
      expect(v.apart).toBe(0);
    }
    // por medida não há controle de estoque
    expect(saleView(row({ id: "x", measure, stock: 3 }), map(), "food")).toMatchObject({ measure, stock: null });
    expect(saleView(row({ id: "x", measure, priceType: "QUOTE" }), map(), "food").measure).toBeNull();
    // medida estragada no banco: sai de venda e fica no log (uma vez), em vez de ir por unidade a preço de 1 kg
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = row({ id: "estragado", measure: { unit: "arroba", min: 1, step: 1 } });
    for (let i = 0; i < 2; i++) expect(saleView(broken, map(), "food")).toMatchObject({ measure: null, available: false });
    expect(saleView({ ...broken, priceType: "QUOTE" }, map(), "food").available).toBe(true);
    expect(comboEligible(broken)).toBe(false);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  it("dois itens com preço por sabor no mesmo combo: cada um com a sua escolha", () => {
    const flavor = (id: string) => row({ id, options: [{ id: `s${id}`, name: "Sabor", role: "flavor", choices: [{ id: `${id}1`, name: "A", price: 0 }, { id: `${id}2`, name: "B", price: 300 }] }] });
    const c = combo([{ productId: "x", qty: 1 }, { productId: "y", qty: 1 }]);
    const v = saleView(c, map(c, flavor("x"), flavor("y")), "food");
    expect(v.options.some((g) => g.role)).toBe(false);
    expect(resolveOptions(v.options, [v.options[1].choices[1].id, v.options[3].choices[1].id])).toMatchObject({ ok: true, extra: 600 });
  });

  it("trocar a ordem dos sabores não troca a escolha do cliente", () => {
    const c = combo([{ productId: "soda", qty: 1 }, { productId: "fries", qty: 1 }]);
    const before = saleView(c, map(c, soda, fries), "food");
    const coca = before.options[1].choices[0].id;
    const after = saleView(c, map(c, { ...soda, description: "Fanta uva\nGuaraná\nCoca cola" }, fries), "food");
    expect(resolveOptions(after.options, [coca]).chosen.map((o) => o.name)).toContain("Coca cola");
  });

  it("sabores que começam igual aparecem todos, como no produto vendido sozinho", () => {
    const flavours = ["Frango com catupiry e bacon", "Frango com catupiry e milho", "Carne seca com requeijão", "Carne seca com requeijão e milho", "Queijo"];
    const pastel = row({ id: "pastel", name: "Pastel", description: `Sabores: ${flavours.join(", ")}` });
    expect(saleView(pastel, map(pastel), "food").asks[0].choices).toEqual(flavours);
    const c = combo([{ productId: "pastel", qty: 1 }, { productId: "fries", qty: 1 }]);
    const [, group] = saleView(c, map(c, pastel, fries), "food").options;
    expect(group.choices.map((x) => x.name)).toEqual(flavours);
    expect(new Set(group.choices.map((x) => x.id)).size).toBe(5);
    expect(Math.max(...group.choices.map((x) => x.id.length))).toBeLessThanOrEqual(OPTION_ID_MAX);
  });

  it("estoque é o do item que acaba primeiro; item fora de venda tira o combo", () => {
    const c = combo([{ productId: "soda", qty: 2 }, { productId: "fries", qty: 1 }]);
    expect(saleView(c, map(c, soda, fries), "food")).toMatchObject({ available: true, stock: 2, apart: 2700 });
    expect(saleView(c, map(c, { ...soda, stock: 1 }, fries), "food").available).toBe(false);
    expect(saleView(c, map(c, soda, { ...fries, available: false }), "food").available).toBe(false);
    expect(saleView(c, map(c, soda), "food").available).toBe(false); // item apagado
    expect(saleView(c, map(c, soda, { ...fries, leadTimeDays: 3 }), "food").available).toBe(false);
    expect(saleView(c, map(c, soda, { ...fries, comboItems: [{ productId: "soda", qty: 2 }] }), "food").available).toBe(false);
  });

  it("dois itens com sabor para escrever dividem um campo só", () => {
    const pie = (id: string, name: string) => row({ id, name, description: "Consulte os sabores" });
    const c = combo([{ productId: "a", qty: 1 }, { productId: "b", qty: 1 }]);
    const v = saleView(c, map(c, pie("a", "Pastel"), pie("b", "Torta")), "food");
    expect(v.asks).toHaveLength(1);
    expect(v.asks[0].label).toContain("Pastel e Torta");
  });

  it("economia só quando sai mais barato", () => {
    expect(comboSaves({ price: 3500, promoPrice: null, apart: 4100 })).toBe(600);
    expect(comboSaves({ price: 3500, promoPrice: 3000, apart: 4100 })).toBe(1100);
    expect(comboSaves({ price: 5000, promoPrice: null, apart: 4100 })).toBe(0);
    expect(comboSaves({ price: 5000, promoPrice: null, apart: 0 })).toBe(0);
  });

  it("pedir de novo não guarda os itens fixos na sacola", () => {
    const c = combo([{ productId: "fries", qty: 2 }]);
    const v = saleView(c, map(c, fries), "food");
    const lines = addLine(addLine([], "combo", 1), "combo", 1, "", ["vem_0"]);
    expect(lines).toHaveLength(1);
    const [l] = resolveLines(lines, new Map([["combo", { ...c, options: v.options, questions: [], measure: v.measure }]]));
    expect(l).toMatchObject({ qty: 2, lineTotal: 7000, chosen: [{ name: "2× Batata", group: "Vem com" }] });
  });
});

describe("dias e horário de venda", () => {
  // 21/12/2026 é segunda; Brasília = UTC-3
  const at = (day: number, hhmm: string) => new Date(`2026-12-${day}T${hhmm}:00-03:00`);
  const lunch = parseSaleHours({ days: [1, 2, 3, 4, 5], from: "11:00", to: "14:00" })!;

  it("vale no dia e no horário, sem contar o minuto final", () => {
    expect(onSaleAt([lunch], at(21, "10:59"))).toBe(false);
    expect(onSaleAt([lunch], at(21, "11:00"))).toBe(true);
    expect(onSaleAt([lunch], at(21, "13:59"))).toBe(true);
    expect(onSaleAt([lunch], at(21, "14:00"))).toBe(false);
    expect(onSaleAt([lunch], at(20, "12:00"))).toBe(false); // domingo
    expect(onSaleAt([], at(20, "03:00"))).toBe(true);
  });
  it("horário que passa da meia-noite pertence ao dia em que começou", () => {
    const night = parseSaleHours({ days: [5], from: "22:00", to: "02:00" })!;
    expect(onSaleAt([night], at(25, "23:00"))).toBe(true); // sexta
    expect(onSaleAt([night], at(26, "01:30"))).toBe(true);
    expect(onSaleAt([night], at(25, "01:30"))).toBe(false);
    expect(onSaleAt([night], at(26, "22:30"))).toBe(false);
  });
  it("regra vazia, quebrada ou que cobre tudo = vende sempre", () => {
    for (const raw of [null, "x", {}, { days: [] }, { days: [9] }, { days: [0, 1, 2, 3, 4, 5, 6], from: "00:00", to: "00:00" }]) expect(parseSaleHours(raw)).toBeNull();
    expect(parseSaleHours({ days: [4], from: "25:00", to: "x" })).toEqual({ days: [4], from: "00:00", to: "00:00" });
  });
  it("texto simples para o cliente", () => {
    expect(saleText([lunch])).toBe("segunda a sexta, das 11:00 às 14:00");
    expect(saleText([{ days: [0, 5, 6], from: "00:00", to: "00:00" }])).toBe("sexta a domingo");
    expect(saleText([{ days: [2, 4], from: "18:00", to: "22:00" }])).toBe("terça e quinta, das 18:00 às 22:00");
    expect(saleText([])).toBeNull();
  });
  it("agendamento só oferece horas em que o item é vendido, mesmo que seja daqui a dias", () => {
    const hours = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["09:00", "18:00"]]])));
    const thursday = parseSaleHours({ days: [4], from: "11:00", to: "13:00" })!;
    const now = at(25, "20:00"); // sexta à noite: a próxima quinta é dia 31
    const sells = (t: Date) => onSaleAt([thursday], t);
    const days = scheduleDays(hours, now, sells);
    expect(days[0]).toMatchObject({ day: "2026-12-31", times: ["11:00", "11:30", "12:00", "12:30"] });
    expect(isScheduleTime(hours, "2026-12-31|11:30", now, sells)).toBe(true);
    expect(isScheduleTime(hours, "2026-12-31|15:00", now, sells)).toBe(false);
  });
});

describe("splitCombo (editor do combo)", () => {
  const choices = [{ id: "burger", price: 2000 }, { id: "fries", price: 1500 }];
  it("separa o item que não pode mais entrar e o deixa fora da conta e do limite", () => {
    const items = [{ productId: "soda", qty: 2 }, { productId: "burger", qty: 1 }, { productId: "fries", qty: 2 }];
    const r = splitCombo(items, choices);
    expect(r.lost).toEqual([{ productId: "soda", qty: 2 }]);
    expect(r.valid.map((i) => i.productId)).toEqual(["burger", "fries"]);
    expect(r.apart).toBe(5000);
  });
  it("combo em ordem não tem item perdido", () => {
    expect(splitCombo([{ productId: "burger", qty: 2 }], choices)).toMatchObject({ lost: [], apart: 4000 });
  });
});
