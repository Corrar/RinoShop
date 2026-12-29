import { describe, expect, it } from "vitest";
import type { ChargeTrade } from "@/lib/charge-mode";
import { localReply } from "@/lib/store-guide/local";
import { isAnswer, type GuidePlan, type GuideStore, type GuideTurn } from "@/lib/store-guide/types";

const GOODS = ["sweets", "food", "fashion", "retail"];
const store = (trade: ChargeTrade, over: Partial<GuideStore> = {}): GuideStore => ({ trade, category: "Loja", service: !GOODS.includes(trade), health: trade === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], ...over });
const plan = (story: string, trade: ChargeTrade, turns: GuideTurn[] = []): GuidePlan => {
  const r = localReply({ story, turns }, store(trade));
  if (!("items" in r)) throw new Error(`não virou sugestão: ${JSON.stringify(r)}`);
  // o valor vem com espaço que não quebra a linha
  return { ...r, asks: r.asks.map((a) => ({ ...a, question: a.question.replace(/\u00a0/g, " ") })) };
};
/** "Coxinha fixed 600" */
const lines = (p: GuidePlan) => p.items.map((i) => [i.name, i.fix.mode, i.fix.unit, i.fix.price ?? i.asks.find((a) => a.key === "price")?.value, ...(i.fix.packs ?? []).map((x) => `${x.units}=${x.price ?? "?"}`), ...(i.fix.flavors?.items ?? []).flatMap((x) => (x.price ? `${x.name}=${x.price}` : []))].filter(Boolean).join(" "));

describe("lista falada, sem vírgula e sem preço", () => {
  it.each<[string, ChargeTrade, string[]]>([
    ["vendo coxinha kibe esfirra e pastel", "food", ["Coxinha", "Kibe", "Esfirra", "Pastel"]],
    ["Vendo salgados coxinha kibe pastel", "food", ["Coxinha", "Kibe", "Pastel"]],
    ["faço bolo de cenoura torta de limão pudim e brownie", "sweets", ["Bolo de cenoura", "Torta de limão", "Pudim", "Brownie"]],
    ["brigadeiro beijinho cajuzinho", "sweets", ["Brigadeiro", "Beijinho", "Cajuzinho"]],
    ["corte barba sobrancelha", "beauty", ["Corte", "Barba", "Sobrancelha"]],
    ["vendo vestido saia blusa e calça", "fashion", ["Vestido", "Saia", "Blusa", "Calça"]],
    ["vendo caderno caneta lápis e mochila", "retail", ["Caderno", "Caneta", "Lápis", "Mochila"]],
    ["tenho arroz feijão óleo e açúcar", "retail", ["Arroz", "Feijão", "Óleo", "Açúcar"]],
    ["troco tomada chuveiro e lâmpada", "install", ["Troca de tomada", "Troca de chuveiro", "Troca de lâmpada"]],
  ])("%s", (story, trade, names) => {
    expect(plan(story, trade).items.map((i) => i.name)).toEqual(names);
  });

  it("só o público da loja não é item", () => {
    expect(plan("Minha loja é de roupa feminina e infantil", "fashion").items).toEqual([]);
  });

  it.each<[string, ChargeTrade, string]>([
    ["Vendo bolo brigadeiro", "sweets", "Bolo brigadeiro"],
    ["Faço torta mousse de maracujá", "sweets", "Torta mousse de maracujá"],
    ["Vendo sanduíche de pão francês", "food", "Sanduíche de pão francês"],
    ["Vendo copo da felicidade", "sweets", "Copo da felicidade"],
    ["Vendo capa de caderno", "retail", "Capa de caderno"],
    ["Vendo bolo com brigadeiro", "sweets", "Bolo com brigadeiro"],
    ["Vendo camisa polo", "fashion", "Camisa polo"],
  ])("um nome só continua um: %s", (story, trade, name) => {
    expect(plan(story, trade).items.map((i) => i.name)).toEqual([name]);
  });
});

describe("valor por mês", () => {
  const story = "marmita fitness 300 por mês";
  it("pergunta quantas vêm no mês, em vez de só pedir preço", () => {
    const p = plan(story, "food");
    expect(p.asks).toEqual([{ id: "ask-mes-1", question: "Marmita fitness por R$ 300,00 no mês: são quantas unidades?", options: ["10", "20", "30"] }]);
    expect([p.items[0].name, p.items[0].fix.price]).toEqual(["Marmita fitness", undefined]);
  });
  it("com o número, vira pacote com esse valor", () => {
    const [ask] = plan(story, "food").asks;
    const p = plan(story, "food", [{ question: ask.question, answer: "20" }]);
    expect([p.asks, lines(p)]).toEqual([[], ["Marmita fitness qty 20=30000"]]);
  });
  it("sem número, fica o valor do mês para conferir", () => {
    const [ask] = plan(story, "food").asks;
    const p = plan(story, "food", [{ question: ask.question, answer: "Não sei dizer" }]);
    expect([p.asks, p.items[0].description, p.items[0].asks]).toEqual([[], "Valor por mês.", [expect.objectContaining({ key: "price", value: 30000 })]]);
  });
  it("em serviço, pergunta as visitas", () => {
    const [ask] = plan("Faço limpeza de piscina, 250 por mês", "other").asks;
    expect(ask).toEqual({ id: "ask-mes-1", question: "Limpeza de piscina por R$ 250,00 no mês: são quantas visitas?", options: ["1", "2", "4"] });
    expect(lines(plan("Faço limpeza de piscina, 250 por mês", "other", [{ question: ask.question, answer: "quatro" }]))).toEqual(["Limpeza de piscina qty 4=25000"]);
  });
  it("aula por mês continua no caminho do curso, e o aluguel da loja não é item", () => {
    expect(plan("Dou aula de violão em turma, 150 por mês", "other").asks).toEqual([]);
    expect(plan("Vendo coxinha a 6. Pago 800 de aluguel por mês", "food").asks).toEqual([]);
  });
});

