/** "Por mês" no cadastro: o que a loja digita vira a duração vendida, e quem vê a opção. */
import { describe, expect, it } from "vitest";
import { MONTH_VISITS, emptyMonth, monthField, monthPreview, monthWire, monthWord, readMonth, resolveMonth, type MonthForm } from "@/components/painel/charge/monthly";
import { helpSteps, wayName, wayOptions } from "@/components/painel/charge/course";
import { priceKey } from "@/components/painel/charge/form";
import { chargeMode, chargeOptions } from "@/lib/charge-mode";
import { MAX_MONTH_VISITS, buildMonthly, monthlyOption, readMonthly } from "@/lib/monthly";
import { monthWays } from "@/lib/trade-fill";

const flat = (s: string) => s.replaceAll("\u00a0", " ");
const form = (o: Partial<MonthForm> = {}): MonthForm => ({ ...emptyMonth(), on: true, ...o });
const extra = [{ id: "g1", name: "Onde", min: 0, max: 1, choices: [{ id: "c1", name: "Online", price: 0 }] }];

describe("o que a loja digita", () => {
  it("vira exatamente o que lib/monthly monta, com as outras opções junto", () => {
    const r = resolveMonth(form({ prices: { 1: "250,00", 3: "600", 12: "2.000,00" }, visits: "2" }), extra);
    const built = buildMonthly({ prices: { 1: 25_000, 3: 60_000, 12: 200_000 }, visits: 2, rest: extra })!;
    expect(r).toEqual({ ok: true, price: built.price, priceType: "FIXED", measure: null, options: built.options, monthly: built.monthly });
  });
  it("duração sem preço não é vendida, e sem quantas por mês fica sem número", () => {
    const r = resolveMonth(form({ prices: { 1: " ", 3: "600" } }), []);
    expect(r.ok && r.options[0].choices.map((c) => c.name)).toEqual(["3 meses"]);
    expect(r.ok && r.monthly).toEqual({ visits: null });
  });
  it("diz o que falta, junto do campo", () => {
    const wrong = (o: Partial<MonthForm>) => {
      const r = resolveMonth(form(o), []);
      return r.ok ? {} : r.errors;
    };
    expect(wrong({})).toEqual({ [priceKey("mes_1")]: "Coloque o preço de pelo menos uma duração." });
    expect(Object.keys(wrong({ prices: { 1: "250", 3: "abc" } }))).toEqual([priceKey("mes_3")]);
    expect(wrong({ prices: { 1: "0" } })[priceKey("mes_1")]).toContain("maior que zero");
    expect(wrong({ prices: { 1: "250" }, visits: "40" })).toEqual({ [MONTH_VISITS]: `Coloque de 1 a ${MAX_MONTH_VISITS} por mês, ou deixe sem número.` });
  });
  it("item salvo volta igual; as durações extras já abertas", () => {
    const saved = buildMonthly({ prices: { 1: 25_000, 6: 100_000 }, visits: 1, rest: extra })!;
    const read = readMonth(saved)!;
    expect(read.form).toEqual({ on: true, prices: { 1: "250,00", 6: "1000,00" }, visits: "1", more: true });
    expect(read.rest).toEqual(saved.options.slice(1));
    expect(resolveMonth(read.form, read.rest)).toMatchObject({ ok: true, price: saved.price, options: saved.options, monthly: saved.monthly });
    expect(readMonth({ price: 100, options: [], monthly: null })).toBeNull();
    // o pacote por quantidade não é por mês
    expect(readMonth({ ...saved, monthly: null })).toBeNull();
  });
  it("vai no campo de sempre como quantidade, e o de por mês diz quantas", () => {
    const f = form({ prices: { 1: "250" }, visits: "4" });
    expect(monthWire(f, "health").mode).toBe("qty");
    expect(JSON.parse(monthField(f))).toEqual({ visits: 4 });
    expect(monthField({ ...f, on: false })).toBe("");
    const r = resolveMonth(f, []);
    if (!r.ok) throw new Error();
    expect(chargeMode(r)).toBe("qty");
    expect(readMonthly({ ...r, monthly: JSON.parse(monthField(f)) })).toMatchObject({ prices: { 1: 25_000 }, visits: 4 });
  });
  it("prévia: cada duração com o preço do período, nunca dividido por mês", () => {
    const v = monthPreview(form({ prices: { 1: "250", 3: "600", 6: "x" }, visits: "1" }), monthWord("nutri"));
    expect(v.map((x) => [x.text, x.price && flat(x.price)])).toEqual([["1 mês, 1 consulta por mês", "R$ 250,00 por 1 mês"], ["3 meses, 1 consulta por mês", "R$ 600,00 pelos 3 meses"]]);
    expect(monthPreview(form(), monthWord("nutri"))).toEqual([]);
  });
});

