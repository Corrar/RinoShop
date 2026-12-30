/** Os defeitos que sobraram no Assistente sem IA: faixa de tempo e de preço, tamanho depois do preço, OAB, sob orçamento, combo, "meu horário", dúvida e lista pedida com número. */
import { describe, expect, it } from "vitest";
import { itemStory } from "@/components/painel/guide/carry";
import { nameHint } from "@/components/painel/charge/check";
import type { ChargeTrade } from "@/lib/charge-mode";
import { cleanPlan } from "@/lib/store-guide/clean";
import { localReply } from "@/lib/store-guide/local";
import { isAnswer, type GuidePlan, type GuideReply, type GuideStore } from "@/lib/store-guide/types";
import { attends } from "@/lib/trade-fill";
import { PACKS, type PackId } from "@/lib/trade-packs";

const shop = (pack: PackId | null, over: Partial<GuideStore> = {}): GuideStore => {
  const trade: ChargeTrade = pack ? PACKS[pack].kind : "other";
  return { trade, category: "Serviços", service: true, health: trade === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], pack, ...over };
};
const goods = (trade: ChargeTrade) => shop(null, { trade, category: "Loja", service: false });
const plan = (r: GuideReply): GuidePlan => {
  if (!("items" in r)) throw new Error(JSON.stringify(r));
  return r;
};
const reply = (story: string, s: GuideStore) => localReply({ story, turns: [] }, s);
const told = (story: string, s: GuideStore) => plan(reply(story, s));
function chat(s: GuideStore, story: string, ...more: string[]): GuidePlan {
  let p = told(story, s);
  more.forEach((_, n) => {
    const before = { lead: p.lead, items: p.items.map((i) => ({ name: i.name, description: i.description, section: i.section, fix: i.fix, minutes: i.minutes, leadDays: i.leadDays, returnDays: i.returnDays, common: i.common, on: !i.off })), works: p.works.map((w) => w.title), steps: p.steps.map((x) => x.id) };
    p = plan(localReply({ story, turns: more.slice(0, n + 1).map((answer) => ({ question: "", answer })), before }, s));
  });
  return p;
}
const card = (name: string, price: string) => itemStory({ name, description: "", minutes: null, returns: null, price });
/** o item do cadastro com o que ela escreveu embaixo */
const under = (s: GuideStore, name: string, price: string, extra: string) => told(`${card(name, price)}\n${extra}`, s);
const prices = (p: GuidePlan) => p.items.map((i) => [i.name, i.fix.price ?? 0]);
const ways = (p: GuidePlan) => p.items.map((i) => [i.name, i.fix.mode, i.fix.price ?? 0]);
const sizes = (p: GuidePlan) => p.items[0].fix.flavors?.items.map((x) => [x.name, x.price]);
const spaces = (s: string) => s.replace(/\u00a0/g, " ");