/* Histórias de ramos variados, dos dois lados: o que vira, com o valor certo, e o que não pode virar */
describe("histórias de ramos variados", () => {
  it.each<[string, ChargeTrade, string[], RegExp]>([
    ["Vendo marmita pequena 15 e grande 20, entrego no centro por 5", "food", ["Marmita fixed Pequena=1500 Grande=2000"], /entreg|centro/i],
    ["Hambúrguer artesanal 28, batata 15 e refri 6. Abro das 18 às 23", "food", ["Hambúrguer artesanal fixed 2800", "Batata fixed 1500", "Refri fixed 600"], /abro|18|23/i],
    ["Cento de coxinha 90 e cento de kibe 95, para festa", "food", ["Coxinha qty 50=? 100=9000", "Kibe qty 50=? 100=9500"], /festa/i],
    ["Bolo de pote 12 e brownie 8. Aceito encomenda no zap", "sweets", ["Bolo de pote fixed 1200", "Brownie fixed 800"], /zap|encomenda/i],
    ["Faço bolo de aniversário a 70 o quilo", "sweets", ["Bolo de aniversário measure kg 7000"], /quilo/i],
    ["Trufa 5 cada ou 6 por 25", "sweets", ["Trufa qty 1=500 6=2500"], /cada/i],
    ["Corte 35, barba 25 e sobrancelha 15, com hora marcada", "beauty", ["Corte fixed 3500", "Barba fixed 2500", "Sobrancelha fixed 1500"], /hora/i],
    ["Faço progressiva a partir de 150, muda com o cabelo", "beauty", ["Progressiva from 15000"], /cabelo/i],
    ["Banho 50 e tosa 40, busco o pet em casa", "pet", ["Banho fixed 5000", "Tosa fixed 4000"], /busco|casa/i],
    ["Sou eletricista, troco tomada por 60 e instalo chuveiro por 90", "install", ["Troca de tomada fixed 6000", "Instalação de chuveiro fixed 9000"], /eletricista/i],
    ["Sou pedreiro e cobro 250 a diária", "install", ["Diária de pedreiro measure diaria 25000"], /sou/i],
    ["Assento piso por 45 o metro quadrado", "install", ["Assentamento de piso measure m2 4500"], /metro/i],
    ["Faço barra de calça 20 e ajuste de vestido 40", "other", ["Barra de calça fixed 2000", "Ajuste de vestido fixed 4000"], /^calça/i],
    ["Aula particular de inglês 60 a hora", "other", ["Aula particular de inglês measure hora 6000"], /^hora/i],
    ["Ensaio de gestante 350 e casamento sob orçamento", "photo", ["Ensaio de gestante fixed 35000", "Casamento quote"], /orçamento/i],
    ["Caneca personalizada 35 e convite por quantidade", "retail", ["Caneca personalizada fixed 3500", "Convite qty 50=? 100=?"], /quantidade/i],
    ["Xerox 0,50 e encadernação 12", "retail", ["Xerox fixed 50", "Encadernação fixed 1200"], /^0|^12/],
    ["Vestido 120, blusa 60 e saia 80, do P ao GG", "fashion", ["Vestido fixed 12000", "Blusa fixed 6000", "Saia fixed 8000"], /gg/i],
    ["Arroz 5 kg 28 e feijão 8,50", "retail", ["Arroz 5 kg fixed 2800", "Feijão fixed 850"], /^5/],
    ["Picanha 79,90 o kg e linguiça 24,90 o kg", "food", ["Picanha measure kg 7990", "Linguiça measure kg 2490"], /^kg/i],
    ["Fralda 45 e sabonete 4. Vendo remédio também", "retail", ["Fralda fixed 4500", "Sabonete fixed 400"], /rem[eé]dio/i],
    ["Troca de óleo 120 e alinhamento 80", "auto", ["Troca de óleo fixed 12000", "Alinhamento fixed 8000"], /^120/],
    ["Lavo carro por 40 e moto por 20", "auto", ["Lavagem de carro fixed 4000", "Lavagem de moto fixed 2000"], /^carro|^moto$/i],
    ["Decoração de festa sob orçamento e aluguel de mesa 15", "other", ["Decoração de festa quote", "Aluguel de mesa fixed 1500"], /orçamento/i],
    ["Alugo pula-pula 200 e faço kit festa 180", "other", ["Aluguel de pula-pula fixed 20000", "Kit festa from 18000"], /^festa/i],
    ["Faço portão e grade, só dou preço depois de ver", "install", ["Portão quote", "Grade quote"], /depois/i],
    ["Limpeza de pele 90, leva 60 minutos", "beauty", ["Limpeza de pele fixed 9000"], /minuto/i],
    ["Conserto de celular a partir de 80, busco e levo", "other", ["Conserto de celular from 8000"], /busco|levo/i],
  ])("%s", (story, trade, right, wrong) => {
    const p = plan(story, trade);
    expect(lines(p)).toEqual(right);
    for (const i of p.items) expect(i.name).not.toMatch(wrong);
    expect(isAnswer(p)).toBe(false);
  });
});
