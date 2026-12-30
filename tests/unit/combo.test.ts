import { describe, expect, it, vi } from "vitest";
import { BUILD_MAX } from "@/lib/build";
import {
  addLine, buildOrderMessage, byUnit, computeTotals, groupLabel, MAX_LINE_OPTIONS, MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, OPTION_ID_MAX, optionsText, resolveLines, resolveOptions, settleBag, unitLines, type CartProduct,
} from "@/lib/cart";
import { splitCombo } from "@/components/painel/combo-lost";
import { comboEligible, comboSaves, parseComboItems, saleView, type SaleRow } from "@/lib/combo";
import { onSaleAt, parseSaleHours, saleText } from "@/lib/sale-hours";
import { isScheduleTime, scheduleDays } from "@/lib/scheduled-order";

const row = (over: Partial<SaleRow> & { id: string }): SaleRow => ({
  name: over.id, description: "", price: 1000, promoPrice: null, priceType: "FIXED", available: true, stock: null, leadTimeDays: null,
  requiresPrescription: false, options: [], questions: [], comboItems: [], build: null, saleHours: null, ...over,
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

describe("item que vem mais de um", () => {
  const choice = (id: string, name: string, price = 0, more = {}) => ({ id, name, price, ...more });
  const flavor = { id: "sab", name: "Sabor", min: 1, max: 1, choices: [choice("trad", "Tradicional"), choice("nin", "Ninho", 200)] };
  const extras = { id: "ad", name: "Adicionais", min: 0, max: 3, choices: [choice("gra", "Granola"), choice("nut", "Nutella", 300)] };
  const two = (over: Partial<SaleRow> = {}) => row({ id: "two", name: "Combo 2 açaís", price: 2500, options: [flavor, extras], build: { units: 2, name: "Açaí" }, ...over });
  const view = (p: SaleRow) => saleView(p, map(p), "food");
  const product = (p: SaleRow): CartProduct => {
    const v = view(p);
    return { id: p.id, name: p.name, price: p.price, promoPrice: p.promoPrice, available: v.available, options: v.options, gone: v.gone, asks: v.asks };
  };
  const products = (p: SaleRow) => new Map([[p.id, product(p)]]);

  it("repete as escolhas por unidade; o preço é o do conjunto e o adicional pago soma em cada uma", () => {
    const v = view(two());
    expect(v.options.map((g) => [g.id, g.name, g.unit, g.min, g.max])).toEqual([
      ["m1-sab", "Açaí 1: Sabor", "Açaí 1", 1, 1], ["m1-ad", "Açaí 1: Adicionais", "Açaí 1", 0, 2],
      ["m2-sab", "Açaí 2: Sabor", "Açaí 2", 1, 1], ["m2-ad", "Açaí 2: Adicionais", "Açaí 2", 0, 2],
    ]);
    expect(v).toMatchObject({ parts: [], apart: 0, build: { units: 2, name: "Açaí" } });
    // falta o sabor do segundo
    expect(resolveOptions(v.options, ["m1-trad", "m1-nut"]).ok).toBe(false);
    const lines = addLine([], "two", 2, "", ["m1-trad", "m1-nut", "m2-nin", "m2-gra", "m2-nut"]);
    const [l] = resolveLines(lines, products(two()));
    // 2500 + 300 + 200 + 300, e dois combos são tudo em dobro
    expect(l).toMatchObject({ unitPrice: 3300, qty: 2, lineTotal: 6600, extras: 600 });
    expect(l.chosen).toEqual([
      { id: "m1-trad", group: "Açaí 1: Sabor", unit: "Açaí 1", name: "Tradicional", price: 0 },
      { id: "m1-nut", group: "Açaí 1: Adicionais", unit: "Açaí 1", name: "Nutella", price: 300 },
      { id: "m2-nin", group: "Açaí 2: Sabor", unit: "Açaí 2", name: "Ninho", price: 200 },
      { id: "m2-gra", group: "Açaí 2: Adicionais", unit: "Açaí 2", name: "Granola", price: 0 },
      { id: "m2-nut", group: "Açaí 2: Adicionais", unit: "Açaí 2", name: "Nutella", price: 300 },
    ]);
  });

  it("tamanho com preço próprio soma em cada unidade", () => {
    const sizes = { id: "tam", name: "Tamanho", role: "flavor", choices: [choice("p", "300 ml"), choice("g", "500 ml", 400)] };
    const v = view(two({ options: [sizes] }));
    expect(v.options.every((g) => g.role === undefined && g.min === 1 && g.max === 1)).toBe(true);
    expect(resolveOptions(v.options, ["m1-g", "m2-g"])).toMatchObject({ ok: true, extra: 800 });
    expect(resolveOptions(v.options, ["m1-p", "m2-g"])).toMatchObject({ ok: true, extra: 400 });
  });

  it("sabores da descrição viram escolha por unidade; o que o cliente escreve continua uma pergunta só", () => {
    const listed = view(two({ options: [extras], description: "Sabores: morango, uva" }));
    expect(listed.options.map((g) => g.name)).toEqual(["Açaí 1: Adicionais", "Açaí 1: sabor", "Açaí 2: Adicionais", "Açaí 2: sabor"]);
    expect(listed.options[3]).toMatchObject({ min: 1, max: 1, unit: "Açaí 2", choices: [{ name: "Morango" }, { name: "Uva" }] });
    expect(listed.asks).toEqual([]);
    const typed = view(two({ options: [extras], description: "Consulte os sabores" }));
    expect(typed.options).toHaveLength(2);
    expect(typed.asks).toHaveLength(1);
  });

  it("o que acabou, o que falta, o estoque e os ids antigos seguem certos", () => {
    const sold = { ...flavor, choices: [choice("trad", "Tradicional", 0, { off: true }), choice("nin", "Ninho", 200, { was: ["v1", "v2"] })] };
    const v = view(two({ options: [sold, extras], stock: 4 }));
    expect(v).toMatchObject({ available: true, stock: 4, short: [] });
    expect(v.options[0].choices).toMatchObject([{ id: "m1-nin", was: ["m1-v1", "m1-v2"] }]);
    expect(v.gone).toEqual([{ id: "m1-trad", name: "Tradicional" }, { id: "m2-trad", name: "Tradicional" }]);
    expect(resolveOptions(v.options, ["m1-v2", "m2-nin"])).toMatchObject({ ok: true, ids: ["m1-nin", "m2-nin"] });
    const none = { ...flavor, choices: flavor.choices.map((c) => ({ ...c, off: true })) };
    expect(view(two({ options: [none, extras] }))).toMatchObject({ available: false, short: ["Sabor"] });
    // acabou só depois de ir para a sacola: pede outra, nas duas unidades
    const lines = addLine([], "two", 1, "", ["m1-trad", "m2-nin"]);
    expect(settleBag(lines, products(two({ options: [sold, extras] })))).toMatchObject({ lines, waiting: true, text: "Tradicional acabou. Escolha de novo em Combo 2 açaís, na sacola." });
  });

  it("estragado ou num item em que não faz sentido, vale como item comum", () => {
    for (const over of [{ build: { units: 9 } }, { build: null }, { measure: { unit: "kg", min: 1000, step: 500, weigh: true } }, { priceType: "QUOTE" }] as Partial<SaleRow>[]) {
      const v = view(two(over));
      expect(v.options.map((g) => g.id), JSON.stringify(over)).toEqual(["sab", "ad"]);
      expect(v.build).toBeNull();
    }
    expect(saleView(two(), map(two()), "service").build).toBeNull();
    // ligado a outros itens, vale a lista
    const c = two({ comboItems: [{ productId: "fries", qty: 1 }] });
    expect(saleView(c, map(c, fries), "food")).toMatchObject({ build: null, parts: [{ name: "Batata" }] });
  });

  it("dentro de um combo, cada unidade dele também se monta", () => {
    const c = combo([{ productId: "two", qty: 1 }, { productId: "fries", qty: 1 }]);
    const v = saleView(c, map(c, two({ options: [flavor] }), fries), "food");
    expect(v.options.map((g) => g.name)).toEqual(["Vem com", "Açaí 1: Sabor", "Açaí 2: Sabor", "Vem com"]);
    expect(new Set(v.options.flatMap((g) => g.choices.map((x) => x.id))).size).toBe(6);
  });

  it("no combo ligado cada unidade tem o seu nome, mesmo com dois produtos iguais", () => {
    const acai = (id: string, name = "Açaí") => row({ id, name, options: [flavor] });
    const names = (items: unknown, ...rows: SaleRow[]) => {
      const c = combo(items);
      return saleView(c, map(c, ...rows), "food").options.flatMap((g) => g.unit ?? []);
    };
    expect(names([{ productId: "a", qty: 1 }], acai("a"))).toEqual(["Açaí"]);
    expect(names([{ productId: "a", qty: 2 }], acai("a"))).toEqual(["Açaí 1", "Açaí 2"]);
    expect(names([{ productId: "a", qty: 1 }, { productId: "b", qty: 2 }], acai("a"), acai("b", "açaí "))).toEqual(["Açaí 1", "açaí 2", "açaí 3"]);
    // um produto que já se chama "Açaí 1"
    const mixed = names([{ productId: "a", qty: 2 }, { productId: "b", qty: 1 }], acai("a"), acai("b", "Açaí 1"));
    expect(mixed).toEqual(["Açaí 2", "Açaí 3", "Açaí 1"]);
  });

  describe("sacola de antes de ligar", () => {
    const plain = (over: Partial<SaleRow> = {}) => two({ build: null, ...over });
    it("fica na sacola e pede para escolher de novo", () => {
      const lines = addLine([], "two", 1, "sem leite", ["trad", "gra"]);
      expect(resolveLines(lines, products(plain()))[0].needsOptions).toBeUndefined();
      const now = products(two());
      expect(settleBag(lines, now)).toEqual({ lines, waiting: true, text: "O jeito de montar mudou. Escolha de novo em Combo 2 açaís, na sacola." });
      // o que já estava escolhido vira o primeiro, para a pessoa só completar
      expect(resolveLines(lines, now)[0]).toMatchObject({ needsOptions: "O jeito de montar mudou", options: ["m1-trad", "m1-gra"], note: "sem leite" });
    });
    it("com tudo opcional também: nada segue calado", () => {
      const now = products(two({ options: [extras] }));
      const lines = addLine([], "two", 1, "", ["gra"]);
      expect(resolveLines(lines, now)[0].needsOptions).toBe("O jeito de montar mudou");
      expect(settleBag(lines, now)?.waiting).toBe(true);
      // escolheu de novo: segue
      expect(settleBag(addLine([], "two", 1, "", ["m1-gra"]), now)).toBeNull();
    });
    it("o sabor respondido na observação também precisa ser escolhido", () => {
      const over = { options: [], description: "Sabores: morango, uva" };
      const lines = addLine([], "two", 1, "Sabor: Uva");
      expect(resolveLines(lines, products(plain(over)))[0].needsOptions).toBeUndefined();
      const on = products(two(over));
      expect(resolveLines(lines, on)[0].needsOptions).toBe("O jeito de montar mudou");
      // e ao desligar depois de montado
      const built = addLine([], "two", 1, "", on.get("two")!.options!.map((g) => g.choices[0].id));
      expect(settleBag(built, on)).toBeNull();
      expect(resolveLines(built, products(plain(over)))[0]).toMatchObject({ needsOptions: "O jeito de montar mudou", options: [] });
    });
    it("mudar quantos vêm, ou desligar, também pede", () => {
      const lines = addLine([], "two", 1, "", ["m1-trad", "m2-nin"]);
      expect(resolveLines(lines, products(two({ build: { units: 3, name: "Açaí" } })))[0]).toMatchObject({ needsOptions: "O jeito de montar mudou", options: ["m1-trad", "m2-nin"] });
      expect(resolveLines(lines, products(plain()))[0]).toMatchObject({ needsOptions: "O jeito de montar mudou", options: ["trad"] });
      const three = addLine([], "two", 1, "", ["m1-trad", "m2-nin", "m3-nin"]);
      expect(resolveLines(three, products(two()))[0]).toMatchObject({ needsOptions: "O jeito de montar mudou", options: ["m1-trad", "m2-nin"] });
      // trocar só o nome da unidade não muda nada
      expect(settleBag(lines, products(two({ build: { units: 2, name: "Copo" } })))).toBeNull();
    });
    it("com tudo opcional, a sacola guarda quantos havia para montar e avisa quando muda", () => {
      const now = (units: number) => products(two({ options: [extras], build: { units, name: "Açaí" } }));
      const lines = addLine([], "two", 1, "", ["m1-gra"], undefined, undefined, undefined, 2);
      expect(lines[0].steps).toBe(2);
      expect(settleBag(lines, now(2))).toBeNull();
      expect(settleBag(lines, now(3))).toMatchObject({ waiting: true, text: "O jeito de montar mudou. Escolha de novo em Combo 2 açaís, na sacola." });
      expect(resolveLines(lines, now(3))[0]).toMatchObject({ needsOptions: "O jeito de montar mudou", options: ["m1-gra"], steps: 2 });
      // sem nada escolhido não há o que rever; sacola antiga não tem o número e segue valendo
      expect(settleBag(addLine([], "two", 1, "", [], undefined, undefined, undefined, 2), now(3))).toBeNull();
      expect(settleBag(addLine([], "two", 1, "", ["m1-gra"]), now(3))).toBeNull();
    });
    it("escolha apagada do cardápio continua tirando o item, como sempre", () => {
      const lines = addLine([], "two", 1, "", ["sumiu"]);
      expect(settleBag(lines, products(two()))).toMatchObject({ lines: [], text: "Combo 2 açaís saiu da sacola porque não está mais disponível como antes." });
      expect(resolveLines(lines, products(two()))).toEqual([]);
    });
  });

  describe("mostrar por unidade", () => {
    it("separa o que vem no combo, cada unidade e o resto", () => {
      const c = combo([{ productId: "burger", qty: 2 }, { productId: "fries", qty: 1 }], { options: [{ id: "mo", name: "Molho", min: 0, max: 1, choices: [choice("bar", "Barbecue")] }] });
      const v = saleView(c, map(c, burger, fries), "food");
      const { chosen } = resolveOptions(v.options, ["c0u0-mal", "c0u1-bem", "bar"]);
      const parts = byUnit(chosen);
      expect(parts.fixed.map((o) => o.name)).toEqual(["2× X-Burguer", "1× Batata"]);
      expect(parts.units.map((u) => [u.name, u.options.map((o) => o.name)])).toEqual([["X-Burguer 1", ["Mal passado"]], ["X-Burguer 2", ["Bem passado"]]]);
      expect(parts.rest.map((o) => o.name)).toEqual(["Barbecue"]);
      // o que é do combo todo vem antes, como no quadro e no papel
      expect(unitLines(chosen)).toEqual(["2× X-Burguer, 1× Batata, Barbecue", "X-Burguer 1: Mal passado", "X-Burguer 2: Bem passado"]);
    });
    it("na mensagem do WhatsApp cada unidade vai na sua linha", () => {
      const lines = resolveLines(addLine([], "two", 1, "", ["m1-trad", "m1-gra", "m2-nin"]), products(two()));
      const totals = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null });
      const text = buildOrderMessage({ storeName: "Açaí da Praça", lines, totals, mode: "PICKUP", customer: { name: "Ana" }, payment: "PIX" });
      expect(text).toContain("1x Combo 2 açaís — R$ 27,00\n   Açaí 1: Tradicional, Granola\n   Açaí 2: Ninho\n");
      // o que ficou sem nada também é dito: a loja faz os dois
      const free = resolveLines(addLine([], "two", 1, "", ["m2-gra"]), products(two({ options: [extras] })));
      const bare = resolveLines(addLine([], "two", 1, "", []), products(two({ options: [extras] })));
      const say = (l: typeof free) => buildOrderMessage({ storeName: "Açaí da Praça", lines: l, totals, mode: "PICKUP", customer: { name: "Ana" }, payment: "PIX" });
      expect(say(free)).toContain("\n   Açaí 1: sem escolhas\n   Açaí 2: Granola\n");
      expect(say(bare)).not.toContain("Açaí 1");
    });
    it("pedido antigo aparece como sempre, e o gravado torto não quebra", () => {
      const old = [{ id: "vem_0", group: "Vem com", name: "2× X-Burguer" }, { id: "c0u0-mal", group: "X-Burguer 1: Ponto", name: "Mal passado" }];
      expect(unitLines(old)).toEqual([optionsText(old)]);
      expect(unitLines([])).toEqual([]);
      for (const unit of [undefined, null, 3, "", "  ", {}]) expect(byUnit([{ name: "Granola", unit }]), String(unit)).toEqual({ fixed: [], units: [], rest: [{ name: "Granola", unit }] });
    });
    it("nome do grupo sem a unidade", () => {
      expect(groupLabel("Açaí 1: Sabor", "Açaí 1")).toBe("Sabor");
      expect(groupLabel("Refrigerante lata 1: sabor", "Refrigerante lata 1")).toBe("Sabor");
      expect(groupLabel("Ponto: carne", undefined)).toBe("Ponto: carne");
      expect(groupLabel("Sabor", "Açaí 1")).toBe("Sabor");
    });
  });

  it("seis unidades cheias cabem no limite de escolhas da linha e no tamanho do id", () => {
    const id = (g: number, n: number) => `${"x".repeat(18)}${g}-${n}`;
    const full = Array.from({ length: MAX_OPTION_GROUPS }, (_, g) => ({
      id: id(g, 99), name: `Grupo ${g}`, min: 0, max: MAX_OPTION_CHOICES, choices: Array.from({ length: MAX_OPTION_CHOICES }, (_, n) => choice(id(g, n), `E ${g} ${n}`)),
    }));
    const p = two({ options: full, build: { units: BUILD_MAX, name: "" } });
    const all = view(p).options.flatMap((g) => g.choices.map((c) => c.id));
    expect(all).toHaveLength(BUILD_MAX * MAX_OPTION_GROUPS * MAX_OPTION_CHOICES);
    expect(MAX_LINE_OPTIONS).toBeGreaterThan(all.length);
    expect(Math.max(...all.map((x) => x.length))).toBeLessThanOrEqual(OPTION_ID_MAX);
    const [l] = resolveLines(addLine([], "two", 1, "", all), products(p));
    expect(l.chosen).toHaveLength(all.length);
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