describe("faixa de tempo não é preço", () => {
  it.each([
    ["cabelo", "corte 30-40 min 45 reais", "Corte", 4500, 45],
    ["cabelo", "escova 30-40 minutos por 50", "Escova", 5000, 45],
    ["cabelo", "corte: 30-40 min, R$ 45", "Corte", 4500, 45],
    ["cabelo", "corte 40/50 min 45 reais", "Corte", 4500, 60],
    ["cabelo", "corte 40/50 min, 45 reais", "Corte", 4500, 60],
    ["cabelo", "corte 30–40 min 45 reais", "Corte", 4500, 45],
    ["cabelo", "manutenção 60-90 min R$ 120", "Manutenção", 12_000, 90],
    ["cabelo", "corte 45 reais, 30-40 min", "Corte", 4500, 45],
    ["cabelo", "corte 45 30-40 min", "Corte", 4500, 45],
    ["cabelo", "corte 45 30/40 minutos", "Corte", 4500, 45],
    ["cabelo", "corte 1-2h 80", "Corte", 8000, 120],
    ["cabelo", "progressiva 2-3 horas 200", "Progressiva", 20_000, 180],
  ] as [PackId, string, string, number, number][])("com o preço junto, %s: %s", (pack, story, name, price, minutes) => {
    const p = told(story, shop(pack));
    expect(p.items.map((i) => [i.name, i.fix.price ?? 0, i.minutes])).toEqual([[name, price, minutes]]);
    expect(p.advice).not.toContain("Não achei o lugar");
  });
  it.each([
    ["massagem", "massagem 30-40 minutos", "Massagem"],
    ["estetica", "limpeza de pele 60/90 minutos", "Limpeza de pele"],
    ["cabelo", "corte 40/50 min", "Corte"],
    ["cabelo", "corte 10-19h", "Corte"],
  ] as [PackId, string, string][])("sem o preço, pergunta, %s: %s", (pack, story, name) => {
    const { items } = told(story, shop(pack));
    expect(items.map((i) => [i.name, i.fix.price, i.asks.map((a) => [a.key, a.value])])).toEqual([[name, undefined, [["price", undefined]]]]);
  });
  it.each([
    ["cabelo", "corte 40, aberto 10-19h", [["Corte", 4000]]],
    ["cabelo", "aberto 10-19h, corte 40", [["Corte", 4000]]],
    ["cabelo", "corte 45 reais 30-40min, barba 20-30 min 25 reais", [["Corte", 4500], ["Barba", 2500]]],
  ] as [PackId, string, [string, number][]][])("horário e dois serviços, %s: %s", (pack, story, want) => {
    const p = told(story, shop(pack));
    expect(prices(p)).toEqual(want);
    expect(p.advice).not.toContain("Não achei o lugar");
  });
  it("o horário da loja de comida não vira aviso de preço", () => {
    const p = told("marmita 20, abro 10-14h", goods("food"));
    expect(prices(p)).toEqual([["Marmita", 2000]]);
    expect(p.advice).not.toContain("10,00");
  });
  it.each([
    ["aulas", "aula de violão 70/45min", 7000, 45],
    ["cabelo", "corte 40 30 min", 4000, 30],
    ["cabelo", "corte 45/30 min", 4500, 30],
    ["cabelo", "corte 80/1h", 8000, 60],
    ["cabelo", "corte por 40 45 min", 4000, 45],
  ] as [PackId, string, number, number][])("o par que não parece faixa continua preço e tempo, %s: %s", (pack, story, price, minutes) => {
    expect(told(story, shop(pack)).items.map((i) => [i.fix.price, i.minutes])).toEqual([[price, minutes]]);
  });
});

describe("a partir de com o tempo depois", () => {
  it.each([
    ["progressiva a partir de 150 de 2 horas", "Progressiva", 15_000, 120],
    ["mechas a partir de 350 3 horas", "Mechas", 35_000, 180],
    ["mechas a partir de 350 em 3 horas", "Mechas", 35_000, 180],
    ["mechas a partir de 350-3h", "Mechas", 35_000, 180],
    ["corte a partir de 40 45 minutos", "Corte", 4000, 45],
  ])("%s", (story, name, price, minutes) => {
    const p = told(story, shop("cabelo"));
    expect(p.items.map((i) => [i.name, i.fix.mode, i.fix.price, i.minutes])).toEqual([[name, "from", price, minutes]]);
    expect(p.advice).not.toContain("Não achei o lugar");
  });
  it("a partir de uma faixa de tempo ainda pergunta", () => {
    expect(told("corte a partir de 30-40 min", shop("cabelo")).items.map((i) => i.fix.price)).toEqual([undefined]);
  });
});

