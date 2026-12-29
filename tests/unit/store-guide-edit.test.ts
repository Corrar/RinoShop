import { describe, expect, it } from "vitest";
import type { ChargeTrade } from "@/lib/charge-mode";
import { localReply } from "@/lib/store-guide/local";
import { MAX_GUIDE_ITEMS } from "@/lib/store-guide/limits";
import { isAnswer, type GuideBefore, type GuideBeforeItem, type GuidePlan, type GuideStore, type GuideTurn } from "@/lib/store-guide/types";

const store = (trade: ChargeTrade = "food", over: Partial<GuideStore> = {}): GuideStore => ({ trade, category: "Loja", service: !["sweets", "food", "fashion", "retail"].includes(trade), health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [], ...over });
const kept = (name: string, over: Partial<GuideBeforeItem> = {}): GuideBeforeItem => ({ name, description: "", section: "", fix: { mode: "fixed" }, minutes: null, leadDays: null, on: true, ...over });
const COXINHA = kept("Coxinha da casa", { description: "Massa de batata.", section: "Salgados", fix: { mode: "fixed", price: 600, flavors: { title: "Sabor", items: [{ name: "Frango" }, { name: "Queijo" }], max: 1 } } });
const BOLO = kept("Bolo de cenoura", { section: "Bolos", fix: { mode: "measure", unit: "kg", price: 5000 } });
const CENTO = kept("Kibe", { fix: { mode: "qty", packs: [{ name: "Meio cento", units: 50, price: 4500 }, { name: "Cento", units: 100, price: 8000 }] } });
const SUCO = kept("Suco", { fix: { mode: "fixed", flavors: { title: "Tamanho", items: [{ name: "P", price: 700 }, { name: "M", price: 900 }], max: 1 } } });
const TORTA = kept("Torta", { fix: { mode: "fixed" } });
const before: GuideBefore = { lead: "items", items: [COXINHA, BOLO, CENTO, SUCO, TORTA], works: ["Bolo de cenoura"], steps: ["delivery"] };
/** a história antiga já não bate com a tela: quem manda é a tela */
const STORY = "Vendo coxinha a 5, bolo de cenoura, kibe, suco e torta";
const ask = (answer: string, b: GuideBefore = before, s = store()) => localReply({ story: STORY, turns: [{ question: "", answer }], before: b }, s);
const change = (answer: string, b: GuideBefore = before, s = store()): GuidePlan => {
  const r = ask(answer, b, s);
  if (!("items" in r)) throw new Error(JSON.stringify(r));
  return r;
};
/** o que a tela guarda de cada item */
const shape = (p: GuidePlan) => p.items.map(({ name, description, section, fix, minutes, leadDays }) => ({ name, description, section, fix, minutes, leadDays }));
const asShape = (items: readonly GuideBeforeItem[]) => items.map(({ name, description, section, fix, minutes, leadDays }) => ({ name, description, section, fix, minutes, leadDays }));
const withItem = (name: string, over: Partial<GuideBeforeItem>) => asShape(before.items.map((i) => (i.name === name ? { ...i, ...over } : i)));
const without = (...names: string[]) => asShape(before.items.filter((i) => !names.includes(i.name)));

