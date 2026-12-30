import { describe, expect, it } from "vitest";
import { parseOptionGroups, resolveOptions, type OptionGroup } from "@/lib/cart";
import { chargeMode } from "@/lib/charge-mode";
import { buildMonthly, firstVisit, monthlyError, monthlyKit, monthlyOption, monthlyPrice, monthlyText, MONTHLY_ONCE, orderedMonths, parseMonthly, readMonthly, type MonthlyForm } from "@/lib/monthly";
import { PACKS, type PackId } from "@/lib/trade-packs";

const nbsp = (s: string) => s.replace(/\u00a0/g, " ");
const rest: OptionGroup[] = [{ id: "extra", name: "Quer adicionar?", min: 0, max: 1, choices: [{ id: "bio", name: "Bioimpedância", price: 5000 }] }];
const form = (over: Partial<MonthlyForm> = {}): MonthlyForm => ({ prices: { 1: 25_000, 3: 60_000 }, visits: 1, rest, ...over });
/** o que o banco devolve */
const stored = (f: MonthlyForm) => JSON.parse(JSON.stringify(buildMonthly(f))) as { price: number; options: OptionGroup[]; monthly: unknown };

describe("gravar e ler", () => {
  it("grava o menor preço, a diferença de cada duração e quantas consultas; e volta igual", () => {
    const p = stored(form());
    expect(p.price).toBe(25_000);
    expect(p.options[0]).toMatchObject({ role: "pack", min: 1, max: 1, choices: [{ name: "1 mês", price: 0 }, { name: "3 meses", price: 35_000 }] });
    expect(parseOptionGroups(p.options)).toEqual(p.options);
    expect(chargeMode({ priceType: "FIXED", options: p.options })).toBe("qty");
    expect(readMonthly(p)).toEqual(form());
  });

  it("durações em ordem, e a mais longa pode custar menos", () => {
    const p = stored(form({ prices: { 12: 90_000, 6: 100_000 }, visits: null }));
    expect(p.options[0].choices.map((c) => [c.name, c.price])).toEqual([["6 meses", 10_000], ["12 meses", 0]]);
    expect(p.monthly).toEqual({ visits: null });
    expect(readMonthly(p)?.prices).toEqual({ 6: 100_000, 12: 90_000 });
  });

  it.each([
    [{ prices: {} }, "Coloque o preço de pelo menos uma duração."],
    [{ prices: { 1: 25_000, 3: null } }, "Coloque o preço de 3 meses."],
    [{ visits: 0 }, "Coloque de 1 a 31 por mês, ou deixe sem número."],
    [{ visits: 32 }, "Coloque de 1 a 31 por mês, ou deixe sem número."],
    [{ visits: 1.5 }, "Coloque de 1 a 31 por mês, ou deixe sem número."],
  ])("%j não grava", (over, error) => {
    expect(monthlyError(form(over))).toBe(error);
    expect(buildMonthly(form(over))).toBeNull();
  });

  it("item comum, curso ou quantidade que não é de meses não é por mês", () => {
    const { price, options } = stored(form());
    expect(readMonthly({ price, options, monthly: null })).toBeNull();
    expect(readMonthly({ price, options: [], monthly: { visits: 1 } })).toBeNull();
    const sessions = [{ ...options[0], choices: [{ id: "a", name: "5 sessões", price: 0 }] }];
    expect(readMonthly({ price, options: sessions, monthly: { visits: 1 } })).toBeNull();
    // duas opções com a mesma duração: abrir como por mês perderia uma
    const twice = [{ ...options[0], choices: [{ id: "a", name: "3 meses", price: 0 }, { id: "b", name: "3 meses com exame", price: 900 }] }];
    expect(readMonthly({ price, options: twice, monthly: { visits: 1 } })).toBeNull();
    for (const bad of [null, undefined, 1, "x", []]) expect(parseMonthly(bad)).toBeNull();
    expect(parseMonthly({ visits: 99 })).toEqual({ visits: null });
  });
});