describe("preço antes do tamanho, embaixo do item do cadastro", () => {
  const PMG = [["Pequeno", 4000], ["Médio", 5000], ["Grande", 6000]];
  it.each([
    ["40 o pequeno, 50 o médio e 60 o grande", PMG],
    ["40 reais pequeno, 50 reais médio e 60 reais grande", PMG],
    ["40 para o pequeno, 50 para o médio e 60 para o grande", PMG],
    ["40 no pequeno, 50 no médio e 60 no grande", PMG],
    ["cobro 40 o pequeno e 60 o grande", [PMG[0], PMG[2]]],
    ["R$ 40 P, R$ 50 M e R$ 60 G", [["P", 4000], ["M", 5000], ["G", 6000]]],
    ["40 P\n50 M\n60 G", [["P", 4000], ["M", 5000], ["G", 6000]]],
    ["R$ 40 curto, R$ 50 médio, R$ 60 longo", [["Curto", 4000], ["Médio", 5000], ["Longo", 6000]]],
    ["40 pequeno, 50 médio, 60 grande", PMG],
    ["pequeno 40 médio 50 grande 60", PMG],
    ["40 cabelo curto, 50 cabelo médio e 60 cabelo longo", [["Curto", 4000], ["Médio", 5000], ["Longo", 6000]]],
    ["pequeno por 40, médio por 50 e grande por 60", PMG],
    ["P: 40\nM: 50\nG: 60", [["P", 4000], ["M", 5000], ["G", 6000]]],
  ] as [string, unknown][])("banho: %s", (extra, want) => {
    const p = under(shop("banho-tosa"), "Banho", "50", extra);
    expect(p.items.map((i) => i.name)).toEqual(["Banho"]);
    expect(sizes(p)).toEqual(want);
  });
  it("pizza broto e grande", () => {
    const p = under(goods("food"), "Pizza", "40", "30 a broto e 50 a grande");
    expect([p.items.map((i) => i.name), sizes(p)]).toEqual([["Pizza"], [["Broto", 3000], ["Grande", 5000]]]);
  });
  it.each(["18 a P, 22 a M e 25 a G", "18 P 22 M 25 G", "P 18 M 22 G 25"])("marmita: %s", (extra) => {
    const p = under(goods("food"), "Marmita", "20", extra);
    expect(p.items.map((i) => i.name)).toEqual(["Marmita"]);
    expect(sizes(p)).toEqual([["P", 1800], ["M", 2200], ["G", 2500]]);
  });
  it.each([
    ["pequeno 40, 50 médio, grande 60", "40,00"],
    ["pequeno 40, 60 o grande", "60,00"],
    ["P e M 18, G 25", "18,00"],
    ["P 18, M 22 e G", "22,00"],
    ["pequeno 40, pequeno 45 e grande 60", "45,00"],
    ["40 o pequeno, 55 o médio e 60 o grande, 70", "Alguns preços ficaram de fora"],
  ])("quando sobra preço ou tamanho, fica o do cadastro, e é dito: %s", (extra, said) => {
    const p = under(shop("banho-tosa"), "Banho", "50", extra);
    expect(ways(p)).toEqual([["Banho", "fixed", 5000]]);
    expect(sizes(p)).toBeUndefined();
    expect(p.advice).toContain(said);
  });
  it("o que é de outra coisa não estraga os tamanhos", () => {
    const p = under(goods("food"), "Marmita", "20", "P 18, M 22, G 25, com bebida 30");
    expect(sizes(p)).toEqual([["P", 1800], ["M", 2200], ["G", 2500]]);
    expect(p.advice).toContain("30,00");
  });
});

describe("advogado: na dúvida, é atendimento", () => {
  const s = shop("advogado");
  const LEGAL = ["registro de marca", "causa trabalhista", "abertura de empresa", "holding familiar", "liminar", "cobrança de dívida", "acordo", "diligência", "hora técnica", "alimentos", "kit divórcio", "kit inventário e partilha", "quadro societário", "luvas comerciais", "bolsa família", "produtos rurais", "jogos de azar", "revisão de juros", "apostila de Haia"];
  it.each([...LEGAL.map((n) => `${n} 900`), "causas de família a partir de 800", "vendo liminar 900", "vendo consulta 200"])("sob orçamento, com o aviso: %s", (story) => {
    const p = told(story, s);
    expect(p.items.length).toBeGreaterThan(0);
    for (const i of p.items) expect([i.fix.mode, i.fix.price ?? 0, i.asks.length], i.name).toEqual(["quote", 0, 0]);
    expect(p.advice).toContain("OAB");
    expect(p.advice).not.toMatch(/R\$/);
  });
  it.each([
    ["vendo livro de direito 80 e caneca 40", [["Livro de direito", 8000], ["Caneca", 4000]]],
    ["camiseta 50", [["Camiseta", 5000]]],
    ["kit de canecas 90", [["Kit de canecas", 9000]]],
    ["vendo moletom 120", [["Moletom", 12_000]]],
    ["planner 60", [["Planner", 6000]]],
  ] as [string, [string, number][]][])("produto fica com o preço: %s", (story, want) => {
    const p = told(story, s);
    expect(prices(p)).toEqual(want);
    expect(p.advice).not.toContain("OAB");
  });
  it("a frase não fala de valor nem de total em item sob orçamento", () => {
    expect(told("hora técnica 300", s).advice).not.toContain("já vê o total");
    expect(told("causas de família a partir de 800", s).advice).not.toContain("menor valor");
  });
  it("vendo bolo e faço inventário: cada um do seu jeito", () => {
    expect(ways(told("vendo bolo 30 e faço inventário 900", s))).toEqual([["Bolo", "fixed", 3000], ["Inventário", "quote", 0]]);
  });
  it("o cadastro pensa igual ao Assistente", () => {
    for (const n of LEGAL) {
      expect(attends(PACKS.advogado, n), n).toBe(true);
      expect(nameHint(n, "project", "fixed", PACKS.advogado).hint, n).toMatchObject({ mode: "quote" });
    }
    for (const n of ["Livro", "Caneca", "Kit de canecas", "Código de processo civil comentado"]) expect(attends(PACKS.advogado, n), n).toBe(false);
  });
  it("nas outras profissões, o produto e o serviço não mudam", () => {
    expect(attends(PACKS.nutri, "Kit higiene")).toBe(false);
    expect(attends(PACKS.nutri, "Alimentos congelados")).toBe(false);
    expect(attends(PACKS.nutri, "Consulta")).toBe(true);
  });
  it("com a IA ligada também", () => {
    const row = (name: string, price: string) => ({ name, description: "", section: "", why: "", mode: "fixed", unit: "", price, packs: [], choices: null, minutes: 0, leadDays: 0 });
    const raw = { possible: true, message: "", heard: "", lead: "items", advice: "", service: "", asks: [], items: [row("Holding familiar", "5000"), row("Livro", "60")], works: [], steps: [] };
    const p = cleanPlan({ story: "holding familiar 5000 e vendo livro 60", turns: [] }, s, raw);
    expect(ways(plan(p!))).toEqual([["Holding familiar", "quote", 0], ["Livro", "fixed", 6000]]);
  });
});

