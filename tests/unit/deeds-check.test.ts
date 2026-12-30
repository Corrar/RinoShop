/** A conferência de uma ordem: a mesma para regras, IA, toque e Desfazer. */
import { describe, expect, it } from "vitest";
import { BLOCK_MAX_DAYS } from "@/lib/agenda-blocks";
import { aiDeeds } from "@/lib/store-guide/deeds/ai";
import { MAX_CLOSE_DAYS, applyDeed, bigJump, checkDeed, cutTurns, deedItem, lineOf, parseDeeds, undoOf, withDay } from "@/lib/store-guide/deeds/check";
import { buildPacks } from "@/lib/charge-mode";
import type { Deed, DeedPlace } from "@/lib/store-guide/deeds/types";
import { WEEK, barbeiro, brief, doces, nutri, place } from "./deeds-kit";

const row = { id: "x", name: "Item", price: 5000, promoPrice: null, priceType: "FIXED", durationMin: null, returnDays: null, available: true, stock: null, options: [], measure: null, course: null, comboItems: [] };
const problem = (d: Deed, at: DeedPlace = nutri) => {
  const c = checkDeed(d, at);
  return c.ok ? "ok" : "problem" in c ? c.problem : "ask" in c ? `? ${c.ask.question}` : `= ${c.already}`;
};
const price = (over: object = {}): Deed => ({ kind: "price", id: "consulta", from: 18_000, to: 20_000, ...over }) as Deed;

describe("onde mora o preço", () => {
  const packs = buildPacks({ id: "q", name: "Quantidade", packs: [{ id: "a", name: "4 aulas", price: 20_000 }, { id: "b", name: "8 aulas", price: 36_000 }], flavor: null, rest: [] })!;
  it.each([
    [{}, null],
    [{ priceType: "FROM" }, null],
    [{ promoPrice: 4000 }, "promo"],
    [{ options: packs.options, price: packs.price }, "options"],
    [{ options: packs.options, monthly: { visits: null } }, "month"],
    [{ measure: { unit: "kg", step: 100, min: 100 } }, "measure"],
    [{ course: { format: "CLASS" } }, "course"],
    [{ priceType: "QUOTE", price: 0 }, "quote"],
    // adicional que o cliente escolhe se quiser não muda o preço do item
    [{ options: [{ id: "g", name: "Extra", min: 0, max: 1, choices: [{ id: "c", name: "Mais", price: 300 }] }] }, null],
    [{ options: [{ id: "g", name: "Tamanho", min: 1, max: 1, choices: [{ id: "c", name: "P", price: 1000 }, { id: "d", name: "G", price: 2000 }] }] }, "options"],
  ])("%j → %s", (over, lock) => expect(deedItem({ ...row, ...over }).lock).toBe(lock));
  it("item com o preço em outro lugar abre a edição dele", () => {
    const c = checkDeed({ kind: "price", id: "brigadeiro", from: 13_000, to: 14_000 }, doces);
    expect(c).toMatchObject({ ok: false, ask: { options: [{ label: "Abrir Brigadeiro", href: "/painel/produtos/brigadeiro" }] } });
  });
});

