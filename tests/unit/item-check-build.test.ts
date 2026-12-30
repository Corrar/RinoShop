import { describe, expect, it } from "vitest";
import type { OptionGroup } from "@/lib/cart";
import type { ChargeTrade } from "@/lib/charge-mode";
import { CHECK_SYSTEM, checkTool, cleanAnswer, itemData } from "@/lib/item-check/agent";
import { itemDigest } from "@/lib/item-check/digest";
import { answeredLook } from "@/lib/item-check/live";
import { manyOf, oneMore } from "@/lib/item-check/many";
import { checkRules } from "@/lib/item-check/rules";
import { completeFix, draftAfter, draftOf, fixForm, fixLoses, fixProduct, itemLook, lookAfter, type FixRow, type ItemRow, type ItemWrong } from "@/lib/item-check/types";
import { readCharge } from "@/components/painel/charge/form";

/* Item que vem mais de um ("Combo 2 açaís"): o cliente precisa montar cada um */

const group = (id: string, name: string, max: number, names: string[], min = 0): OptionGroup => ({ id, name, min, max, choices: names.map((n, i) => ({ id: `${id}${i}`, name: n, price: 0 })) });
const ADD = group("a", "Adicionais", 3, ["Granola", "Leite em pó", "Banana"]);
type Row = FixRow & ItemRow;
const row = (name: string, over: Partial<Row> = {}): Row => ({ name, description: "", price: 3000, priceType: "FIXED", promoPrice: null, measure: null, options: [ADD], questions: [], serves: null, leadTimeDays: null, stock: null, build: null, ...over });
const see = (r: Row, trade: ChargeTrade = "sweets") => checkRules(draftOf(r, trade));
const wrong = (r: Row, trade: ChargeTrade = "sweets"): ItemWrong => {
  const { verdict } = see(r, trade);
  if (verdict.ok) throw new Error(`devia avisar: ${r.name}`);
  return verdict;
};

