import { editable } from "@/components/painel/guide/guide-state";
import { describe, expect, it } from "vitest";
import { chargeMode, type ChargeTrade } from "@/lib/charge-mode";
import type { ItemFix } from "@/lib/item-check/types";
import { pickProduct, readPick } from "@/lib/store-guide/pick";
import { MEDICINE_NAME } from "@/lib/store-guide/words";
import type { GuidePick } from "@/lib/store-guide/types";

const ask = (key = "price", required = true) => ({ key, label: "Qual é o preço?", kind: "money" as const, required });
const pick = (fix: ItemFix, over: Partial<GuidePick> = {}): GuidePick => ({ name: "Bolo", description: "", section: "", fix, asks: [], answers: {}, minutes: null, leadDays: null, ...over });
const go = (p: unknown, trade: ChargeTrade = "sweets") => {
  const read = readPick(p, trade);
  return read ? pickProduct(read, trade) : null;
};
const good = (p: unknown, trade?: ChargeTrade) => {
  const r = go(p, trade);
  if (!r?.ok) throw new Error(JSON.stringify(r));
  return r.data;
};

describe("readPick: nada que o navegador manda vale sem conferir", () => {
  it.each<[string, unknown]>([
    ["nada", null], ["texto", "x"], ["lista", []], ["vazio", {}], ["sem conserto", { name: "Bolo", fix: null }], ["jeito que não existe", pick({ mode: "gratis" } as never)],
    ["preço negativo", pick({ mode: "fixed", price: -1 })], ["preço zero", pick({ mode: "fixed", price: 0 })], ["preço quebrado", pick({ mode: "fixed", price: 0.5 })], ["preço NaN", pick({ mode: "fixed", price: Number.NaN })], ["preço alto demais", pick({ mode: "fixed", price: 100_000_001 })], ["preço em texto", pick({ mode: "fixed", price: "12" } as never)],
    ["medida que não existe", pick({ mode: "measure", unit: "arroba" } as never)], ["hora numa loja de doces", pick({ mode: "measure", unit: "hora" })],
    ["quantidade zero", pick({ mode: "qty", packs: [{ name: "x", units: 0, price: 1 }] })], ["quantidade repetida", pick({ mode: "qty", packs: [{ name: "A", units: 10, price: 1 }, { name: "B", units: 10, price: 1 }] })], ["quantidade sem nome", pick({ mode: "qty", packs: [{ name: "", units: 10, price: 1 }] })],
    ["quantidades demais", pick({ mode: "qty", packs: Array.from({ length: 30 }, (_, i) => ({ name: `${i}`, units: i + 1, price: 1 })) })],
    ["sabores demais", pick({ mode: "fixed", price: 100, flavors: { title: "Sabor", items: Array.from({ length: 21 }, (_, i) => ({ name: `S${i}` })), max: 1 } })],
    ["sabor repetido", pick({ mode: "fixed", price: 100, flavors: { title: "Sabor", items: [{ name: "Uva" }, { name: "uva" }], max: 1 } })],
    ["pergunta de quantidade que não existe", pick({ mode: "fixed" }, { asks: [ask("pack:9")] })], ["pergunta inventada", pick({ mode: "fixed" }, { asks: [ask("promoPrice")] })], ["pergunta repetida", pick({ mode: "fixed" }, { asks: [ask(), ask()] })],
    ["resposta que não é texto", pick({ mode: "fixed" }, { asks: [ask()], answers: { price: 5 } as never })], ["resposta gigante", pick({ mode: "fixed" }, { asks: [ask()], answers: { price: "9".repeat(5000) } })],
    ["nome que não é texto", pick({ mode: "fixed", price: 1 }, { name: 7 as never })], ["descrição gigante", pick({ mode: "fixed", price: 1 }, { description: "x".repeat(1001) })], ["seção gigante", pick({ mode: "fixed", price: 1 }, { section: "x".repeat(41) })],
  ])("%s", (_n, raw) => expect(readPick(raw, "sweets")).toBeNull());

  it("campos a mais somem e __proto__ não passa", () => {
    const raw = JSON.parse('{"name":"Bolo","description":"","section":"","fix":{"mode":"fixed","price":500,"stock":9},"asks":[],"answers":{"__proto__":"x","toString":"y"},"minutes":null,"leadDays":null,"featured":true,"storeId":"x"}');
    const p = readPick(raw, "sweets")!;
    expect(Object.keys(p).sort()).toEqual(["answers", "asks", "description", "fix", "leadDays", "minutes", "name", "section"]);
    expect(p.fix).toEqual({ mode: "fixed", price: 500 });
    expect(p.answers).toEqual({});
  });
  it("tempo e prazo fora do limite ficam em branco", () => {
    expect(readPick(pick({ mode: "fixed", price: 1 }, { minutes: 9999, leadDays: 9999 }), "sweets")).toMatchObject({ minutes: null, leadDays: null });
    expect(readPick(pick({ mode: "fixed", price: 1 }, { minutes: 40 }), "beauty")).toMatchObject({ minutes: null });
  });
});

