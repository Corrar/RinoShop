/** Número escrito nunca some calado nem vai para outro item. Na dúvida, o valor lido aparece na pergunta, para confirmar com um toque. */
import { describe, expect, it } from "vitest";
import { itemStory } from "@/components/painel/guide/carry";
import type { ChargeTrade } from "@/lib/charge-mode";
import { localReply } from "@/lib/store-guide/local";
import type { GuidePlan, GuideReply, GuideStore } from "@/lib/store-guide/types";
import { PACKS, type PackId } from "@/lib/trade-packs";

const shop = (kind: PackId | ChargeTrade): GuideStore => {
  const pack = kind in PACKS ? (kind as PackId) : null;
  const trade: ChargeTrade = pack ? PACKS[pack].kind : (kind as ChargeTrade);
  return { trade, category: "Loja", service: pack !== null || kind === "install", health: trade === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [], pack };
};
const plan = (r: GuideReply): GuidePlan => {
  if (!("items" in r)) throw new Error(JSON.stringify(r));
  return r;
};
const told = (kind: PackId | ChargeTrade, story: string) => plan(localReply({ story, turns: [] }, shop(kind)));
const under = (kind: PackId | ChargeTrade, name: string, price: string, extra: string, minutes: number | null = null) => told(kind, `${itemStory({ name, description: "", minutes, returns: null, price })}\n${extra}`);
/** a sugestão na tela e um pedido de mudança */
function change(kind: PackId | ChargeTrade, story: string, answer: string): GuidePlan {
  const p = told(kind, story);
  const before = { lead: p.lead, items: p.items.map((i) => ({ name: i.name, description: i.description, section: i.section, fix: i.fix, minutes: i.minutes, leadDays: i.leadDays, returnDays: i.returnDays, common: i.common, on: !i.off })), works: [], steps: [] };
  return plan(localReply({ story, turns: [{ question: "", answer }], before }, shop(kind)));
}
/** [nome, preço certo ou "50?" para confirmar, minutos] */
const money = (i: GuidePlan["items"][number]) => i.fix.price ?? (i.asks.find((a) => a.key === "price")?.value ? `${i.asks.find((a) => a.key === "price")!.value}?` : 0);
const seen = (p: GuidePlan) => p.items.map((i) => [i.name, money(i)]);
const timed = (p: GuidePlan) => p.items.map((i) => [i.name, money(i), i.minutes]);
const sizes = (p: GuidePlan) => p.items[0].fix.flavors?.items.map((x) => [x.name, x.price]);
const text = (p: GuidePlan) => p.advice.replace(/\u00a0/g, " ");

describe("preço menor que o tempo, com só espaço entre os dois", () => {
  it("barbearia: cada valor fica no seu, e o do combo é do combo", () => {
    expect(timed(told("barbeiro", "corte 30 40min\nbarba 25 30min\ncorte e barba 50 1h"))).toEqual([["Corte", "3000?", 45], ["Barba", "2500?", 30], ["Corte e barba", 5000, 60]]);
  });
  it("unhas", () => {
    expect(timed(told("unhas", "manicure 25 40min\npedicure 30 40min\nmanicure e pedicure 50 1h20"))).toEqual([["Manicure", "2500?", 45], ["Pedicure", "3000?", 45], ["Manicure e pedicure", 5000, 90]]);
  });
  it("cabelo, na mesma linha", () => {
    expect(timed(told("cabelo", "corte 35 40min, barba 25 30min, sobrancelha 15 20min"))).toEqual([["Corte", "3500?", 45], ["Barba", "2500?", 30], ["Sobrancelha", "1500?", 30]]);
  });
  it.each(["aula de violão 50 60 min", "violão 50 60 min"])("aulas: %s", (story) => {
    const p = told("aulas", story);
    expect(p.items.map((i) => [money(i), i.minutes])).toEqual([["5000?", 60]]);
  });
  it("embaixo do item do cadastro, avisa e mantém o preço", () => {
    const p = under("cabelo", "Corte", "50", "40 45 min");
    expect(seen(p)).toEqual([["Corte", 5000]]);
    expect(text(p)).toContain("Não achei o lugar de R$ 40,00");
  });
  it.each(["corte 30-40 min", "corte 30/40 min", "corte 30 a 40 min", "corte leva 30 40 min"])("só o tempo: %s", (story) => {
    const p = told("cabelo", story);
    expect(seen(p)).toEqual([["Corte", 0]]);
    expect(p.advice).not.toContain("Não achei");
  });
  it("numa mudança, o número que ficou em dúvida é avisado", () => {
    const p = change("cabelo", "corte 40, barba 25", "a barba 30 45 min");
    expect(`${JSON.stringify(seen(p))} ${text(p)}`).toMatch(/3000\?|R\$ 30,00/);
  });
});