describe("faixa de preço: o maior valor nunca é o preço", () => {
  const s = shop("cabelo");
  it.each([
    ["entre 40 e 80", 4000], ["fica entre 60 e 90", 6000], ["varia entre 40 e 80", 4000], ["varia de 40 a 80", 4000], ["de 40 a 80", 4000], ["de 40 a 80 reais", 4000], ["40 a 80 reais", 4000],
    ["entre R$ 40 e R$ 80", 4000], ["entre 80 e 40", 4000], ["custa entre 40 e 80 dependendo do cabelo", 4000], ["no mínimo 40 e no máximo 80", 4000], ["de quarenta a oitenta reais", 4000],
  ] as [string, number][])("vira a partir do menor: %s", (extra, from) => {
    const p = under(s, "Hidratação", "50", extra);
    expect(ways(p)).toEqual([["Hidratação", "from", from]]);
    expect(p.advice).not.toContain("Não achei o lugar");
  });
  it.each([
    ["de 50 para 60", "fixed", 6000],
    ["era 40 agora é 80", "fixed", 8000],
    ["entre 30 e 40 minutos", "fixed", 5000],
    ["de 8 a 12", "fixed", 5000],
    ["de 30 a 40 minutos", "fixed", 5000],
  ] as [string, string, number][])("o que não é faixa de preço continua como era: %s", (extra, mode, price) => {
    expect(ways(under(s, "Hidratação", "50", extra))).toEqual([["Hidratação", mode, price]]);
  });
  it("a faixa de outro dia não troca o preço, e é dita", () => {
    const p = under(s, "Hidratação", "50", "entre 40 e 80 no sábado");
    expect(ways(p)).toEqual([["Hidratação", "fixed", 5000]]);
    expect(p.advice).toContain("80,00");
  });
  it("na história também", () => {
    const p = told("hidratação entre 40 e 80", s);
    expect(ways(p)).toEqual([["Hidratação", "from", 4000]]);
    expect(p.advice).not.toContain("Não achei o lugar");
    expect(ways(told("corte 50, hidratação varia de 40 a 80 e escova 60", s))).toEqual([["Corte", "fixed", 5000], ["Hidratação", "from", 4000], ["Escova", "fixed", 6000]]);
    expect(ways(chat(s, "corte 50", "o corte fica entre 40 e 80"))).toEqual([["Corte", "from", 4000]]);
  });
});