describe("pedido de mudança, sem IA: muda só o pedido", () => {
  it.each([
    ["tira a torta", ["Torta"]],
    ["Pode tirar o kibe e a torta, por favor", ["Kibe", "Torta"]],
    ["não faço mais torta", ["Torta"]],
    ["remove o bolo de cenoura", ["Bolo de cenoura"]],
    ["apaga o suco. Tira a torta também", ["Suco", "Torta"]],
  ])("tirar: %s", (text, names) => {
    expect(shape(change(text))).toEqual(without(...names));
  });

  it.each<[string, string, Partial<GuideBeforeItem>]>([
    ["muda o preço da coxinha para 12", "Coxinha da casa", { fix: { ...COXINHA.fix, price: 1200 } }],
    ["Coxinha agora é 7,50", "Coxinha da casa", { fix: { ...COXINHA.fix, price: 750 } }],
    ["a coxinha passou de 6 para 8 reais", "Coxinha da casa", { fix: { ...COXINHA.fix, price: 800 } }],
    ["aumenta 2 reais na coxinha", "Coxinha da casa", { fix: { ...COXINHA.fix, price: 800 } }],
    ["baixa 1 real da coxinha", "Coxinha da casa", { fix: { ...COXINHA.fix, price: 500 } }],
    ["a torta custa 45", "Torta", { fix: { mode: "fixed", price: 4500 } }],
    ["bolo de cenoura 60 o quilo", "Bolo de cenoura", { fix: { mode: "measure", unit: "kg", price: 6000 } }],
    ["muda o bolo para 55", "Bolo de cenoura", { fix: { mode: "measure", unit: "kg", price: 5500 } }],
    ["o cento do kibe agora é 90", "Kibe", { fix: { mode: "qty", packs: [CENTO.fix.packs![0], { name: "Cento", units: 100, price: 9000 }] } }],
    ["o suco m agora custa 10", "Suco", { fix: { mode: "fixed", flavors: { ...SUCO.fix.flavors!, items: [{ name: "P", price: 700 }, { name: "M", price: 1000 }] } } }],
    ["a torta é por kg, 80 o quilo", "Torta", { fix: { mode: "measure", unit: "kg", price: 8000 } }],
    ["torta sob orçamento", "Torta", { fix: { mode: "quote" } }],
    ["a torta é a partir de 50", "Torta", { fix: { mode: "from", price: 5000 } }],
    ["tira o preço da coxinha", "Coxinha da casa", { fix: { ...COXINHA.fix, price: undefined } }],
    ["torta é por encomenda, 3 dias antes", "Torta", { leadDays: 3 }],
    ["tira o sabor queijo da coxinha", "Coxinha da casa", { fix: { ...COXINHA.fix, flavors: { title: "Sabor", items: [{ name: "Frango" }], max: 1 } } }],
    ["coloca sabor calabresa na coxinha", "Coxinha da casa", { fix: { ...COXINHA.fix, flavors: { title: "Sabor", items: [{ name: "Frango" }, { name: "Queijo" }, { name: "Calabresa" }], max: 1 } } }],
    ["muda o nome da torta para Torta holandesa", "Torta", { name: "Torta holandesa" }],
    ["o preço da torta está errado, o certo é 50", "Torta", { fix: { mode: "fixed", price: 5000 } }],
    ["muda o suco para suco natural", "Suco", { name: "Suco natural" }],
    ["troca a coxinha por risole", "Coxinha da casa", { name: "Risole", description: "", fix: { mode: "fixed" } }],
    ["a torta: 50 unidades por 40", "Torta", { fix: { mode: "qty", packs: [{ name: "Meio cento", units: 50, price: 4000 }] } }],
    ["coloca a torta na seção Sobremesas", "Torta", { section: "Sobremesas" }],
  ])("%s", (text, name, over) => {
    expect(shape(change(text))).toEqual(withItem(name, over));
  });

  it("vários pedidos numa mensagem", () => {
    const p = change("Tira a torta, muda a coxinha para 7 e acrescenta pudim por 10");
    expect(shape(p).slice(0, 4)).toEqual([...without("Torta").map((i) => (i.name === "Coxinha da casa" ? { ...i, fix: { ...COXINHA.fix, price: 700 } } : i))]);
    expect(p.items[4]).toMatchObject({ name: "Pudim", fix: { mode: "fixed", price: 1000 } });
    expect(p.items).toHaveLength(5);
  });

  it("aumento em tudo, em porcentagem ou em reais", () => {
    const prices = (p: GuidePlan) => p.items.map((i) => i.fix.price ?? i.fix.packs?.map((x) => x.price) ?? i.fix.flavors?.items.map((x) => x.price));
    expect(prices(change("aumenta tudo 10%"))).toEqual([660, 5500, [4950, 8800], [770, 990], undefined]);
    expect(prices(change("baixa todos os preços em 1 real"))).toEqual([500, 4900, [4400, 7900], [600, 800], undefined]);
  });

  it.each([["acrescenta pudim por 10", "Pudim", 1000], ["também vendo pastel a 8", "Pastel", 800], ["faltou o risole, 5 reais", "Risole", 500], ["quero colocar esfirra", "Esfirra", undefined]])("item novo entra no fim: %s", (text, name, price) => {
    const p = change(text);
    expect(shape(p).slice(0, 5)).toEqual(asShape(before.items));
    expect(p.items.slice(5).map((i) => [i.name, i.fix.price])).toEqual([[name, price]]);
  });

  it("por encomenda sem dizer o prazo: pergunta, e a resposta completa", () => {
    const p = change("a torta é por encomenda");
    expect(p.asks).toEqual([{ id: "ask-prazo", question: "Com quantos dias de antecedência o cliente pede Torta?", options: ["1", "3", "7"] }]);
    expect(shape(p)).toEqual(asShape(before.items));
    const turns: GuideTurn[] = [{ question: "", answer: "a torta é por encomenda" }, { question: p.asks[0].question, answer: "3 dias" }];
    const next = localReply({ story: STORY, turns, before }, store()) as GuidePlan;
    expect([shape(next), next.asks]).toEqual([withItem("Torta", { leadDays: 3 }), []]);
  });

  it("não entendeu, ou não sabe de qual item: nada some, e a pessoa fica sabendo", () => {
    for (const text of ["deixa mais bonito", "tira o hambúrguer", "muda para 12", "blá blá blá", "tira", "não gostei", "tira tudo", "😀😀😀", "separa a torta em grande 50 e broto 30", "coloca a foto da coxinha", "tira o bolo de chocolate", "entrego no centro por 5", "faz tudo de novo"]) {
      const p = change(text);
      expect(shape(p), text).toEqual(asShape(before.items));
      expect(p.advice, text).toMatch(/não entendi|ficou como estava/i);
      expect([p.works.map((w) => w.title), p.steps.map((s) => s.id), p.lead]).toEqual([["Bolo de cenoura"], ["delivery"], "items"]);
    }
  });

  it("nome que serve para dois itens: não escolhe sozinho", () => {
    const two = { ...before, items: [kept("Marmita pequena", { fix: { mode: "fixed", price: 1500 } }), kept("Marmita grande", { fix: { mode: "fixed", price: 2000 } })] };
    expect(shape(change("tira a marmita", two))).toEqual(asShape(two.items));
    expect(shape(change("tira a marmita pequena", two)).map((i) => i.name)).toEqual(["Marmita grande"]);
    expect(change("marmita grande agora é 22", two).items.map((i) => i.fix.price)).toEqual([1500, 2200]);
    expect(change("pequena por 16 e grande por 22", two).items.map((i) => i.fix.price)).toEqual([1600, 2200]);
  });

  it("o aviso diz o que mudou, sem valor que a pessoa não escreveu", () => {
    expect(change("tira a torta e muda a coxinha para 12").advice.replace(/\u00a0/g, " ")).toBe("Tirei Torta. Coxinha da casa agora custa R$ 12,00. O resto ficou igual.");
  });

  it("lista cheia não perde nada", () => {
    const full = { ...before, items: Array.from({ length: MAX_GUIDE_ITEMS }, (_, i) => kept(`Lanche ${"abcdefghijkl"[i]}${"abcdefghijkl"[i]}${"abcdefghijkl"[i]}`)) };
    const p = change("acrescenta pudim por 10", full);
    expect(shape(p)).toEqual(asShape(full.items));
    expect(p.advice).toMatch(/12 itens/);
  });

  it("proibido e remédio não entram pela mudança", () => {
    for (const text of ["acrescenta cigarro por 10", "acrescenta dipirona por 8"]) expect(shape(change(text))).toEqual(asShape(before.items));
  });

  it("tirou o item: o trabalho dele também sai", () => {
    expect(change("tira o bolo de cenoura").works).toEqual([]);
  });
});