describe("regra: vem mais de um e as escolhas são feitas uma vez só", () => {
  it("combo 2 açaís: o conserto é só o build, sem pergunta nenhuma", () => {
    const v = wrong(row("Combo 2 açaís"));
    expect(v).toEqual({ ok: false, confidence: "high", reason: "Vêm 2 açaís, mas o cliente monta só um.", fix: { mode: "fixed", build: { units: 2, name: "Açaí" } }, asks: [] });
  });
  it.each<[string, ChargeTrade, string, number, string]>([
    ["Combo de dois açaís 500 ml", "sweets", "Vêm 2 açaís, mas o cliente monta só um.", 2, "Açaí"],
    ["Kit 3 pizzas grandes", "food", "Vêm 3 pizzas, mas o cliente monta só uma.", 3, "Pizza"],
    ["Dupla de hambúrgueres", "food", "Vêm 2 hambúrgueres, mas o cliente monta só um.", 2, "Hambúrguer"],
    ["Leve 4 pastéis", "food", "Vêm 4 pastéis, mas o cliente monta só um.", 4, "Pastel"],
    ["Combo 2 marmitas", "food", "Vêm 2 marmitas, mas o cliente monta só uma.", 2, "Marmita"],
    ["Kit 3 camisetas", "fashion", "Vêm 3 camisetas, mas o cliente escolhe uma vez só.", 3, "Camiseta"],
  ])("%s", (name, trade, reason, units, one) => {
    const v = wrong(row(name), trade);
    expect(v.reason).toBe(reason);
    expect(v.fix.build).toEqual({ units, name: one });
  });
  it("a quantidade pode estar só na descrição", () => expect(wrong(row("Combo casal", { description: "Vem 2 açaís de 300 ml" })).fix.build).toEqual({ units: 2, name: "Açaí" }));
  it("a partir de continua a partir de", () => expect(wrong(row("Combo 2 açaís", { priceType: "FROM" })).fix).toEqual({ mode: "from", build: { units: 2, name: "Açaí" } }));
  it("sabor escrito só na descrição: a lista e o cada um entram juntos", () => {
    const v = wrong(row("Combo 2 pizzas", { description: "Sabores: calabresa, frango e mussarela", options: [] }), "food");
    expect(v.fix).toMatchObject({ mode: "fixed", build: { units: 2, name: "Pizza" }, flavors: { title: "Sabor" } });
    expect(v.fix.flavors!.items).toHaveLength(3);
  });

  it.each<[string, Partial<Row>, ChargeTrade]>([
    ["Combo 2 açaís", { build: { units: 2, name: "Açaí" } }, "sweets"],
    ["Combo 2 açaís", { build: { units: 3, name: "" } }, "sweets"],
    ["Combo 2 açaís", { comboItems: [{ id: "p1", qty: 2 }] }, "sweets"],
    ["Combo 2 açaís", { options: [] }, "sweets"],
    ["Combo 2 açaís", { requiresPrescription: true }, "retail"],
    ["Combo 2 açaís", { options: [group("s1", "Sabor do 1º açaí", 1, ["Ninho", "Morango"], 1), group("s2", "Sabor do 2º açaí", 1, ["Ninho", "Morango"], 1)] }, "sweets"],
    ["Combo 2 pizzas", { options: [group("s", "Sabor", 2, ["Calabresa", "Frango"], 2)] }, "food"],
    ["Guaraná 2 L", {}, "food"], ["Pizza 4 queijos", {}, "food"], ["Açaí 500 ml", {}, "sweets"], ["X-burguer com 2 carnes", {}, "food"], ["Combo 1 açaí + 1 suco", {}, "sweets"],
    ["Marmita", { description: "Serve 2 pessoas" }, "food"], ["Açaí com 3 acompanhamentos", {}, "sweets"], ["Combo X-tudo + refrigerante 2 L", {}, "food"], ["Combo 10 coxinhas", {}, "food"],
    ["2 sessões de massagem", {}, "beauty"],
  ])("%s %j fica como está", (name, over, trade) => {
    const v = see(row(name, over), trade).verdict;
    expect(v.ok ? null : v.fix.build ?? null).toBeNull();
  });
  it("erro de cobrança vem primeiro; arrumado, sobra o de cada um", () => {
    const r = row("Combo 2 açaís", { description: "A partir de R$ 30,00" });
    const first = wrong(r);
    expect(first.fix).toEqual({ mode: "from", price: 3000 });
    const done = fixProduct(r, first.fix, "sweets");
    if (!done.ok) throw new Error(done.message);
    expect(wrong({ ...r, ...done.data }).fix.build).toEqual({ units: 2, name: "Açaí" });
  });
});

describe("nomes no plural e no gênero", () => {
  it.each([["Açaí", "açaís", "um"], ["Pizza", "pizzas", "uma"], ["Pastel", "pastéis", "um"], ["Pão", "pães", "um"], ["Refeição", "refeições", "uma"], ["Hambúrguer", "hambúrgueres", "um"], ["Hot dog", "hot dogs", "um"], ["X-salada", "X-saladas", "um"], ["Marmitex", "marmitex", "um"], ["Unidade", "unidades", "uma"], ["Lanche", "lanches", "um"], ["Anel", "anéis", "um"]])("%s", (one, many, only) => {
    expect(manyOf(one)).toBe(many);
    expect(oneMore(one)).toBe(only);
  });
});