describe("pickProduct: vira produto pelas regras do cadastro", () => {
  it("cada jeito", () => {
    expect(good(pick({ mode: "fixed" }, { name: "  Fatia   de bolo ", asks: [ask()], answers: { price: "12,50" } }))).toMatchObject({ name: "Fatia de bolo", price: 1250, priceType: "FIXED", measure: null, options: [], questions: [] });
    expect(good(pick({ mode: "from", price: 9000 }))).toMatchObject({ price: 9000, priceType: "FROM" });
    expect(good(pick({ mode: "measure", unit: "kg", price: 6000 }, { leadDays: 3 }))).toMatchObject({ price: 6000, measure: { unit: "kg" }, leadTimeDays: 3 });
    const q = good(pick({ mode: "quote" }, { name: "Mesa de festa", leadDays: 5 }));
    // o prazo do orçamento sai na resposta da loja
    expect(q).toMatchObject({ price: 0, priceType: "QUOTE", leadTimeDays: null });
    expect(q.questions.length).toBeGreaterThan(0);
    const packs = good(pick({ mode: "qty", packs: [{ name: "Meio cento", units: 50 }, { name: "Cento", units: 100 }] }, { asks: [ask("pack:50", false), ask("pack:100")], answers: { "pack:100": "130" } }));
    expect(chargeMode(packs)).toBe("qty");
    expect(packs).toMatchObject({ price: 13_000 });
    expect(packs.options[0].choices.map((c) => c.name)).toEqual(["Cento"]);
  });
  it("quantidades: a menor é o preço, as outras somam a diferença", () => {
    const q = good(pick({ mode: "qty", packs: [{ name: "Meio cento", units: 50 }, { name: "Cento", units: 100 }] }, { asks: [ask("pack:50", false), ask("pack:100")], answers: { "pack:50": "75", "pack:100": "130" } }));
    expect(q.price).toBe(7500);
    expect(q.options[0].choices.map((c) => c.price)).toEqual([0, 5500]);
  });
  it("lista de escolha, com e sem preço, separada por vírgula e por e", () => {
    const f = { title: "Sabor", items: [], max: 3 };
    const names = { key: "flavors", label: "Quais?", kind: "names" as const, required: true };
    expect(good(pick({ mode: "fixed", price: 1500, flavors: f }, { asks: [names], answers: { flavors: "Ninho, Morango e Uva" } })).options).toMatchObject([{ name: "Sabor", max: 3, choices: [{ name: "Ninho" }, { name: "Morango" }, { name: "Uva" }] }]);
    expect(good(pick({ mode: "fixed", price: 1500, flavors: f }, { asks: [names], answers: { flavors: "Ninho e Morango" } })).options[0].choices).toHaveLength(2);
    expect(good(pick({ mode: "fixed", price: 1500, flavors: f }, { asks: [names], answers: { flavors: "Queijo e presunto, Frango e catupiry" } })).options[0].choices).toHaveLength(2);
    // nome digitado duas vezes entra uma só
    expect(good(pick({ mode: "fixed", price: 1500, flavors: f }, { asks: [names], answers: { flavors: "Ninho, Morango e Ninho" } })).options[0].choices.map((c) => c.name)).toEqual(["Ninho", "Morango"]);
    const sized = good(pick({ mode: "fixed", flavors: { title: "Tamanho", items: [{ name: "P", price: 1500 }, { name: "G", price: 2000 }], max: 1 } }));
    expect(sized.price).toBe(1500);
    expect(sized.options[0]).toMatchObject({ role: "flavor", choices: [{ name: "P", price: 0 }, { name: "G", price: 500 }] });
  });
  it("serviço: duração sim, encomenda não; loja de produto, o contrário", () => {
    const p = pick({ mode: "fixed", price: 4000 }, { minutes: 45, leadDays: 3 });
    expect(good(p, "beauty")).toMatchObject({ durationMin: 45, leadTimeDays: null });
    expect(good(p, "sweets")).toMatchObject({ durationMin: null, leadTimeDays: 3 });
    // por hora o tempo é o que o cliente pede
    expect(good(pick({ mode: "measure", unit: "hora", price: 8000 }, { minutes: 60 }), "other")).toMatchObject({ durationMin: null, measure: { unit: "hora" } });
  });
  it("diz o erro no campo certo", () => {
    expect(go(pick({ mode: "fixed" }, { asks: [ask()] }))).toEqual({ ok: false, errors: { price: "Coloque o preço." } });
    expect(go(pick({ mode: "fixed" }, { asks: [ask()], answers: { price: "abc" } }))).toMatchObject({ ok: false, errors: { price: expect.any(String) } });
    expect(go(pick({ mode: "fixed", price: 1 }, { name: " " }))).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
    expect(go(pick({ mode: "fixed" }, { name: "x".repeat(81), asks: [ask()] }))).toMatchObject({ errors: { name: expect.stringContaining("80"), price: expect.any(String) } });
    expect(go(pick({ mode: "fixed", price: 100, flavors: { title: "Sabor", items: [], max: 1 } }, { asks: [{ key: "flavors", label: "Quais?", kind: "names", required: true }], answers: { flavors: "Uva" } }))).toMatchObject({ errors: { flavors: expect.any(String) } });
  });
  it("pergunta que a tela deixou de mandar, ou mandou como opcional, continua valendo", () => {
    expect(go(pick({ mode: "fixed" }))).toEqual({ ok: false, errors: { price: "Coloque o preço." } });
    expect(go(pick({ mode: "fixed" }, { asks: [ask("price", false)] }))).toEqual({ ok: false, errors: { price: "Coloque o preço." } });
    expect(go(pick({ mode: "measure", unit: "kg" }))).toMatchObject({ errors: { price: expect.any(String) } });
    expect(go(pick({ mode: "fixed", price: 100, flavors: { title: "Sabor", items: [], max: 1 } }))).toMatchObject({ errors: { flavors: expect.any(String) } });
    expect(go(pick({ mode: "qty", packs: [{ name: "Cento", units: 100 }] }))).toMatchObject({ errors: { "pack:100": expect.any(String) } });
    expect(readPick(pick({ mode: "qty" }), "sweets")).toBeNull();
  });
  it("não mexe no que recebeu", () => {
    const p = pick({ mode: "fixed" }, { asks: [ask()], answers: { price: "5" } });
    const copy = structuredClone(p);
    go(p);
    expect(p).toEqual(copy);
  });
});

