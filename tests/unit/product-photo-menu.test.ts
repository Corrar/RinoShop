import { afterEach, describe, expect, it, vi } from "vitest";
import { readMenu, rowIssue } from "@/lib/product-photo/client";
import { validatePhotoRows, cleanPhotoReading, type PhotoRow } from "@/lib/product-photo/rows";

const row = (key: string, name: string, over: Partial<PhotoRow> = {}): PhotoRow => ({ key, name, price: "10,00", priceType: "FIXED", description: "", section: "Lanches", unsure: false, ...over });
const reading = { items: [row("r0", "X-Tudo")], groups: [], unread: 0, cut: false, ticket: "t1" };
const checked = { items: [row("r0", "X-Tudo", { price: "12,00" })], groups: [], questions: [], look: [], fixed: 1, guarded: false };
const reply = (status: number, json: unknown) => new Response(JSON.stringify(json), { status });
const server = (...answers: (Response | Error)[]) => {
  const f = vi.fn(async (url: string, init: RequestInit) => {
    void url;
    void init;
    const a = answers.shift()!;
    if (a instanceof Error) throw a;
    return a;
  });
  vi.stubGlobal("fetch", f);
  return f;
};
const sent = (f: ReturnType<typeof server>, i: number) => JSON.parse(f.mock.calls[i][1].body as string);
afterEach(() => vi.unstubAllGlobals());

