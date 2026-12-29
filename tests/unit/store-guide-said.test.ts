import { describe, expect, it } from "vitest";
import { moneyFor, moneyIn, numberFor, readSaid, whose, type Per } from "@/lib/store-guide/said";

const said = (story: string, ...turns: [string, string][]) => readSaid({ story, turns: turns.map(([question, answer]) => ({ question, answer })) });
const moneys = (story: string, ...turns: [string, string][]) => said(story, ...turns).moneys.map((m) => [m.cents / 100, m.per]);

describe("preço escrito do jeito que a pessoa fala", () => {
  it.each<[string, [number, Per | undefined][]]>([
    ["fatia 12", [[12, undefined]]],
    ["fatia R$ 12,00", [[12, undefined]]],
    ["fatia R$12", [[12, undefined]]],
    ["fatia a 12 reais", [[12, undefined]]],
    ["fatia por doze reais", [[12, undefined]]],
    ["fatia custa vinte e cinco reais", [[25, undefined]]],
    ["coxinha 2,50", [[2.5, undefined]]],
    ["coxinha 5 reais e 50 centavos", [[5.5, undefined]]],
    ["bala 50 centavos", [[0.5, undefined]]],
    ["vestido 1.200", [[1200, undefined]]],
    ["projeto dois mil e quinhentos reais", [[2500, undefined]]],
    ["projeto 3 mil reais", [[3000, undefined]]],
    ["corte 35, barba 25 e os dois 50", [[35, undefined], [25, undefined], [50, undefined]]],
    ["bolo 60 o kg", [[60, "kg"]]],
    ["bolo por quilo a 60 reais", [[60, "kg"]]],
    ["bolo R$ 60/kg", [[60, "kg"]]],
    ["bolo de 2 kg 120 reais", [[120, undefined]]],
    ["pintura 25 o m²", [[25, "m2"]]],
    ["tecido 30 reais o metro", [[30, "m"]]],
    ["pedreiro diária 200", [[200, "diaria"]]],
    ["cobro 200 por dia", [[200, "diaria"]]],
    ["aula 80 a hora", [[80, "hora"]]],
    ["cento de brigadeiro 130 e meio cento 70", [[130, 100], [70, 50]]],
    ["brigadeiro R$ 130 o cento", [[130, 100]]],
    ["25 unidades por 30 reais", [[30, 25]]],
    ["pacote de 4 sessões por 200", [[200, 4]]],
    ["kit com 3 por 50 reais", [[50, 3]]],
    ["bombom 3 por 10", [[10, 3]]],
    ["brigadeiro 1,50 cada", [[1.5, 1]]],
    ["mensalidade 150", [[150, "mes"]]],
    ["buffet 45 por pessoa", [[45, "pessoa"]]],
  ])("%s", (text, want) => expect(moneys(text)).toEqual(want));

  it.each([
    "tenho 12 anos de experiência", "trabalho há 12 anos", "corte leva 40 minutos", "atendo das 8 às 18", "abro das 8h às 18h", "abro 18:30", "bolo com 3 dias de prazo", "bolo de 2 kg", "piso 60 m2", "desde 1998", "loja aberta em 2010",
    "meu zap é 18 99123-4567", "fone (18) 3222-1234", "rua das flores 123", "do 34 ao 44", "10% de desconto", "vendo 25, 50 e 100 unidades", "3 sabores", "pacote com 10 aulas", "foto 3x4", "trabalho com 2 ajudantes", "sirvo 30 a 50 pessoas", "fogão 4 bocas", "refrigerante 1,5 litro", "parcelo em 3x",
  ])("não é preço: %s", (text) => expect(moneys(text)).toEqual([]));

  it("resposta só com número vale pelo que a pergunta pediu", () => {
    expect(moneys("Vendo fatia de bolo", ["Qual é o preço da fatia?", "12"])).toEqual([[12, undefined]]);
    expect(moneys("Faço bolo", ["Quantos dias de prazo você precisa?", "3"])).toEqual([]);
    expect(said("Faço bolo", ["Quantos dias de prazo você precisa?", "3"]).days.map((d) => d.value)).toEqual([3]);
    expect(said("Faço corte", ["Quanto tempo demora o corte?", "40"]).minutes.map((d) => d.value)).toEqual([40]);
    expect([...said("Vendo docinho", ["Em quais quantidades?", "25, 50 e 100"]).units]).toEqual(expect.arrayContaining([25, 50, 100]));
  });
  it("a pergunta do assistente não prova nada", () => expect(moneys("Vendo fatia de bolo", ["A fatia custa R$ 15,00?", "Não sei"])).toEqual([]));
  it("lê o valor que outro texto diz", () => expect(moneyIn("Cobre R$ 15,00 ou uns vinte reais.")).toEqual([1500, 2000]));
});