describe("no pedido", () => {
  const pick = (id: string) => ({ options: resolveOptions(stored(form()).options, [id, "bio"]).chosen });
  it("diz a duração escolhida", () => {
    const [one, three] = stored(form()).options[0].choices;
    expect(orderedMonths(pick(one.id))).toBe(1);
    expect(orderedMonths(pick(three.id))).toBe(3);
  });
  it("vale o nome que o cliente viu; sem duração, null", () => {
    expect(orderedMonths({ options: [{ id: "z1", group: "Duração", name: "6 Meses", price: 0, role: "pack" }] })).toBe(6);
    expect(orderedMonths({ options: [{ id: "z1", group: "Garantia", name: "6 meses", price: 0 }] })).toBeNull();
    expect(orderedMonths({ options: [{ id: "z1", group: "Quantidade", name: "2 meses", price: 0, role: "pack" }] })).toBeNull();
    expect(orderedMonths({ options: [] })).toBeNull();
  });
  it("a loja trocou o nome por fora: vale o número que o cliente leu, nunca o do id", () => {
    const named = (name: string) => orderedMonths({ options: [{ id: "mes_3", group: "Duração", name, price: 0, role: "pack" }] });
    expect(named("Trimestral")).toBe(3);
    expect(named("Plano de 6 meses")).toBe(6);
    expect(named("2 meses")).toBeNull();
    expect(named("16 meses")).toBeNull();
  });
});

describe("textos", () => {
  it("o que o cliente lê não parece cobrança que se repete", () => {
    expect(monthlyText(3, 1, monthlyKit("nutri")!.word)).toBe("3 meses, 1 consulta por mês");
    expect(monthlyText(1, 4, monthlyKit("psico")!.word)).toBe("1 mês, 4 sessões por mês");
    expect(monthlyText(1, null)).toBe("1 mês");
    expect(nbsp(monthlyPrice(60_000, 3))).toBe("R$ 600,00 pelos 3 meses");
    expect(nbsp(monthlyPrice(25_000, 1))).toBe("R$ 250,00 por 1 mês");
    expect(MONTHLY_ONCE).toMatch(/período todo/);
    for (const t of [MONTHLY_ONCE, monthlyPrice(1000, 6)]) expect(t).not.toMatch(/mensalidade|assinatura|todo mês|renova|—|–/i);
  });

  it("nome e exemplos por profissão; curso fica com professor e escola", () => {
    const name = (id: PackId) => monthlyKit(id)?.name;
    expect([name("nutri"), name("psico"), name("personal"), name("barbeiro"), name("eletricista")]).toEqual(["Acompanhamento", "Acompanhamento", "Treino do mês", "Plano do mês", "Manutenção mensal"]);
    expect([monthlyKit("aulas"), monthlyKit("idiomas"), monthlyOption("aulas")]).toEqual([null, null, null]);
    expect(monthlyKit(null)?.name).toBe("Plano do mês");
    expect(nbsp(monthlyOption("nutri")!.sample)).toBe("1 mês R$ 250,00 · 3 meses R$ 750,00");
  });

  it("toda profissão tem o seu, sem travessão nem preço em quem só faz orçamento", () => {
    for (const pack of Object.values(PACKS)) {
      const kit = monthlyKit(pack.id);
      if (!kit) continue;
      expect(kit.examples, pack.id).toMatch(/^\p{Lu}/u);
      expect(JSON.stringify(kit), pack.id).not.toMatch(/—|–|promo|garantid|resultado/i);
      if (pack.careful.quoteOnly) expect(kit.month, pack.id).toBeNull();
      expect(monthlyOption(pack.id)!.sample, pack.id).not.toBe("");
    }
  });
});

describe("a primeira do pacote, na palavra do ramo", () => {
  const first = (id: PackId) => firstVisit(monthlyKit(id)?.word);
  it("concorda com a palavra", () => {
    expect(firstVisit(undefined)).toEqual({ day: "Escolha o dia da primeira consulta", prefer: "Quando você prefere a primeira consulta?" });
    expect(first("nutri").day).toBe("Escolha o dia da primeira consulta");
    expect(first("barbeiro")).toEqual({ day: "Escolha o dia do primeiro corte", prefer: "Quando você prefere o primeiro corte?" });
    expect(first("psico").day).toBe("Escolha o dia da primeira sessão");
    expect(first("personal").day).toBe("Escolha o dia do primeiro treino");
    expect(first("diarista").day).toBe("Escolha o dia da primeira diária");
    // "o dia do primeiro dia"
    expect(first("cuidadora").day).toBe("Escolha o primeiro dia");
  });
  it("nenhuma profissão fica com o gênero trocado", () => {
    const words = new Set((Object.keys(PACKS) as PackId[]).flatMap((id) => { const w = monthlyKit(id)?.word[0]; return w ? [`${firstVisit([w, ""]).prefer.includes(" a ") ? "a" : "o"} ${w}`] : []; }));
    expect([...words].sort()).toEqual(["a aula", "a consulta", "a diária", "a entrega", "a lavagem", "a reunião", "a sessão", "a viagem", "a visita", "o atendimento", "o banho", "o corte", "o dia", "o ensaio", "o treino"]);
  });
});