describe("arrumar", () => {
  const r = row("Combo 2 açaís", { stock: 5, serves: 2, promoPrice: 2500, leadTimeDays: 1 });
  it("grava o build e não mexe em mais nada", () => {
    const v = wrong(r);
    const done = completeFix(v.fix, v.asks);
    if (!done.ok) throw new Error("completo");
    const p = fixProduct(r, done.fix, "sweets");
    if (!p.ok) throw new Error(p.message);
    expect(p.data).toEqual({ price: 3000, priceType: "FIXED", promoPrice: 2500, measure: null, options: [ADD], questions: [], serves: 2, leadTimeDays: 1, stock: 5, build: { units: 2, name: "Açaí" } });
    expect(see({ ...r, ...p.data }).verdict).toEqual({ ok: true });
    expect(fixLoses(r, v.fix)).toBeNull();
  });
  it("build estragado no conserto não é gravado", () => {
    for (const build of [{ units: 9, name: "Açaí" }, { units: 1, name: "" }, { units: 2.5, name: "" }]) {
      const p = fixProduct(r, { mode: "fixed", build }, "sweets");
      expect(p.ok && p.data.build).toBeNull();
    }
    const p = fixProduct(row("Combo 2 açaís", { options: [] }), { mode: "fixed", build: { units: 2, name: "Açaí" } }, "sweets");
    expect(p.ok && p.data.build).toBeNull();
  });
  it("outro conserto mantém o build; jeito em que ele não vale, sai e é avisado", () => {
    const on = { ...r, build: { units: 2, name: "Açaí" } };
    const from = fixProduct(on, { mode: "from", price: 3000 }, "sweets");
    expect(from.ok && from.data.build).toEqual({ units: 2, name: "Açaí" });
    const qty = fixProduct(on, { mode: "qty", packs: [{ name: "Cento", units: 100, price: 9000 }] }, "sweets");
    expect(qty.ok && qty.data.build).toBeNull();
    expect(fixLoses({ promoPrice: null, stock: null, serves: null, build: on.build }, { mode: "quote" })).toBe("Sai deste item: a montagem de cada um.");
  });
  it("produto lido sem o campo segue funcionando", () => {
    const { build: _, ...old } = row("Açaí 500 ml");
    const p = fixProduct(old, { mode: "from", price: 3000 }, "sweets");
    expect(p.ok && p.data.build).toBeNull();
  });
  it("no formulário, o conserto traz o build e o resto fica igual", () => {
    const now = { ...readCharge({ price: 3000, priceType: "FIXED", measure: null, options: [ADD] }, "sweets"), questions: [], build: null };
    const next = fixForm(now, { mode: "fixed", build: { units: 2, name: "Açaí" } }, "sweets");
    expect(next.build).toEqual({ units: 2, name: "Açaí" });
    expect(next.form).toEqual(now.form);
    expect(next.rest).toEqual([ADD]);
    expect(fixForm(next, { mode: "from", price: 100 }, "sweets").build).toEqual({ units: 2, name: "Açaí" });
    expect(fixForm(next, { mode: "quote" }, "sweets").build).toBeNull();
    const { build: _, ...old } = now;
    expect("build" in fixForm(old, { mode: "fixed", price: 100 }, "sweets")).toBe(false);
  });
});

describe("antes e depois", () => {
  const d = draftOf(row("Combo 2 açaís"), "sweets");
  const fix = { mode: "fixed" as const, build: { units: 2, name: "Açaí" } };
  it("hoje não diz nada; depois mostra o que o cliente monta", () => {
    expect(itemLook(d).units).toBeUndefined();
    expect(draftAfter(d, fix).build).toEqual({ units: 2, name: "Açaí" });
    expect(lookAfter(d, fix).units).toEqual(["Açaí 1", "Açaí 2"]);
    expect(answeredLook(lookAfter(d, fix), { fix, asks: [] }, {}).units).toEqual(["Açaí 1", "Açaí 2"]);
    expect(lookAfter({ ...d, build: fix.build }, { mode: "quote" }).units).toBeUndefined();
  });
});

describe("código do conteúdo", () => {
  it("item sem build mantém o código de antes; ligar muda", () => {
    const d = draftOf(row("Combo 2 açaís"), "sweets");
    const { canBuild: _, ...old } = d;
    expect(itemDigest(d)).toBe(itemDigest(old));
    expect(itemDigest({ ...d, build: { units: 2, name: "Açaí" } })).not.toBe(itemDigest(d));
    expect(itemDigest({ ...d, build: { units: 2, name: "" } })).not.toBe(itemDigest({ ...d, build: { units: 3, name: "" } }));
  });
});