describe("o preço dos dois juntos é dos dois juntos", () => {
  it.each([
    ["barbeiro", "corte 40\nbarba 25\ncorte e barba 60", [["Corte", 4000], ["Barba", 2500], ["Corte e barba", 6000]]],
    ["barbeiro", "corte 40\ncorte e barba 60", [["Corte", 4000], ["Corte e barba", 6000]]],
    ["barbeiro", "corte 40, barba 25, barba e sobrancelha 35", [["Corte", 4000], ["Barba", 2500], ["Barba e sobrancelha", 3500]]],
    ["barbeiro", "corte 40\nbarba 25\nsobrancelha 15\ncorte, barba e sobrancelha 70", [["Corte", 4000], ["Barba", 2500], ["Sobrancelha", 1500], ["Corte, barba e sobrancelha", 7000]]],
    ["food", "coxinha 6\nbolo 50\ncoxinha e bolo 55", [["Coxinha", 600], ["Bolo", 5000], ["Coxinha e bolo", 5500]]],
    ["barbeiro", "corte e barba 50 1h", [["Corte e barba", 5000]]],
    ["unhas", "manicure e pedicure 50", [["Manicure e pedicure", 5000]]],
  ] as [PackId | ChargeTrade, string, [string, number][]][])("%s: %s", (kind, story, want) => {
    expect(seen(told(kind, story))).toEqual(want);
  });
});

describe("embaixo do item do cadastro, o preço só sai quando ela fala dele", () => {
  it.each([
    ["sweets", "Bolo", "60", "entrega a combinar"],
    ["cabelo", "Corte", "50", "horário a combinar"],
    ["cabelo", "Corte", "50", "forma de pagamento a combinar"],
    ["cabelo", "Corte", "50", "inclui lavagem sem valor extra"],
    ["cabelo", "Corte", "50", "sem preço promocional"],
    ["cabelo", "Corte", "50", "mega hair eu faço por orçamento, o corte é fixo"],
    ["cabelo", "Corte", "50", "os outros serviços são sob orçamento"],
    ["cabelo", "Corte", "50", "não coloca preço errado"],
    ["cabelo", "Corte", "50", "tenho medo de tirar o preço e perder cliente"],
    ["cabelo", "Corte", "50", "cliente pede orçamento mas eu cobro sempre igual"],
    ["pedreiro", "Reboco", "40", "material a combinar"],
    ["fotografo", "Ensaio", "300", "local e data a combinar"],
  ] as [PackId | ChargeTrade, string, string, string][])("%s, %s R$ %s: %s", (kind, name, price, extra) => {
    const p = under(kind, name, price, extra);
    expect(p.items.map((i) => [i.name, i.fix.mode, i.fix.price])).toEqual([[name, "fixed", Number(price) * 100]]);
    expect(p.advice).not.toContain("não vai aparecer");
  });
  it.each(["sob orçamento", "quero deixar sob orçamento", "preço a combinar", "o valor é a combinar", "a combinar", "tira o preço", "sem preço", "o corte é sob orçamento", "não quero mostrar o preço", "faço por orçamento"])("esconde: %s", (extra) => {
    const p = under("cabelo", "Corte", "50", extra);
    expect(p.items.map((i) => [i.fix.mode, i.fix.price])).toEqual([["quote", undefined]]);
    expect(text(p)).toContain("O preço de R$ 50,00 não vai aparecer");
  });
});

describe("embaixo do item do cadastro, outra coisa que ela vende não apaga o que disse dele", () => {
  it.each([
    ["food", "Marmita", "20", "P 18, M 22 e G 25, suco 5", [["P", 1800], ["M", 2200], ["G", 2500]], "Suco"],
    ["food", "Pizza", "40", "pequena 40, média 50, grande 60, borda recheada 10", [["Pequena", 4000], ["Média", 5000], ["Grande", 6000]], "Borda recheada"],
    ["banho-tosa", "Banho", "50", "pequeno 40, médio 50, grande 60, tosa 30", [["Pequeno", 4000], ["Médio", 5000], ["Grande", 6000]], "Tosa"],
    ["banho-tosa", "Banho", "50", "40 pequeno, 60 grande, tosa 30", [["Pequeno", 4000], ["Grande", 6000]], "Tosa"],
  ] as [PackId | ChargeTrade, string, string, string, [string, number][], string][])("%s, %s: %s", (kind, name, price, extra, want, other) => {
    const p = under(kind, name, price, extra);
    expect(sizes(p)).toEqual(want);
    expect(p.items[0].name).toBe(name);
    // a borda pode ficar só no aviso, mas o número dela não some
    const value = Number(/(\d+)$/.exec(extra)![1]);
    expect(seen(p).some(([n, v]) => n === other && v === value * 100) || text(p).includes(`R$ ${value},00`)).toBe(true);
  });
  it("o tempo dito vale", () => {
    expect(timed(under("cabelo", "Corte", "50", "leva 45 min. também faço barba por 30", 30))).toEqual([["Corte", 5000, 45], ["Barba", 3000, 30]]);
  });
  it("a faixa dita vale", () => {
    const p = under("cabelo", "Corte", "50", "varia de 40 a 80, e faço barba por 30");
    expect(p.items.map((i) => [i.name, i.fix.mode, i.fix.price])).toEqual([["Corte", "from", 4000], ["Barba", "fixed", 3000]]);
  });
  it("e o tempo do outro não vira o dele", () => {
    expect(timed(under("cabelo", "Corte", "50", "também faço barba por 30, leva 20 min", 45))[0]).toEqual(["Corte", 5000, 45]);
  });
});