describe("quantidade, tempo, prazo e tamanhos", () => {
  it.each<[string, number[]]>([
    ["vendo por cento e meio cento", [50, 100]], ["dúzia e meia dúzia", [6, 12]], ["vendo 25, 50 e 100 unidades", [25, 50, 100]], ["pacote de 10 e de 20 fotos", [10, 20]], ["caixa com 12", [12]], ["cem salgados", [100]], ["pacote de quatro sessões", [4]],
    ["10 por cento de desconto", []], ["tenho 12 anos de experiência", []], ["bolo de 2 kg", []],
  ])("%s", (text, want) => expect([...said(text).units].sort((a, b) => a - b)).toEqual(want));
  it.each<[string, number[]]>([
    ["corte leva 40 minutos", [40]], ["demora 1h30", [90]], ["demora 1 hora e meia", [90]], ["uma hora", [60]], ["1 hora e 20 min", [80]], ["meia hora", [30]], ["duas horas", [120]], ["atendo das 8h às 18h", []], ["cobro por hora", []],
  ])("tempo: %s", (text, want) => expect(said(text).minutes.map((m) => m.value)).toEqual(want));
  it.each<[string, number[]]>([
    ["com 3 dias de antecedência", [3]], ["uma semana de prazo", [7]], ["peça 48 horas antes", [2]], ["abro 5 dias por semana", []], ["trabalho há 20 dias", []],
  ])("prazo: %s", (text, want) => expect(said(text).days.map((m) => m.value)).toEqual(want));
  it("do P ao GG, do 34 ao 38", () => {
    expect(said("camiseta do P ao GG").sizes).toEqual(["p", "m", "g", "gg"]);
    expect(said("tênis do 34 ao 38").sizes).toEqual(["34", "35", "36", "37", "38"]);
    expect(said("calça do 36 ao 42").sizes).toEqual(["36", "38", "40", "42"]);
    expect(said("atendo dos 18 ao 40 anos").sizes).toEqual([]);
  });
});

describe("de quem é o número", () => {
  const others = ["Bolo de festa", "Torta"];
  const any = () => true;
  it("reconhece o trecho do item, no plural também", () => {
    expect(whose("fatias r$ 12,00", "Fatia de bolo", others)).toBe("own");
    expect(whose("bolo de festa r$ 90,00", "Fatia de bolo", others)).toBe("other");
    expect(whose("r$ 90,00", "Fatia de bolo", others)).toBe("loose");
  });
  it("preço de outro item vira confirmação; o próprio, escrito, vence", () => {
    const s = said("Fatia 12, torta 80");
    expect(moneyFor(s, { name: "Fatia", others: ["Torta"], cents: 1200, fits: any })).toEqual({ cents: 1200, confirm: false });
    expect(moneyFor(s, { name: "Fatia", others: ["Torta"], cents: 8000, fits: any })).toEqual({ cents: 1200, confirm: true });
    expect(moneyFor(s, { name: "Pudim", others: ["Torta", "Fatia"], cents: 8000, fits: any })).toEqual({ cents: 8000, confirm: true });
    expect(moneyFor(s, { name: "Fatia", others: ["Torta"], cents: 1500, fits: any })).toEqual({ cents: 1200, confirm: true });
    expect(moneyFor(said("Fatia de bolo"), { name: "Fatia", others: [], cents: 1500, fits: any })).toBeUndefined();
  });
  it("taxa de entrega não é preço do item, mas é o do frete", () => {
    const s = said("Marmita. Entrega 5 reais. Frete 80 reais");
    expect(moneyFor(s, { name: "Marmita", others: [], cents: 500, fits: any })).toBeUndefined();
    expect(moneyFor(s, { name: "Frete", others: [], cents: 8000, fits: any })).toEqual({ cents: 8000, confirm: false });
  });
  it("tempo dito para outro serviço não vale", () => {
    const s = said("corte 40 minutos, barba 20 minutos");
    expect(numberFor(s.minutes, any, "Barba", ["Corte"])).toBe(20);
    expect(numberFor(s.minutes, (n) => n === 40, "Barba", ["Corte"])).toBeUndefined();
  });
});