describe("sob orçamento e esconder o preço, dito de qualquer jeito", () => {
  const mega = (extra: string) => reply(`${card("Mega hair", "800")}\n${extra}`, shop("cabelo"));
  it.each([
    "quero deixar sob orçamento", "melhor deixar sob orçamento", "quero por sob orçamento", "tem que ser sob orçamento", "coloca como sob orçamento", "é sob orçamento, cada cabelo é diferente", "por orçamento",
    "não quero que apareça o preço", "não quero que o preço apareça", "tira o preço", "quero tirar o preço", "quero esconder o preço", "não quero preço", "oculta o valor", "não quero que mostre o preço", "quero que o preço não apareça",
  ])("vira sob orçamento: %s", (extra) => {
    const p = plan(mega(extra));
    expect(p.items.map((i) => [i.name, i.fix.mode, i.fix.price ?? 0, i.asks.length])).toEqual([["Mega hair", "quote", 0, 0]]);
    expect(p.advice).toContain("800,00");
  });
  it.each(["não tira o preço", "não quero esconder o preço", "não quero que tire o preço", "não quero sob orçamento", "não é sob orçamento", "tira o sob orçamento", "não quero mudar o preço"])("o contrário deixa o preço dela: %s", (extra) => {
    expect(ways(plan(mega(extra)))).toEqual([["Mega hair", "fixed", 80_000]]);
  });
  it.each(["como faço para deixar sob orçamento?", "o que é sob orçamento?", "dá pra deixar sob orçamento?"])("pergunta continua dúvida: %s", (extra) => {
    const r = mega(extra);
    expect(isAnswer(r) && r.topics[0]).toBe("sob-orcamento");
  });
  it("com valor escrito embaixo, vale o valor", () => {
    expect(ways(plan(mega("sob orçamento, a partir de 600")))).toEqual([["Mega hair", "from", 60_000]]);
    expect(ways(plan(mega("tira o preço antigo, agora é 900")))).toEqual([["Mega hair", "fixed", 90_000]]);
  });
});

describe("colocar com outro nome é item novo", () => {
  it.each([
    ["barbeiro", "corte 40 e barba 30", "coloca corte e barba 60", [["Corte", 4000], ["Barba", 3000], ["Corte e barba", 6000]]],
    ["barbeiro", "corte 40", "adiciona corte e barba 60", [["Corte", 4000], ["Corte e barba", 6000]]],
    ["barbeiro", "corte 40 e barba 30", "coloca o corte e a barba por 60", [["Corte", 4000], ["Barba", 3000], ["Corte e barba", 6000]]],
    ["barbeiro", "corte 40", "inclui corte e barba por 60 reais", [["Corte", 4000], ["Corte e barba", 6000]]],
    ["unhas", "manicure 25", "coloca manicure e pedicure 50", [["Manicure", 2500], ["Manicure e pedicure", 5000]]],
    ["unhas", "manicure 25 e pedicure 30", "coloca manicure e pedicure 50", [["Manicure", 2500], ["Pedicure", 3000], ["Manicure e pedicure", 5000]]],
    ["banho-tosa", "banho 50", "coloca banho e tosa 90", [["Banho", 5000], ["Banho e tosa", 9000]]],
    ["aulas", "aula de violão 70", "adiciona aula em grupo 40", [["Aula de violão", 7000], ["Aula em grupo", 4000]]],
    ["barbeiro", "corte 40", "adiciona corte e barba por 60 e sobrancelha 15", [["Corte", 4000], ["Corte e barba", 6000], ["Sobrancelha", 1500]]],
  ] as [PackId, string, string, [string, number][]][])("%s: %s, depois %s", (pack, story, more, want) => {
    expect(prices(chat(shop(pack), story, more))).toEqual(want);
  });
  it.each([
    ["corte 40 e barba 30", "coloca corte 50", [["Corte", 5000], ["Barba", 3000]]],
    ["corte 40 e barba 30", "coloca o corte a 50", [["Corte", 5000], ["Barba", 3000]]],
    ["corte 40 e barba 30", "coloca 50 reais no corte", [["Corte", 5000], ["Barba", 3000]]],
    ["corte 40 e barba 30", "coloca corte 50 e barba 35", [["Corte", 5000], ["Barba", 3500]]],
    ["corte 40", "coloca barba 30 e sobrancelha 15", [["Corte", 4000], ["Barba", 3000], ["Sobrancelha", 1500]]],
    ["corte 40", "coloca mais 5 reais no corte", [["Corte", 4500]]],
    ["corte 40, barba 30, corte e barba 60", "coloca corte e barba 65", [["Corte", 4000], ["Barba", 3000], ["Corte e barba", 6500]]],
  ] as [string, string, [string, number][]][])("o mesmo nome só muda o preço: %s, depois %s", (story, more, want) => {
    expect(prices(chat(shop("barbeiro"), story, more))).toEqual(want);
  });
  it("com o tempo e a partir de junto", () => {
    expect(chat(shop("barbeiro"), "corte 40", "coloca corte e barba 60 de 1 hora").items.map((i) => [i.name, i.fix.price, i.minutes])).toEqual([["Corte", 4000, 30], ["Corte e barba", 6000, 60]]);
    expect(ways(chat(shop("barbeiro"), "corte 40", "coloca corte e barba a partir de 60"))).toEqual([["Corte", "fixed", 4000], ["Corte e barba", "from", 6000]]);
  });
  it("pacote do que já existe continua sendo quantidade", () => {
    expect(chat(shop("nutri"), "consulta 200", "coloca pacote de 4 consultas 700").items).toHaveLength(1);
  });
  it("tamanho, cento e item parecido na comida", () => {
    expect(sizes(chat(goods("food"), "marmita P 18 M 22 G 25", "coloca marmita GG 30"))).toEqual([["P", 1800], ["M", 2200], ["G", 2500], ["GG", 3000]]);
    expect(prices(chat(goods("food"), "coxinha 5", "coloca coxinha 6"))).toEqual([["Coxinha", 600]]);
    expect(prices(chat(goods("food"), "coxinha 5", "coloca coxinha de queijo 6"))).toEqual([["Coxinha", 500], ["Coxinha de queijo", 600]]);
  });
});