describe("readMenu", () => {
  it("lê, confere e avisa cada etapa de verdade", async () => {
    const f = server(reply(200, reading), reply(200, checked));
    const steps: string[] = [];
    const r = await readMenu(["foto"], { signal: new AbortController().signal, onStep: (s) => steps.push(s) });
    expect(steps).toEqual(["reading", "checking"]);
    expect(f.mock.calls.map((c) => c[0])).toEqual(["/api/product-photo", "/api/product-photo/conferir"]);
    expect(sent(f, 1)).toMatchObject({ images: ["foto"], tickets: ["t1"], draft: { items: reading.items, groups: [] } });
    expect(r).toMatchObject({ checked: true, items: checked.items, session: { files: ["foto"], tickets: ["t1"] } });
  });
  it("conferência fora do ar: segue com a leitura, sem erro", async () => {
    for (const bad of [reply(502, { error: "x" }), new Error("rede"), reply(200, { nada: 1 })]) {
      server(reply(200, reading), bad);
      expect(await readMenu(["foto"], { signal: new AbortController().signal })).toMatchObject({ checked: false, items: reading.items, questions: [] });
    }
  });
  it("leitura que falha devolve o erro; cancelar no meio não mostra nada", async () => {
    server(reply(429, { error: "Muitas leituras" }));
    expect(await readMenu(["foto"], { signal: new AbortController().signal })).toEqual({ error: "Muitas leituras" });
    const ctrl = new AbortController();
    server(reply(200, reading), new Error("abort"));
    expect(await readMenu(["foto"], { signal: ctrl.signal, onStep: (s) => s === "checking" && ctrl.abort() })).toEqual({ error: "" });
  });
  it("mais fotos depois: confere todas juntas e protege o que a pessoa corrigiu", async () => {
    const f = server(reply(200, { ...reading, items: [row("r0", "X-Egg")], ticket: "t2" }), reply(200, checked));
    await readMenu(["b"], { signal: new AbortController().signal, current: { items: [row("r0", "X-Tudo")], groups: [] }, session: { files: ["a"], tickets: ["t1"], units: 1 }, kept: ["r0"] });
    expect(sent(f, 0)).toEqual({ images: ["b"] });
    expect(sent(f, 1)).toMatchObject({ images: ["a", "b"], tickets: ["t1", "t2"], kept: ["r0"] });
    expect(sent(f, 1).draft.items.map((r: PhotoRow) => r.name)).toEqual(["X-Tudo", "X-Egg"]);
  });
  it("passou do que cabe conferir junto: confere só as novas; o que a pessoa tirou não volta", async () => {
    const f = server(reply(200, { ...reading, items: [row("r0", "X-Egg")], ticket: "t2", units: 3 }), reply(200, { ...checked, items: [row("r0", "X-Egg")] }));
    const current = { items: [row("r0", "X-Tudo")], groups: [] };
    const signal = new AbortController().signal;
    const r = await readMenu(["b"], { signal, current, session: { files: ["a"], tickets: ["t1"], units: 3 } });
    expect(sent(f, 1)).toMatchObject({ images: ["b"], tickets: ["t2"] });
    expect(r).toMatchObject({ checked: true, session: null, items: [{ name: "X-Tudo" }, { name: "X-Egg" }] });
    server(reply(200, reading), reply(200, { ...checked, items: [row("r0", "X-Tudo"), row("c0", "Suco")] }));
    expect(await readMenu(["a"], { signal, gone: ["suco"] })).toMatchObject({ items: [{ name: "X-Tudo" }] });
  });
  it("pergunta da leitura nova acompanha a chave da lista juntada", async () => {
    const q = { id: "price:r0", kind: "price", text: "Quanto custa?", answers: [{ label: "Sob consulta", effect: { to: "quote", row: "r0" } }], input: "price", about: { row: "r0" } };
    server(reply(200, { ...reading, items: [row("r0", "X-Egg", { price: "" })], ticket: "t2" }), reply(200, { ...checked, items: [row("r0", "X-Egg", { price: "" })], questions: [q] }));
    const r = await readMenu(["b"], { signal: new AbortController().signal, current: { items: [row("r0", "X-Tudo")], groups: [] } });
    expect(r).toMatchObject({ questions: [{ about: { row: "b1r0" }, answers: [{ effect: { to: "quote", row: "b1r0" } }] }], look: [{ key: "b1r0" }] });
  });
  it("reenviar a mesma página não pergunta o preço que a pessoa já corrigiu", async () => {
    for (const session of [{ files: ["a"], tickets: ["t1"], units: 1 }, null]) {
      const f = server(reply(200, reading), reply(200, { ...checked, items: reading.items }));
      const r = await readMenu(["a"], { signal: new AbortController().signal, current: { items: [row("r0", "X-Tudo", { price: "15,00" })], groups: [] }, session, kept: ["r0"] });
      expect("items" in r && (session ? sent(f, 1).draft.items : r.items)).toEqual([row("r0", "X-Tudo", { price: "15,00" })]);
    }
  });
  it("sem conferir tudo junto, o segundo preço de um item antigo também vira pergunta", async () => {
    server(reply(200, reading), reply(200, { ...checked, items: reading.items }));
    const r = await readMenu(["b"], { signal: new AbortController().signal, current: { items: [row("r7", "X-Tudo", { price: "15,00" })], groups: [] } });
    expect(r).toMatchObject({ items: [{ key: "r7", alt: "10,00" }], questions: [{ kind: "price", about: { row: "r7" } }] });
  });
  it("pergunta de vários grupos vale para todos, com as chaves da lista juntada", async () => {
    const g = (key: string, name: string) => ({ key, name, min: 0, max: 20, unsure: true, choices: [{ name: "A", price: "1,00" }] });
    const items = [row("r0", "X-Egg"), row("r1", "X-Tudo")];
    const groups = [g("g0", "Molhos"), g("g1", "Extras")];
    const q = { id: "where:g0", kind: "where", text: "?", answers: [{ label: "Todos", effect: { to: "items", group: "g0", rows: ["r0", "r1"], also: ["g1"] } }], about: { group: "g0" } };
    server(reply(200, { ...reading, items, groups, ticket: "t2" }), reply(200, { ...checked, items, groups, questions: [q] }));
    const r = await readMenu(["b"], { signal: new AbortController().signal, current: { items: [row("r0", "X-Tudo"), row("r1", "Pudim")], groups: [] } });
    expect(r).toMatchObject({ questions: [{ answers: [{ effect: { group: "b1g0", also: ["b1g1"], rows: ["b1r0", "r0"] } }] }] });
  });
  it("lista de antes sem as fotos dela: a conferência vê só a leitura nova", async () => {
    const f = server(reply(200, { ...reading, items: [row("r0", "X-Egg")], ticket: "t2" }), reply(200, { ...checked, items: [row("r0", "X-Egg", { price: "12,00" })] }));
    const r = await readMenu(["b"], { signal: new AbortController().signal, current: { items: [row("r0", "X-Tudo")], groups: [] } });
    expect(sent(f, 1).draft.items.map((x: PhotoRow) => x.name)).toEqual(["X-Egg"]);
    expect("items" in r && r.items.map((x) => [x.key, x.name, x.price])).toEqual([["r0", "X-Tudo", "10,00"], ["b1r0", "X-Egg", "12,00"]]);
  });
});