describe("conferir", () => {
  it("item de fora, valor que mudou, preço absurdo", () => {
    expect(problem(price())).toBe("ok");
    expect(problem(price({ id: "de-outra-loja" }))).toMatch(/não está mais/);
    expect(problem(price({ from: 15_000 }))).toMatch(/mudou depois/);
    expect(problem(price({ to: 18_000 }))).toMatch(/^= /);
    expect(problem(price({ to: 60_000 }))).toMatch(/^\? /);
    expect(problem(price({ to: 60_000, sure: true }))).toBe("ok");
  });
  it("mais de 3 vezes ou menos de um terço", () => {
    expect([bigJump(100, 300), bigJump(100, 301), bigJump(300, 100), bigJump(300, 99), bigJump(0, 900)]).toEqual([false, true, false, true, false]);
  });
  it("\"a partir de\" zero não diz nada ao cliente", () => expect(problem({ kind: "price", id: "pigmenta-o", from: 4000, to: 0, sure: true }, { ...barbeiro, items: barbeiro.items.map((i) => (i.name === "Pigmentação" ? { ...i, id: "pigmenta-o" } : i)) })).toMatch(/a partir de um valor/));
  it("pacote de meses tem preço fechado", () => expect(problem({ kind: "add", name: "Plano ouro", price: 60_000, priceType: "FROM", minutes: null, returnDays: null, months: [{ months: 3, price: 60_000 }] })).toMatch(/pacote/));
  it("tempo, retorno e nome seguem o cadastro", () => {
    expect(problem({ kind: "time", id: "consulta", from: 60, to: 50 })).toMatch(/15 em 15/);
    expect(problem({ kind: "return", id: "consulta", from: null, to: 25 })).toMatch(/15, 20, 30/);
    expect(problem({ kind: "time", id: "brownie", from: null, to: 60 }, doces)).not.toBe("ok");
    expect(problem({ kind: "name", id: "consulta", from: "Consulta", to: "retorno" })).toMatch(/Já existe/);
    expect(problem({ kind: "name", id: "consulta", from: "Consulta", to: "Cigarro" })).toMatch(/não pode/);
  });
  it("pedaço do dia em que a loja já não abre não vira bloqueio", () => {
    const part = (start: number, end: number, at = nutri) => problem({ kind: "close", day: "2027-01-05", endDay: "2027-01-05", start, end }, at);
    expect(part(1140, 1440)).toMatch(/já está fechada nesse horário/);
    expect(part(720, 840)).toMatch(/já está fechada nesse horário/);
    expect(part(960, 1440)).toBe("ok");
    // segunda vira a noite: a madrugada de terça ainda é atendimento
    expect(part(0, 120, place([], { hours: { ...WEEK, "1": [["18:00", "02:00"]] } }))).toBe("ok");
  });
  it("dia: passado, longe, comprido, sem agenda", () => {
    const close = (day: string, endDay = day): Deed => ({ kind: "close", day, endDay, start: 0, end: 1440 });
    expect(problem(close("2027-01-05"))).toBe("ok");
    expect(problem(close("2026-12-01"))).toMatch(/já passou/);
    expect(problem(close("2027-02-30"))).toMatch(/Confira/);
    expect(problem(close("2028-06-01"))).toMatch(/1 ano/);
    expect(problem(close("2027-01-01", "2027-04-01"))).toMatch(/60 dias/);
    expect(problem(close("2027-01-05"), doces)).toMatch(/pause os pedidos/);
    expect(MAX_CLOSE_DAYS).toBe(BLOCK_MAX_DAYS);
  });
  it("não deixa a agenda sem nenhum horário", () => {
    const at = place([], { hours: { "1": [["08:00", "12:00"]] } });
    const shut: Deed = { kind: "hours", weekday: 1, from: [["08:00", "12:00"]], to: [] };
    expect(problem(shut, at)).toMatch(/sem nenhum horário/);
    expect(problem(shut, { ...at, timed: false })).toBe("ok");
    expect(withDay(at.hours, 1, [])).toHaveProperty("0", []);
  });
  it("volta à venda sem estoque pede a quantidade", () => expect(problem({ kind: "show", id: "copo-da-felicidade", from: false, to: true }, doces)).toMatch(/^\? .*estoque zerado/));
});

describe("pedaço do dia", () => {
  const day: [string, string][] = [["08:00", "12:00"], ["14:00", "18:00"]];
  it.each([
    [day, 720, 1080, "08:00-12:00"],
    [day, 0, 1440, ""],
    [day, 960, 1440, "08:00-12:00 14:00-16:00"],
    [day, 0, 540, "09:00-12:00 14:00-18:00"],
    [[["18:00", "02:00"]] as [string, string][], 1320, 1440, "18:00-22:00"],
    [[["18:00", "02:00"]] as [string, string][], 0, 1200, "20:00-02:00"],
    [[["09:00", "19:00"]] as [string, string][], 720, 840, "09:00-12:00 14:00-19:00"],
  ])("%j menos %i a %i = %s", (turns, a, b, want) => expect(cutTurns(turns, a, b).map((t) => t.join("-")).join(" ")).toBe(want));
});

describe("desfazer", () => {
  const all: Deed[] = [
    price(),
    { kind: "time", id: "consulta", from: 60, to: 45 },
    { kind: "return", id: "consulta", from: null, to: 30 },
    { kind: "name", id: "consulta", from: "Consulta", to: "Consulta nutricional" },
    { kind: "show", id: "consulta", from: true, to: false },
    { kind: "hours", weekday: 5, from: WEEK["5"], to: [] },
    { kind: "about", from: nutri.about, to: "Outro texto da loja, mais comprido." },
  ];
  it.each(all.map((d) => [d.kind, d] as const))("%s volta ao que era, pela mesma conferência", (_, d) => {
    const after = applyDeed(nutri, d);
    const back = undoOf(d, null)!;
    expect(checkDeed(back, after).ok).toBe(true);
    expect(applyDeed(after, back)).toEqual(nutri);
    // alguém mexeu depois: não volta
    expect(checkDeed(back, nutri).ok).toBe(false);
  });
  it("preço que tinha dado um salto volta sem perguntar", () => expect(checkDeed(undoOf(price({ to: 90_000, sure: true }), null)!, applyDeed(nutri, price({ to: 90_000 }))).ok).toBe(true));
  it("item novo desfeito fica escondido, nunca apagado; dia fechado tira só aquele bloqueio", () => {
    const add: Deed = { kind: "add", name: "Drenagem", price: 9000, priceType: "FIXED", minutes: null, returnDays: null, months: null };
    expect(undoOf(add, "p1")).toEqual({ kind: "show", id: "p1", from: true, to: false, born: true });
    expect(undoOf({ kind: "close", day: "2027-01-05", endDay: "2027-01-05", start: 0, end: 1440 }, "b1")).toMatchObject({ kind: "open", block: "b1" });
  });
  it("as linhas dizem o antes e o depois, e que nada foi apagado", () => {
    expect(lineOf(price(), nutri)).toMatchObject({ title: "Consulta", before: expect.stringContaining("180,00"), after: expect.stringContaining("200,00") });
    expect(lineOf({ kind: "show", id: "retorno", from: true, to: false, erase: true }, nutri).note).toMatch(/não apago/);
    expect(lineOf({ kind: "close", day: "2027-01-05", endDay: "2027-01-05", start: 720, end: 1080 }, nutri)).toMatchObject({ title: "Terça, 5 de janeiro", after: "Fechado das 12h às 18h" });
  });
});