describe("meu horário não é item", () => {
  it.each([
    ["Meu horário é 10 às 18", 0], ["Meu horário é 9 às 18", 0], ["Meu sinal é 20", 0], ["Minha equipe é 10", 0], ["Meu expediente é 10 às 18", 0], ["Minha idade é 35", 0], ["Meu intervalo é 12", 0], ["Meu desconto é 10", 0],
    ["Minha agenda é 10", 0], ["Minha comissão é 30", 0], ["Meu almoço é 12", 0], ["Minha escova é 50", 1],
  ] as [string, number][])("corte 40. %s", (more, extra) => {
    expect(told(`corte 40. ${more}`, shop("cabelo")).items).toHaveLength(1 + extra);
  });
  it.each(["Meu horário é 10 às 18", "Meu horário é 9 às 18"])("o horário também não vira aviso de preço: %s", (more) => {
    expect(told(`corte 40. ${more}`, shop("cabelo")).advice).not.toMatch(/R\$/);
  });
  it("sozinho, ou na loja de comida", () => {
    const r = reply("Meu horário é 9 às 18", shop("cabelo"));
    expect("items" in r ? r.items : []).toEqual([]);
    expect(prices(told("marmita 20. Meu horário é 10 às 14", goods("food")))).toEqual([["Marmita", 2000]]);
  });
  it("cobro 40 no corte diz o preço do corte, e a taxa da entrega não vira item", () => {
    expect(prices(told("cobro 40 no corte e 30 na barba", shop("barbeiro")))).toEqual([["Corte", 4000], ["Barba", 3000]]);
    expect(prices(told("vendo pf 20 reais, entrega 5 reais no centro e 8 na vila", goods("food")))).toEqual([["Pf", 2000]]);
    expect(prices(told("corte 40, cobro 50 no sábado", shop("barbeiro")))).toEqual([["Corte", 4000]]);
  });
  it("o que é dela continua virando item", () => {
    expect(prices(told("meu corte é 40 e minha barba é 30", shop("barbeiro")))).toEqual([["Corte", 4000], ["Barba", 3000]]);
    expect(prices(told("meu almoço é 25", goods("food")))).toEqual([["Almoço", 2500]]);
    expect(prices(told("meu mega hair é 800", shop("cabelo")))).toEqual([["Mega hair", 80_000]]);
  });
});

describe("outro lugar só conta quando vem junto do não aparece", () => {
  it.each([
    ["mudei o nome da loja e os produtos sumiram", "loja-nao-aparece"],
    ["mudei o horário e meus serviços não aparecem mais", "loja-nao-aparece"],
    ["meus produtos não aparecem depois que mudei o endereço", "loja-nao-aparece"],
    ["fiz promoção e os produtos não aparecem na loja", "loja-nao-aparece"],
    ["os produtos não aparecem para o cliente na loja", "loja-nao-aparece"],
    ["os serviços não aparecem lá na agenda", "agenda"],
    ["na agenda os serviços não aparecem", "agenda"],
    ["os itens não aparecem direito na comanda", "impressora"],
    ["os produtos sumiram da promoção", "promocao"],
    ["na promoção os produtos não aparecem", "promocao"],
    ["meus serviços não aparecem para importar", "cardapio-inteiro"],
  ])("%s", (story, topic) => {
    const r = reply(story, shop("cabelo"));
    expect(isAnswer(r) && r.topics[0]).toBe(topic);
  });
});