describe("campos que a foto mostra", () => {
  const read = (over: object) => cleanPhotoReading([{ raw: [{ name: "Bolo", price: "60", priceType: "FIXED", description: "", section: "Bolos", groups: [], unsure: false, ...over }] }]).items[0];
  it("promoção, pessoas, prazo e medida", () => {
    expect(read({ promo: "50", serves: 10, leadDays: 3 })).toMatchObject({ price: "60,00", promo: "50,00", serves: 10, leadDays: 3 });
    expect(read({ unit: "kg", minimum: "500 g", serves: 10 })).toMatchObject({ measure: { unit: "kg", min: 500 }, serves: 10 });
    expect(read({ unit: "100g", minimum: "300 g" })).toMatchObject({ measure: { unit: "100g", min: 3000 } });
    expect(read({ priceType: "QUOTE", price: "" })).toMatchObject({ priceType: "QUOTE", price: "", unsure: false });
  });
  it("de 25 por 30 está ao contrário: acerta e marca; mínimo por unidade fica na descrição", () => {
    expect(read({ price: "25", promo: "30" })).toMatchObject({ price: "30,00", promo: "25,00", unsure: true });
    expect(read({ minimum: "50 unidades" }).description).toBe("Pedido mínimo: 50 unidades");
    expect(read({ serves: 5000, leadDays: -1, unit: "arroba" })).not.toMatchObject({ serves: expect.anything() });
  });
  it("mesmo item com outro preço guarda o segundo preço", () => {
    const it = (price: string) => ({ name: "Bolo", price, priceType: "FIXED", description: "", section: "Bolos", groups: [], unsure: false });
    expect(cleanPhotoReading([{ raw: [it("60")] }, { raw: [it("65")] }]).items).toEqual([expect.objectContaining({ price: "60,00", alt: "65,00", unsure: true })]);
  });
  it("vão para a gravação conferidos", () => {
    const r = validatePhotoRows([row("a", "Bolo", { price: "60,00", promo: "50,00", serves: 10, leadDays: 3 }), row("b", "Torta", { measure: { unit: "kg", min: 500 }, serves: 8 }), row("c", "Buffet", { price: "", priceType: "QUOTE" })]);
    expect(r).toMatchObject({ ok: true, rows: [{ promoPrice: 5000, promoGiven: true, serves: 10, leadDays: 3 }, { measure: { unit: "kg", min: 500, step: 500, weigh: true, serves: 8 } }, { price: 0, priceType: "QUOTE" }] });
    expect(validatePhotoRows([row("a", "Bolo", { promo: "50,00" })])).toMatchObject({ ok: false });
    expect(rowIssue(row("a", "Bolo", { promo: "50,00" }))).toBe("Promoção maior que o preço");
    expect(rowIssue(row("a", "Buffet", { price: "", priceType: "QUOTE" }))).toBeNull();
  });
});
