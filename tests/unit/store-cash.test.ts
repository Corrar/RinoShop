import { describe, expect, it } from "vitest";
import { appText, cashDays, cashFile, cashTotals, cleanLabel, dayTitle, MAX_CASH, monthFrom, monthInfo, typedCash, type AppDay, type CashEntry } from "@/lib/store-cash-rules";
import { cashInput } from "@/lib/store-cash-input";
import { cashWords } from "@/lib/store-cash-words";
import { PACKS, type PackId } from "@/lib/trade-packs";

const entry = (o: Partial<CashEntry>): CashEntry => ({ id: "e1", kind: "IN", amount: 1000, label: "Corte no balcão", day: "2027-01-10", ...o });
const app = (o: Partial<AppDay>): AppDay => ({ day: "2027-01-10", orders: 4, total: 14_000, unpriced: 0, ...o });
const TODAY = "2027-01-15";

describe("mês", () => {
  it("vem do endereço; sem ele, errado, futuro ou antigo demais vale o de hoje", () => {
    expect(monthFrom("2026-12", TODAY)).toBe("2026-12");
    for (const raw of [undefined, "", "2027-02", "2027-13", "2026-1", "2019-12", "9999-01", ["2026-12"], "2026-12-01"]) expect(monthFrom(raw, TODAY), String(raw)).toBe("2027-01");
  });
  it("primeiro e último dia, vizinhos e nome", () => {
    expect(monthInfo("2027-01", TODAY)).toEqual({ month: "2027-01", from: "2027-01-01", to: "2027-01-31", prev: "2026-12", next: null, name: "Janeiro", label: "janeiro de 2027" });
    expect(monthInfo("2026-12", TODAY)).toMatchObject({ to: "2026-12-31", prev: "2026-11", next: "2027-01", name: "Dez. 2026" });
    expect(monthInfo("2024-02", TODAY)).toMatchObject({ to: "2024-02-29" });
    expect(monthInfo("2020-01", TODAY).prev).toBeNull();
  });
});

describe("contas", () => {
  it("entrou = pedidos do app + anotado; saiu = anotado; sobrou pode ser negativo", () => {
    const list = [entry({}), entry({ id: "e2", kind: "OUT", amount: 20_000 })];
    expect(cashTotals(list, [app({}), app({ day: "2027-01-02", orders: 1, total: 500 })])).toEqual({ in: 15_500, out: 20_000, left: -4_500 });
    expect(cashTotals([], [])).toEqual({ in: 0, out: 0, left: 0 });
  });
  it("lista por dia, do mais novo para o mais antigo, com uma linha só dos pedidos do app", () => {
    const days = cashDays([entry({ id: "a", day: "2027-01-02" }), entry({ id: "b" }), entry({ id: "c" })], [app({}), app({ day: "2027-01-05", orders: 1 })]);
    expect(days.map((d) => [d.day, d.app?.orders ?? 0, d.entries.map((e) => e.id)])).toEqual([
      ["2027-01-10", 4, ["b", "c"]],
      ["2027-01-05", 1, []],
      ["2027-01-02", 0, ["a"]],
    ]);
  });
  it("nome do dia", () => {
    expect(dayTitle("2027-01-15", TODAY)).toBe("Hoje");
    expect(dayTitle("2027-01-14", TODAY)).toBe("Ontem");
    expect(dayTitle("2027-01-10", TODAY)).toBe("Domingo, 10");
  });
});

describe("linha dos pedidos do app", () => {
  it("quantos, e quantos ficaram sem valor", () => {
    expect(appText({ orders: 1, unpriced: 0 })).toEqual({ text: "1 pedido do app", note: null });
    expect(appText({ orders: 4, unpriced: 1 })).toEqual({ text: "4 pedidos do app", note: "1 sem valor" });
    expect([appText({ orders: 1, unpriced: 0 }, "consulta").text, appText({ orders: 3, unpriced: 0 }, "encomenda").text]).toEqual(["1 consulta do app", "3 encomendas do app"]);
    expect(appText({ orders: 2, unpriced: 2 })).toEqual({ text: "2 pedidos do app", note: "sem valor" });
  });
});

describe("valor digitado", () => {
  it("vírgula, ponto de milhar e R$", () => {
    expect(typedCash("12,50")).toEqual({ cents: 1250 });
    expect(typedCash("1.500")).toEqual({ cents: 150_000 });
    expect(typedCash("R$ 1.234,56")).toEqual({ cents: 123_456 });
    expect(typedCash("0,01")).toEqual({ cents: 1 });
  });
  it("vazio, zero, negativo, letra e gigante dizem o que fazer", () => {
    for (const t of ["", "  ", "0", "0,00", "-5", "abc", "1,2,3"]) expect(typedCash(t), t).toEqual({ error: "Escreva o valor. Exemplo: 35,00" });
    expect(typedCash("99999999999")).toEqual({ error: expect.stringContaining("alto demais") });
    expect(typedCash(String(MAX_CASH / 100))).toEqual({ cents: MAX_CASH });
  });
});