describe("o que vem do navegador", () => {
  it("só o formato certo passa", () => {
    expect(parseDeeds([price()])).toHaveLength(1);
    for (const bad of [null, "x", [], [{ kind: "delete", id: "consulta" }], [price({ to: -1 })], [price({ to: 1.5 })], [{ kind: "close", day: "2027-02-30", endDay: "2027-02-30", start: 0, end: 1440 }], Array(40).fill(price())]) expect(parseDeeds(bad)).toBeNull();
  });
});

describe("a IA passa pela mesma conferência", () => {
  const ai = (raw: unknown, said: string) => brief(aiDeeds(raw, said, nutri), nutri);
  it("vale o que está escrito", () => {
    expect(ai([{ do: "price", item: "Consulta", value: 200 }], "bota a consulta em 200 pra mim")).toBe("Consulta=200");
    expect(ai([{ do: "hide", item: "Retorno" }], "some com aquele retorno")).toBe("-Retorno");
    expect(ai([{ do: "close", day: "2027-01-05" }], "não atendo dia 5")).toBe("fecha 2027-01-05");
    expect(ai([{ do: "add", name: "Oficina", value: 90 }], "cadastra oficina a 90")).toBe("novo Oficina 90");
    expect(ai([{ do: "add", name: "Pacote verão", months: [{ months: 3, value: 600 }] }], "cadastra pacote verão 3 meses 600")).toBe("novo Pacote verão 3m 600");
    expect(ai([{ do: "hours", weekday: 5, start: "08:00", end: "12:00" }], "toda sexta agora abro das 8 às 12")).toBe("sex 08:00-12:00");
  });
  it("esconder pede verbo de esconder: ordem trocada pela IA vira pergunta", () => {
    expect(ai([{ do: "hide", item: "Consulta" }], "muda a consulta para 200")).toBe("?Esconder|Deixar como está; ~");
    expect(ai([{ do: "close", day: "2027-01-01" }], "não atendo sexta")).toBe("?Fechar|Deixar como está");
    expect(ai([{ do: "add", name: "Consulta gold", value: 200 }], "muda a consulta gold para 200")).toBe("?Colocar na loja|Deixar como está");
  });
  it("hora como se fala vale para a IA também", () => expect(ai([{ do: "close", day: "2026-12-30", start: "17:00", end: "24:00" }], "hoje fecho às 5")).toBe("fecha 2026-12-30 17:00-24:00"));
  it("sem verbo de ordem, confirma antes", () => expect(ai([{ do: "price", item: "Consulta", value: 200 }], "consulta 200")).toBe("?Mudar|Deixar como está"));
  it("valor inventado, item de fora, dia que ninguém disse e pergunta caem fora", () => {
    expect(ai([{ do: "price", item: "Consulta", value: 250 }], "muda a consulta para 200")).toBeNull();
    expect(ai([{ do: "price", item: "Massagem", value: 200 }], "muda a massagem para 200")).toBeNull();
    expect(ai([{ do: "hide", item: "Plano alimentar" }], "esconde o retorno")).toBeNull();
    expect(ai([{ do: "close", day: "2027-01-06" }], "não atendo dia 5")).toBeNull();
    expect(ai([{ do: "close", day: "2027-01-05" }], "não atendo dia 5 à tarde")).toBeNull();
    expect(ai([{ do: "add", name: "Oficina de verão", value: 90 }], "cadastra oficina por 90")).toBeNull();
    expect(ai([{ do: "price", item: "Consulta", value: 200 }], "como mudo a consulta para 200?")).toBeNull();
    expect(ai([{ do: "apagar", item: "Consulta" }, { do: "pix", value: 1 }], "apaga a consulta")).toBeNull();
    expect(ai([{ do: "price", item: "Consulta", value: 900 }], "muda a consulta para 900")).toBe("?Mudar para R$ 900,00|Deixar como está");
  });
});