describe("quem pede a lista e diz os serviços fica com os seus", () => {
  const names = (p: GuidePlan) => p.items.map((i) => i.name);
  it.each([
    ["cabelo", "monta minha lista com botox capilar e selagem", ["Botox capilar", "Selagem"]],
    ["cabelo", "monta minha lista. faço botox capilar e selagem", ["Botox capilar", "Selagem"]],
    ["cabelo", "corte, barba e selagem, monta minha lista", ["Corte", "Barba", "Selagem"]],
    ["unhas", "monta minha lista com blindagem e fibra de vidro", ["Blindagem", "Fibra de vidro"]],
    ["cabelo", "monta minha lista com corte, barba 30 e escova", ["Corte", "Barba", "Escova"]],
  ] as [PackId, string, string[]][])("%s: %s", (pack, story, want) => {
    expect(names(told(pack, story))).toEqual(want);
  });
  it.each([
    ["cabelo", "monta minha lista"],
    ["cabelo", "monta minha lista de serviços por favor"],
    ["cabelo", "sou cabeleireira, monta minha lista"],
    ["nutri", "monta minha lista de consultas"],
    ["cabelo", "oi, quero que você monte minha lista completa"],
    ["cabelo", "monta minha lista com o que uma cabeleireira faz"],
  ] as [PackId, string][])("sem dizer nenhum, vem a da profissão, %s: %s", (pack, story) => {
    const p = told(pack, story);
    expect(p.items.length).toBeGreaterThan(1);
    expect(p.items.every((i) => i.common)).toBe(true);
  });
});

describe("“coloca” com palavra que não é do serviço muda o item da lista", () => {
  it.each([
    ["barbeiro", "corte 40, barba 25", "coloca o meu corte 45", [["Corte", 4500], ["Barba", 2500]]],
    ["barbeiro", "corte 40, barba 25", "coloca minha barba 30", [["Corte", 4000], ["Barba", 3000]]],
    ["barbeiro", "corte 40, barba 25", "coloca o novo corte 45", [["Corte", 4500], ["Barba", 2500]]],
    ["barbeiro", "corte 40, barba 25", "coloca corte na promoção 30", [["Corte", 3000], ["Barba", 2500]]],
    ["barbeiro", "corte 40, barba 25", "coloca corte no pix 35", [["Corte", 3500], ["Barba", 2500]]],
    ["barbeiro", "corte 40, barba 25", "coloca a barba mais barata 20", [["Corte", 4000], ["Barba", 2000]]],
    ["food", "coxinha 6, bolo 50", "coloca o meu bolo 60", [["Coxinha", 600], ["Bolo", 6000]]],
    ["barbeiro", "corte 40, barba 25", "coloca corte e barba 60", [["Corte", 4000], ["Barba", 2500], ["Corte e barba", 6000]]],
    ["barbeiro", "corte 40, barba 25", "coloca corte infantil 30", [["Corte", 4000], ["Barba", 2500], ["Corte infantil", 3000]]],
  ] as [PackId | ChargeTrade, string, string, [string, number][]][])("%s, %s: %s", (kind, story, answer, want) => {
    expect(seen(change(kind, story, answer))).toEqual(want);
  });
});

describe("advogado: o que ela vende fica com o preço, o trabalho não", () => {
  it.each([["vendo curso de oratória 150", 15_000], ["vendo curso de redação 150", 15_000], ["vendo decoração 80", 8000], ["vendo curso de contratos 200", 20_000], ["vendo ebook de contratos 39", 3900], ["vendo planilha de cálculo trabalhista 49", 4900], ["vendo aula gravada de contratos 90", 9000], ["vendo videoaula de inventário 60", 6000]])("%s", (story, price) => {
    expect(told("advogado", story).items.map((i) => i.fix.price)).toEqual([price]);
  });
  it.each(["vendo consultoria 200", "vendo assessoria 300", "vendo ação de indenização 500", "vendo retificação de registro 400", "vendo contrato 300", "vendo petição 200", "vendo usucapião 900"])("%s", (story) => {
    expect(told("advogado", story).items.map((i) => i.fix.mode)).toEqual(["quote"]);
  });
});