describe("o que o servidor aceita", () => {
  const ok = { kind: "IN", amount: 3500, label: " Corte \n no  balcão ", day: TODAY };
  const check = (o: object) => cashInput(TODAY).safeParse({ ...ok, ...o });
  it("limpa o texto e aceita hoje, outro mês e sem nome", () => {
    expect(check({}).data).toEqual({ ...ok, label: "Corte no balcão" });
    expect(check({ day: "2026-11-30" }).success).toBe(true);
    expect(check({ label: "" }).success).toBe(true);
  });
  it("recusa valor e dia errados", () => {
    for (const amount of [0, -1, 1.5, MAX_CASH + 1, Number.NaN, Infinity, "35", null]) expect(check({ amount }).success, String(amount)).toBe(false);
    for (const day of ["2027-01-16", "2027-02-30", "2019-12-31", "15/01/2027", "", null]) expect(check({ day }).success, String(day)).toBe(false);
    expect(check({ kind: "XX" }).success).toBe(false);
    expect(check({ label: "a".repeat(61) }).success).toBe(false);
  });
  it("dia futuro tem uma frase própria", () => expect(check({ day: "2027-01-16" }).error?.issues[0].message).toBe("Este dia ainda não chegou."));
  it("tira controle e caractere invisível", () => expect(cleanLabel("\u0000Gás\u200b\t\u202e da cozinha")).toBe("Gás da cozinha"));
});

describe("planilha", () => {
  const file = cashFile(monthInfo("2027-01", TODAY), [entry({ label: '=SOMA(A1);"x"' }), entry({ id: "e2", kind: "OUT", amount: 123_456, label: "" }), entry({ id: "e3", day: "2027-01-03", label: "-10 no gás" })], [app({}), app({ day: "2027-01-02", orders: 1, total: 0, unpriced: 1 })]);
  const rows = file.text.replace("\uFEFF", "").trimEnd().split("\r\n");
  it("ponto e vírgula, BOM, vírgula decimal, do primeiro ao último dia", () => {
    expect(file.name).toBe("caixa-2027-01.csv");
    expect(file.text.startsWith("\uFEFFDia;O quê;Entrou;Saiu\r\n")).toBe(true);
    // pedido fechado sem preço no app: sem zero, e dizendo por quê
    expect(rows[1]).toBe("02/01/2027;1 pedido do app, sem valor;;");
    expect(rows).toContain("10/01/2027;4 pedidos do app;140,00;");
    expect(rows).toContain("10/01/2027;Saída;;1234,56");
    expect(rows.slice(-2)).toEqual([";Total;160,00;1234,56", ";Sobrou;-1074,56;"]);
  });
  it("texto que a planilha leria como fórmula vira texto", () => {
    expect(rows).toContain(`10/01/2027;"'=SOMA(A1);""x""";10,00;`);
    expect(rows).toContain("03/01/2027;'-10 no gás;10,00;");
    for (const c of ["+1", "@x", "-1", "=1"]) expect(cashFile(monthInfo("2027-01", TODAY), [entry({ label: c })], []).text).toContain(`;'${c};`);
  });
});

describe("sugestões de um toque", () => {
  const store = (slug: string, o: object = {}) => ({ name: "Loja Exemplo", category: { slug }, booking: {}, ...o });
  it("na palavra de cada profissão", () => {
    expect(cashWords(store("beleza", { trade: "barbeiro" }))).toMatchObject({ in: expect.arrayContaining(["Corte no balcão"]), out: expect.arrayContaining(["Lâminas"]) });
    expect(cashWords(store("servicos", { trade: "eletricista" }))).toMatchObject({ in: expect.arrayContaining(["Serviço"]), out: expect.arrayContaining(["Material", "Combustível"]) });
    expect(cashWords(store("lanches"))).toMatchObject({ in: expect.arrayContaining(["Venda no balcão"]), out: expect.arrayContaining(["Ingredientes", "Gás", "Embalagem"]) });
    expect(cashWords(store("acai-e-doces", { trade: "confeitaria" })).in).toContain("Encomenda por fora");
    expect(cashWords(store("moda"))).toMatchObject({ in: expect.arrayContaining(["Venda na loja"]), out: expect.arrayContaining(["Reposição"]) });
    expect(cashWords(store("outros")).in).toContain("Venda no balcão");
  });
  it("saúde: consulta e aluguel da sala, e o lembrete de não escrever o nome", () => {
    for (const s of [store("saude"), store("saude", { trade: "psico" }), store("servicos", { trade: "nutri" }), store("beleza", { trade: "podologia" })]) {
      const w = cashWords(s);
      expect(w.out).toContain("Aluguel da sala");
      expect(w.care).toBe("Não escreva o nome do paciente.");
    }
    expect(cashWords(store("saude")).in).toContain("Consulta");
    expect(cashWords(store("servicos", { trade: "advogado" })).care).toBe("Não escreva o nome do cliente.");
    expect(cashWords(store("lanches")).care).toBeNull();
  });
  it("toda profissão tem de 2 a 4 de cada lado, curtas e sem repetir", () => {
    for (const id of Object.keys(PACKS) as PackId[]) {
      const w = cashWords(store(PACKS[id].kind === "health" ? "saude" : "servicos", { trade: id, offersServices: true }));
      for (const list of [w.in, w.out]) {
        expect(list.length, id).toBeGreaterThanOrEqual(2);
        expect(list.length, id).toBeLessThanOrEqual(4);
        expect(new Set(list).size, id).toBe(list.length);
        expect(Math.max(...list.map((x) => x.length)), id).toBeLessThanOrEqual(20);
      }
    }
  });
});