describe("quem vê “Por mês” e quem vê o curso", () => {
  const nutri = { categorySlug: "saude", name: "Nutri do Teste", trade: "nutri", offersServices: true };
  it("todo serviço cobra por mês; professor e escola seguem com o curso", () => {
    expect(monthWays(nutri)).toEqual({ course: false, monthly: true });
    expect(monthWays({ categorySlug: "beleza", name: "Barbearia do Teste", trade: "barbeiro", offersServices: true })).toEqual({ course: false, monthly: true });
    for (const name of ["Aulas particulares do Teste", "Escola de idiomas do Teste", "Escola de música do Teste"]) expect(monthWays({ categorySlug: "servicos", name, offersServices: true }), name).toEqual({ course: true, monthly: false });
    // já tem curso na loja: continua podendo criar outro
    expect(monthWays(nutri, true)).toEqual({ course: true, monthly: true });
    expect(monthWays({ categorySlug: "lanches", name: "Lanche do Teste" }, true)).toEqual({ course: false, monthly: false });
  });
  it("profissão que o app não reconhece vê os dois: quem está começando a ensinar não fica sem o curso", () => {
    const both = { course: true, monthly: true };
    for (const [name, tagline] of [["Judô Kids", "Turmas de judô para crianças"], ["Natação Azul", null], ["Capoeira Raiz", null], ["Prof. Ana Matemática", null], ["Ana Silva", null]] as const) {
      const ways = monthWays({ categorySlug: "servicos", name, tagline, offersServices: true });
      expect(ways, name).toEqual(both);
      const modes = wayOptions("other", ways).map((o) => o.mode);
      expect(modes.indexOf("course"), name).toBe(modes.indexOf("monthly") + 1);
    }
  });
  it("profissão reconhecida que diz que dá aula também chega no curso, sem perder o por mês", () => {
    expect(monthWays({ ...nutri, tagline: "Consultas e aulas de culinária" })).toEqual({ course: true, monthly: true });
    // atender ou vender para escola não é ensinar
    for (const tagline of ["Atendo em casa e na escola", "Uniformes para escola de futebol"]) expect(monthWays({ ...nutri, tagline }), tagline).toEqual({ course: false, monthly: true });
  });
  it("nome, exemplos e preço são os da profissão", () => {
    const own = wayOptions("health", { course: false, monthly: true }, "nutri").find((o) => o.mode === "monthly")!;
    expect(own).toEqual({ mode: "monthly", ...monthlyOption("nutri") });
    expect(own.name).toBe("Por mês");
    expect(wayName("monthly", "health")).toBe("Por mês");
  });
  it("os outros jeitos ficam iguais, e loja de produto não ganha nada", () => {
    const none = { course: false, monthly: false };
    expect(wayOptions("food", none)).toEqual(chargeOptions("food"));
    for (const trade of ["beauty", "health", "install", "other"] as const) {
      const list = wayOptions(trade, { course: false, monthly: true });
      expect(list.filter((o) => o.mode !== "monthly")).toEqual(chargeOptions(trade));
      expect(list[1].mode).toBe("monthly");
    }
  });
  it("a ajuda leva ao jeito que a loja tem", () => {
    const go = (w: { course: boolean; monthly: boolean }) => helpSteps("health", w).flatMap((s) => s.answers.map((a) => a.go));
    expect(go({ course: false, monthly: true })).toContain("monthly");
    expect(go({ course: false, monthly: true })).not.toContain("course");
    expect(go({ course: true, monthly: false })).toContain("course");
    expect(go({ course: false, monthly: false })).not.toContain("monthly");
  });
  it("em serviço a ajuda não fala em vender", () => {
    expect(JSON.stringify(helpSteps("health", { course: false, monthly: true }))).not.toMatch(/vende|cento|bolo/i);
    expect(JSON.stringify(helpSteps("food", { course: false, monthly: false }))).toContain("Você vende em quantidades prontas?");
  });
});
