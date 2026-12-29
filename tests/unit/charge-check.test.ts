/** O conferente dentro do cadastro: o que é conferido na tela, o depois que aparece enquanto a loja responde e o conserto nos campos. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyFix, askServer, checkHere, checkInput, itemKey, nameHint, readyQuestions, type FormItem } from "@/components/painel/charge/check";
import { chargeWire, emptyCharge, type ChargeForm } from "@/components/painel/charge/form";
import { startQuestions } from "@/lib/quote-questions";
import { answeredLook } from "@/lib/item-check/live";
import { completeFix, lookAfter, type ItemWrong } from "@/lib/item-check/types";

const quoted = (price = ""): ChargeForm => ({ ...emptyCharge("sweets", "quote"), quote: { on: Boolean(price), price } });
const item = (over: Partial<FormItem> & { form?: ChargeForm }): FormItem => {
  const { form = quoted(), ...o } = over;
  return { name: "Item", description: "", wire: chargeWire(form, "sweets"), rest: [], questions: [], ...o };
};
const SLICE = item({ name: "Fatias de bolo", description: "Bolos de vários sabores", form: quoted("23,00"), questions: [{ id: "a", label: "Qual é o tema?", kind: "text", required: false }] });
const BITES = item({ name: "Brigadeiros", description: "No cento, você escolhe até 3 sabores\nPedido mínimo de 25 unidades" });
const wrong = (i: FormItem) => checkHere(i, "sweets")!.verdict as ItemWrong;

describe("conferir na tela", () => {
  it("fatia sob orçamento: preço fixo, com o valor escrito e a pergunta dos sabores", () => {
    const c = checkHere(SLICE, "sweets")!;
    expect(c.verdict).toMatchObject({ ok: false, fix: { mode: "fixed" } });
    expect((c.verdict as ItemWrong).asks.map((a) => a.key)).toEqual(["price", "flavors"]);
  });
  it("bolo de casamento sob orçamento: nada a dizer", () => {
    expect(checkHere(item({ name: "Bolo de casamento", description: "Do jeito que você sonhou" }), "sweets")!.verdict.ok).toBe(true);
  });
  it("com campo errado não confere: quem avisa é o salvar", () => {
    expect(checkHere(item({ form: emptyCharge("sweets", "fixed") }), "sweets")).toBeNull();
  });
  it("manda ao servidor os mesmos textos do formulário, e o código muda com o conteúdo", () => {
    const sent = checkInput(SLICE, "p1");
    expect(sent).toMatchObject({ id: "p1", name: "Fatias de bolo", options: "[]" });
    expect(JSON.parse(sent.charge).mode).toBe("quote");
    expect(itemKey(SLICE)).toBe(itemKey({ ...SLICE }));
    expect(itemKey(SLICE)).not.toBe(itemKey({ ...SLICE, description: "x" }));
  });
});

describe("o depois acompanha o que a loja responde", () => {
  const live = (i: FormItem, answers = {}) => answeredLook(lookAfter(checkHere(i, "sweets")!.draft, wrong(i).fix), wrong(i), answers);
  it("sem resposta: o preço escrito já aparece e os sabores faltam", () => {
    expect(live(SLICE).price).toBe("R$\u00a023,00");
    expect(live(SLICE).choices).toEqual([{ title: "Sabor", names: [], max: 1 }]);
  });
  it("um sabor só e preço pela metade não quebram nem apagam o resto", () => {
    const look = live(BITES, { "pack:25": "35", "pack:100": "1,2,3", flavors: "Ninho" });
    expect(look.packs).toEqual([{ name: "25 unidades", price: "R$\u00a035,00" }, { name: "Cento", price: "" }]);
    expect(look.choices[0].names).toEqual(["Ninho"]);
  });
  it("quantidade opcional sem preço não aparece no depois", () => {
    expect(live(BITES).packs.map((p) => p.name)).toEqual(["25 unidades", "Cento"]);
  });
});

describe("arrumar os campos", () => {
  const now = { form: quoted("23,00"), rest: [], options: [], questions: SLICE.questions };
  const fixed = (i: FormItem, answers: Record<string, string>) => {
    const v = wrong(i);
    const r = completeFix(v.fix, v.asks, answers);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    return r.fix;
  };
  it("fatia: preço, sabores e sem as perguntas do orçamento", () => {
    const r = applyFix(now, fixed(SLICE, { flavors: "Chocolate, ninho" }), "sweets", "Fatias de bolo");
    expect(r.form).toMatchObject({ mode: "fixed", fixed: { on: false, price: "23,00" } });
    expect(r.questions).toEqual([]);
    expect(r.options).toMatchObject([{ name: "Sabor", min: 1, max: 1, choices: [{ name: "Chocolate" }, { name: "ninho" }] }]);
    expect(r.ready).toBe(true);
  });
  it("os grupos da loja continuam ligados, e um grupo vazio com o mesmo nome dá lugar ao novo", () => {
    const lib = { id: "g1", lib: "g1" };
    const rest = [{ id: "g1", lib: "g1", name: "Caldas", min: 0, max: 1, choices: [{ id: "c", name: "Morango", price: 200 }] }];
    const r = applyFix({ ...now, rest, options: [lib, { id: "v", name: "sabor", min: 1, max: 1, choices: [] }] }, fixed(SLICE, { flavors: "Chocolate, ninho" }), "sweets", "Fatias de bolo");
    expect(r.options[0]).toEqual(lib);
    expect(r.options.slice(1).map((g) => [g.name, g.choices?.length])).toEqual([["Sabor", 2]]);
  });
  it("sem nenhum preço de quantidade ainda falta algo: a tela mostra os campos", () => {
    const v: ItemWrong = { ok: false, reason: "", confidence: "high", asks: [], fix: { mode: "qty", packs: [{ name: "Cento", units: 100 }] } };
    expect(applyFix(now, v.fix, "sweets", "Docinhos").ready).toBe(false);
  });
});

describe("pelo nome, na tela Como você cobra?", () => {
  it("só avisa quem escolheu orçamento quando o preço é certo de verdade", () => {
    expect(nameHint("Fatias de bolo", "sweets", "quote")).toMatchObject({ hint: { mode: "fixed" }, warn: true });
    expect(nameHint("Fatias de bolo", "sweets", "fixed")).toMatchObject({ warn: false });
    expect(nameHint("Bolo de casamento", "sweets", "quote")).toMatchObject({ hint: { mode: "quote" }, warn: false });
    expect(nameHint("Corte de cabelo", "beauty", "quote")).toMatchObject({ hint: { mode: "fixed" }, warn: true });
    // bolo inteiro costuma ser por kg, mas orçamento também serve
    expect(nameHint("Bolo de chocolate", "sweets", "quote").warn).toBe(false);
    // salão cadastrado em "outros serviços"
    expect(nameHint("Corte de cabelo", "other", "quote")).toMatchObject({ hint: { mode: "fixed" }, warn: true });
    expect(nameHint("", "sweets", "quote")).toEqual({ hint: null, warn: false });
  });
  it("perguntas prontas seguem o nome só enquanto a loja não mexeu nelas", () => {
    const old = startQuestions("sweets", "");
    expect(readyQuestions(old, "sweets", "", "Fatias de bolo")!.map((q) => q.label)).toEqual(["Para que dia?"]);
    expect(readyQuestions(old, "sweets", "", "Mesa de festa")!.map((q) => q.label)).toEqual(["Qual é o tema?", "Quantas pessoas?", "Para que dia?"]);
    expect(readyQuestions(old.slice(1), "sweets", "", "Fatias de bolo")).toBeNull();
    expect(readyQuestions(old, "sweets", "", "Bolo de casamento")?.map((q) => q.label)).toContain("Quantas pessoas?");
    expect(readyQuestions([], "sweets", "", "Mesa de festa")).toBeNull();
  });
});

describe("perguntar ao servidor nunca segura o salvar", () => {
  afterEach(() => vi.unstubAllGlobals());
  const input = checkInput(SLICE);
  const answer = (body: unknown, init?: ResponseInit) => vi.stubGlobal("fetch", vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), init)));
  it("certo e errado", async () => {
    answer({ verdict: { ok: true } });
    expect(await askServer(input)).toBe("ok");
    const verdict = { ok: false, reason: "x", fix: { mode: "fixed" }, asks: [], confidence: "medium" };
    answer({ verdict });
    expect(await askServer(input)).toEqual(verdict);
  });
  it("erro, resposta estranha ou sem internet: null", async () => {
    answer({ error: "x" }, { status: 500 });
    expect(await askServer(input)).toBeNull();
    answer("<html>");
    expect(await askServer(input)).toBeNull();
    answer({});
    expect(await askServer(input)).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await askServer(input)).toBeNull();
  });
  it("passou do prazo: desiste", async () => {
    vi.stubGlobal("fetch", (_: string, init: RequestInit) => new Promise((_ok, no) => init.signal!.addEventListener("abort", () => no(init.signal!.reason))));
    expect(await askServer(input, 20)).toBeNull();
  });
});