describe("preço lido que a loja corrige na tela", () => {
  it("cada quantidade volta com o valor do campo, corrigido ou não", () => {
    const shown = editable({ id: "a", name: "Coxinha", description: "", section: "", why: "", exists: false, existsId: null, minutes: null, leadDays: null, fix: { mode: "qty", packs: [{ name: "Meio cento", units: 50, price: 7000 }, { name: "Cento", units: 100, price: 13000 }] }, asks: [] });
    const made = good(JSON.parse(JSON.stringify(pick(shown.fix, { name: "Coxinha", asks: shown.asks, answers: { "pack:100": "120" } }))));
    // o preço do item é o da primeira; a outra guarda a diferença
    expect(made.price).toBe(7000);
    expect(made.options[0].choices.map((c) => [c.units, made.price + c.price])).toEqual([[50, 7000], [100, 12000]]);
  });
});

describe("última trava antes de gravar", () => {
  it("nome trocado para um remédio na tela não é gravado por aqui", () => {
    expect(go(pick({ mode: "fixed", price: 3000 }, { name: "Clonazepam 2mg" }), "retail")).toEqual({ ok: false, errors: { name: expect.stringMatching(/receita/) } });
    // a área muda de nome conforme a loja: o aviso não cita uma que ela não tem
    expect(MEDICINE_NAME).not.toMatch(/Produtos/);
    expect(go(pick({ mode: "fixed", price: 3000, flavors: { title: "Opção", items: [{ name: "Amoxicilina" }, { name: "Soro" }], max: 1 } }, { name: "Genéricos" }), "retail")).toMatchObject({ ok: false, errors: { name: expect.stringMatching(/receita/) } });
    expect(good(pick({ mode: "fixed", price: 3000 }, { name: "Fralda" }), "retail").name).toBe("Fralda");
  });
  it("na farmácia, nome que não se conhece vai pelo cadastro comum", () => {
    const p = readPick(pick({ mode: "fixed", price: 3000 }, { name: "Zumbarex" }), "retail")!;
    expect(pickProduct(p, "retail", { pharmacy: true })).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
    expect(pickProduct(p, "retail").ok).toBe(true);
    expect(pickProduct({ ...p, name: "Shampoo infantil" }, "retail", { pharmacy: true }).ok).toBe(true);
  });
  it("metade de emoji não chega ao banco em campo nenhum", () => {
    const half = "\ud83d";
    const names = { key: "flavors", label: "Quais?", kind: "names" as const, required: true };
    const made = good(pick({ mode: "fixed", price: 1500, flavors: { title: "Sabor", items: [], max: 1 } }, { name: `Bolo ${half}`, description: `Macio ${half}`, section: `Bolos ${half}`, asks: [names], answers: { flavors: `${"a".repeat(59)}\u{1f353}, morango` } }));
    expect(JSON.stringify(made)).not.toMatch(/\\ud/i);
    expect(made).toMatchObject({ name: "Bolo", section: "Bolos" });
    expect(made.options[0].choices).toHaveLength(2);
    expect(JSON.stringify(good(pick({ mode: "fixed", price: 1500, flavors: { title: "Sabor", items: [{ name: `Uva${half}` }, { name: "Limão" }], max: 1 } })))).not.toMatch(/\\ud/i);
  });
  it("emoji inteiro continua", () => expect(good(pick({ mode: "fixed", price: 100 }, { name: "Bolo \u{1f353}" })).name).toBe("Bolo \u{1f353}"));
});