describe("IA", () => {
  const d = draftOf(row("Combo casal", { description: "São dois copos de açaí com o que você quiser" }), "sweets");
  const says = (over: Record<string, unknown> = {}) => ({ item: 1, right: false, sure: true, mode: "fixed", unit: "", price: "", choices: null, build: { units: 2, name: "Copo" }, reason: "O cliente escolhe os adicionais de um copo só.", ...over });
  const built = (draft: typeof d, raw: unknown) => {
    const v = cleanAnswer(draft, raw);
    return v.ok ? null : (v.fix.build ?? null);
  };
  it("quantidade e nome que estão escritos valem, com a nossa frase", () => {
    expect(cleanAnswer({ ...d, canBuild: { guess: null, units: [2, 3] } }, says())).toEqual({ ok: false, confidence: "medium", reason: "Vêm 2 copos, mas o cliente monta só um.", fix: { mode: "fixed", build: { units: 2, name: "Copo" } }, asks: [] });
  });
  it.each<[string, unknown]>([
    ["quantidade que não está escrita", { units: 3, name: "Copo" }], ["uma só", { units: 1, name: "Copo" }], ["sete", { units: 7, name: "Copo" }], ["quebrada", { units: 2.5, name: "Copo" }],
    ["nome que não está escrito", { units: 2, name: "Pizza" }], ["lixo", "2"], ["vazio", {}],
  ])("%s não entra", (_n, build) => expect(built(d, says({ build }))).toBeNull());
  it("resposta antiga, sem o campo, segue valendo", () => {
    const { build: _, ...old } = says();
    expect(cleanAnswer(d, old)).toEqual({ ok: true });
  });
  it.each<[string, Partial<Row>, { units: number; name: string }]>([
    ["Pizza 4 queijos", {}, { units: 4, name: "Pizza" }], ["Pizza 4 queijos", {}, { units: 4, name: "Queijo" }], ["Guaraná 2 L", {}, { units: 2, name: "Guaraná" }],
    ["Marmita", { description: "Serve 2 pessoas" }, { units: 2, name: "Marmita" }], ["Marmita", { description: "Serve 2 pessoas" }, { units: 2, name: "Pessoa" }],
    ["Açaí", { description: "Escolha 3 complementos no seu açaí" }, { units: 3, name: "Açaí" }], ["Açaí", { description: "3 complementos" }, { units: 3, name: "Complemento" }],
    ["Combo 2 açaís", { build: { units: 2, name: "Açaí" } }, { units: 2, name: "Açaí" }], ["Combo 2 açaís", { options: [] }, { units: 2, name: "Açaí" }],
    ["Combo 2 pizzas", { options: [group("s", "Sabor", 2, ["Calabresa", "Frango"], 2)] }, { units: 2, name: "Pizza" }],
  ])("mesmo que a IA diga, %s %j não vira %j", (name, over, build) => expect(built(draftOf(row(name, over), "food"), says({ build }))).toBeNull());
  it("só no preço fixo e no a partir de", () => expect(built(d, says({ mode: "quote" }))).toBeNull());
  it("o campo está no esquema e nas instruções, e o item diz o que já monta", () => {
    const item = (checkTool.input_schema.properties as { items: { items: { required: string[]; properties: Record<string, unknown> } } }).items.items;
    expect(item.required).toContain("build");
    expect(item.properties.build).toMatchObject({ anyOf: [{ type: "null" }, { required: ["units", "name"], additionalProperties: false }] });
    expect(CHECK_SYSTEM).toMatch(/- build:/);
    expect(itemData(d, 0)).not.toHaveProperty("monta_cada_um");
    expect(itemData({ ...d, build: { units: 2, name: "Copo" } }, 0)).toMatchObject({ monta_cada_um: 2 });
  });
  it("combo com quantidade que a regra não soube ler vai para a IA; item comum, não", () => {
    expect(see(row("Combo família", { description: "Acompanha 2 delícias geladas" })).doubtful).toBe(true);
    for (const name of ["Açaí 500 ml", "Pizza 4 queijos", "Guaraná 2 L"]) expect(see(row(name), "food").doubtful).toBe(false);
  });
});

describe("escolha repetida", () => {
  it("dois grupos de mesmo nome são a loja tentando separar: primeiro sai o repetido", () => {
    const twice = [group("s1", "Sabor", 1, ["Ninho", "Morango"], 1), group("s2", "sabor", 1, ["Ninho", "Morango"], 1)];
    expect(see(row("Combo 2 açaís", { options: twice })).verdict).toEqual({ ok: true });
    expect(wrong(row("Combo 2 açaís", { options: [twice[0]] })).fix.build).toEqual({ units: 2, name: "Açaí" });
  });
});