describe("dúvida, resposta e serviço com a sugestão na tela", () => {
  it("pergunta não mexe em nada: vem a resposta", () => {
    for (const text of ["como coloco a foto?", "onde fica o cupom?", "a foto não vai"]) expect(isAnswer(ask(text)), text).toBe(true);
    expect(isAnswer(ask("dá pra tirar a torta?"))).toBe(false);
    expect(shape(change("dá pra tirar a torta?"))).toEqual(without("Torta"));
  });

  it("resposta a uma pergunta completa o que falta e não muda o resto", () => {
    const r = localReply({ story: "Vendo torta e coxinha", turns: [{ question: "Quais os tamanhos da Torta?", answer: "P 60, M 90 e G 130" }], before }, store()) as GuidePlan;
    expect(shape(r)).toEqual(withItem("Torta", { fix: { mode: "fixed", flavors: { title: "Tamanho", items: [{ name: "P", price: 6000 }, { name: "M", price: 9000 }, { name: "G", price: 13000 }], max: 1 } } }));
  });

  it("tela sem item nenhum: monta pela conversa", () => {
    const r = localReply({ story: "Oi, tudo bem?", turns: [{ question: "", answer: "vendo pudim a 10" }], before: { lead: "items", items: [], works: [], steps: ["read-menu"] } }, store()) as GuidePlan;
    expect(r.items.map((i) => i.name)).toEqual(["Pudim"]);
  });

  it("serviço: tempo do atendimento e hora", () => {
    const b: GuideBefore = { lead: "items", items: [kept("Corte", { fix: { mode: "fixed", price: 4000 } }), kept("Barba", { fix: { mode: "fixed", price: 3000 }, minutes: 30 })], works: [], steps: ["agenda"] };
    expect(change("o corte leva 45 minutos", b, store("beauty")).items.map((i) => [i.minutes, i.fix.price])).toEqual([[45, 4000], [30, 3000]]);
    expect(change("a barba leva 40 minutos", b, store("beauty")).items.map((i) => i.minutes)[1]).toBe(45);
  });
});