describe("advogado: a frase da mudança diz a verdade", () => {
  const s = shop("advogado");
  it.each(["agora é 350", "muda a consulta para 350", "a partir de 350", "coloca consulta 350"])("consulta 300, depois %s", (more) => {
    const p = chat(s, "consulta 300", more);
    expect(ways(p)).toEqual([["Consulta", "quote", 0]]);
    expect(p.advice).toContain("Consulta continua sob orçamento.");
    expect(p.advice).toContain("OAB");
    expect(p.advice).not.toMatch(/R\$|custa/);
  });
  it("o produto muda de preço, e o atendimento não", () => {
    const p = chat(s, "consulta 300 e vendo livro 60", "consulta 350 e livro 70");
    expect(ways(p)).toEqual([["Consulta", "quote", 0], ["Livro", "fixed", 7000]]);
    expect(spaces(p.advice)).toMatch(/Consulta continua sob orçamento\..*Livro agora custa R\$ 70,00\./);
  });
  it("dois atendimentos, no plural", () => {
    expect(chat(s, "consulta e divórcio", "tudo agora é 350").advice).toContain("Consulta e Divórcio continuam sob orçamento.");
  });
  it("em quem mostra preço, nada muda", () => {
    expect(spaces(chat(shop("nutri"), "consulta 200", "agora é 250").advice)).toContain("Consulta agora custa R$ 250,00.");
  });
});

describe("pediu a lista e escreveu número ou tempo", () => {
  it.each([
    ["barbeiro", "monta minha lista, corte de meia hora", [["Corte", 0, 30]]],
    ["barbeiro", "monta minha lista com corte de meia hora", [["Corte", 0, 30]]],
    ["barbeiro", "monta minha lista. Cobro 40 no corte", [["Corte", 4000, 30]]],
    ["barbeiro", "monta minha lista, cobro 40 no corte e 30 na barba", [["Corte", 4000, 30], ["Barba", 3000, 30]]],
    ["barbeiro", "monta minha lista, corte 40", [["Corte", 4000, 30]]],
    ["barbeiro", "monta minha lista com corte 40 e barba 30", [["Corte", 4000, 30], ["Barba", 3000, 30]]],
    ["barbeiro", "monta minha lista de serviços: corte 40, barba 30", [["Corte", 4000, 30], ["Barba", 3000, 30]]],
    ["barbeiro", "corte 40, monta minha lista", [["Corte", 4000, 30]]],
    ["barbeiro", "monta minha lista, corte leva meia hora", [["Corte", 0, 30]]],
    ["unhas", "monta minha lista. Cobro 25 na mão e 30 no pé", [["Mão", 2500, null], ["Pé", 3000, null]]],
    ["unhas", "monta minha lista, manicure de 45 minutos", [["Manicure", 0, 45]]],
  ] as [PackId, string, [string, number, number][]][])("os itens são os que ela escreveu, %s: %s", (pack, story, want) => {
    expect(told(story, shop(pack)).items.map((i) => [i.name, i.fix.price ?? 0, i.minutes])).toEqual(want);
  });
  const ready = told("monta minha lista", shop("barbeiro")).items.map((i) => i.name);
  it.each(["monta minha lista. Cobro 40", "monta minha lista e cobro 40 reais", "monta minha lista, não faço unha, cobro 40"])("sem saber de que item é, vem a lista pronta, com o aviso: %s", (story) => {
    const p = told(story, shop("barbeiro"));
    expect(p.items.map((i) => i.name)).toEqual(ready);
    expect(p.items.every((i) => !i.fix.price)).toBe(true);
    expect(p.advice).toContain("40,00");
  });
  it.each(["monta minha lista, atendo há 10 anos", "monta minha lista, atendo das 9 às 18", "monta minha lista. Trabalho há 10 anos", "monta minha lista com 3 serviços"])("número que não é preço não atrapalha: %s", (story) => {
    const p = told(story, shop("barbeiro"));
    expect(p.items.map((i) => i.name)).toEqual(ready);
    expect(p.advice).not.toContain("Não achei o lugar");
  });
});
