import { describe, expect, it } from "vitest";
import { beforeOf, collectPicks, optionAsks, takePlan, START } from "@/components/painel/guide/guide-state";
import type { ChargeTrade } from "@/lib/charge-mode";
import { centsToInput } from "@/lib/format";
import { completeFix } from "@/lib/item-check/types";
import { readBefore } from "@/lib/store-guide/before";
import { localPlan, localReply } from "@/lib/store-guide/local";
import { pickProduct, readPick } from "@/lib/store-guide/pick";
import type { GuideItem, GuidePlan, GuideStore, GuideTalk } from "@/lib/store-guide/types";

/* O mesmo produto dito em tamanhos é UM item, com o preço de cada tamanho: é assim que a IA responde, que a
   tela mostra e que o cadastro grava (fix.flavors com preço em todas as opções). */

const GOODS = ["sweets", "food", "fashion", "retail"];
const store = (trade: ChargeTrade): GuideStore => ({ trade, category: "Loja", service: !GOODS.includes(trade), health: trade === "health", sellsVehicles: false, existing: [], existingIds: [], sections: [] });
const show = ({ name, fix, asks }: GuideItem) => {
  const cents = (v?: number) => (v ? `=${centsToInput(v).replace(",00", "")}` : "");
  return `${name}${fix.price ? ` ${centsToInput(fix.price).replace(",00", "")}` : ""}${fix.flavors ? ` ${fix.flavors.title}[${fix.flavors.items.map((o) => o.name + cents(o.price)).join(", ")}]` : ""}${asks.length ? ` pede ${asks.map((a) => a.key + cents(a.value)).join(" ")}` : ""}`;
};
const plan = (trade: ChargeTrade, story: string) => localPlan({ story, turns: [] }, store(trade));
const items = (trade: ChargeTrade, story: string) => plan(trade, story).items.map(show);

describe("item dito em tamanhos com preço: um item só, com o preço de cada um", () => {
  it.each<[ChargeTrade, string, string[]]>([
    ["food", "marmita pequena 15, média 18 e grande 23", ["Marmita Tamanho[Pequena=15, Média=18, Grande=23]"]],
    ["food", "Vendo marmita pequena a 15 reais, a média a 18 e a grande sai por 23", ["Marmita Tamanho[Pequena=15, Média=18, Grande=23]"]],
    ["beauty", "progressiva curto 150, médio 200 e longo 280", ["Progressiva Tamanho[Curto=150, Médio=200, Longo=280]"]],
    ["food", "açaí 300ml 12 500ml 18", ["Açaí Tamanho[300ml=12, 500ml=18]"]],
    ["food", "açaí 300 ml 12, 500 ml 18 e 700 ml 22", ["Açaí Tamanho[300 ml=12, 500 ml=18, 700 ml=22]"]],
    ["sweets", "bolo 2kg 140 3kg 200", ["Bolo Tamanho[2kg=140, 3kg=200]"]],
    ["sweets", "faço bolo de 2 kg por 140 e de 3 kg por 200", ["Bolo Tamanho[2 kg=140, 3 kg=200]"]],
    ["food", "pizza broto 30 grande 50", ["Pizza Tamanho[Broto=30, Grande=50]"]],
    ["food", "pizza pequena 30 média 40 grande 50 família 65", ["Pizza Tamanho[Pequena=30, Média=40, Grande=50, Família=65]"]],
    ["food", "coxinha grande 8 e coxinha pequena 5", ["Coxinha Tamanho[Grande=8, Pequena=5]"]],
    ["food", "suco 300ml 6 suco 500ml 9 e coxinha 7", ["Suco Tamanho[300ml=6, 500ml=9]", "Coxinha 7"]],
    ["other", "frete pequeno 50, frete grande 120", ["Frete Tamanho[Pequeno=50, Grande=120]"]],
    ["pet", "banho cachorro pequeno 45 medio 60 grande 80, tosa 30", ["Banho cachorro Tamanho[Pequeno=45, Médio=60, Grande=80]", "Tosa 30"]],
  ])("[%s] %s", (trade, story, want) => expect(items(trade, story)).toEqual(want));

  it("grava como a IA: cada tamanho com o seu preço, e o cliente escolhe um", () => {
    const [i] = plan("food", "marmita pequena 15, média 18 e grande 23").items;
    expect(i.fix).toEqual({ mode: "fixed", flavors: { title: "Tamanho", max: 1, items: [{ name: "Pequena", price: 1500 }, { name: "Média", price: 1800 }, { name: "Grande", price: 2300 }] } });
    const made = pickProduct(readPick({ ...i, answers: {} }, "food")!, "food");
    expect(made).toMatchObject({ ok: true, data: { name: "Marmita", price: 1500 } });
  });
});

describe("sem preço: ainda um item só, e a tela pede o preço de cada tamanho", () => {
  const ASKS = "pede opt:pequena opt:media opt:grande";
  it.each<[ChargeTrade, string, string[]]>([
    ["food", "marmita pequena, média e grande", [`Marmita Tamanho[Pequena, Média, Grande] ${ASKS}`]],
    ["food", "vendo marmita pequena, média e grande e suco", [`Marmita Tamanho[Pequena, Média, Grande] ${ASKS}`, "Suco pede price"]],
    ["food", "vendo marmita P, M e G", ["Marmita Tamanho[P, M, G] pede opt:p opt:m opt:g"]],
    ["food", "açaí 300 ml, 500 ml e 700 ml", ["Açaí Tamanho[300 ml, 500 ml, 700 ml] pede opt:300-ml opt:500-ml opt:700-ml"]],
    // o que ela já disse vem escrito, e falta só o outro
    ["food", "marmita pequena 15, média e grande 23", ["Marmita Tamanho[Pequena=15, Média, Grande=23] pede opt:pequena=15 opt:media opt:grande=23"]],
    // roupa costuma ter um preço só para a grade
    ["fashion", "camiseta P, M e G", ["Camiseta Tamanho[P, M, G] pede price"]],
  ])("[%s] %s", (trade, story, want) => expect(items(trade, story)).toEqual(want));

  it("a tela mostra um campo para cada um, cobra o que falta e grava com o preço de todos", () => {
    const talk = { story: "marmita pequena 15, média e grande", turns: [] };
    const s = takePlan(START, talk, localPlan(talk, store("food")));
    const [i] = s.plan!.items;
    expect(optionAsks(i).map((a) => [a.label, a.value])).toEqual([["Preço de Pequena", 1500], ["Preço de Média", undefined], ["Preço de Grande", undefined]]);
    expect(collectPicks(s)).toMatchObject({ ok: false, errors: { [i.id]: { "opt:media": "Coloque o preço.", "opt:grande": "Coloque o preço." } } });
    const done = collectPicks({ ...s, edits: { [i.id]: { ...s.edits[i.id], answers: { "opt:media": "18", "opt:grande": "23" } } } });
    if (!done.ok) throw new Error("devia estar completo");
    const pick = readPick(JSON.parse(JSON.stringify(done.picks[0])), "food")!;
    expect(pick.fix.flavors).toEqual({ title: "Tamanho", max: 1, items: [{ name: "Pequena", price: 1500 }, { name: "Média", price: 1800 }, { name: "Grande", price: 2300 }] });
    expect(pickProduct(pick, "food")).toMatchObject({ ok: true, data: { price: 1500 } });
  });
  it("quem grava não aceita tamanho sem preço, mesmo que a tela não avise", () => {
    const [i] = plan("food", "marmita pequena, média e grande").items;
    expect(pickProduct(readPick({ ...i, asks: [], answers: {} }, "food")!, "food")).toMatchObject({ ok: false, errors: { "opt:pequena": expect.any(String), "opt:media": expect.any(String) } });
    const full = completeFix(i.fix, i.asks, { "opt:pequena": "15", "opt:media": "18", "opt:grande": "23" });
    expect(full).toMatchObject({ ok: true, fix: { flavors: { items: [{ price: 1500 }, { price: 1800 }, { price: 2300 }] } } });
  });
  it("mudar outra coisa não perde o preço já escrito nem a pergunta dos outros", () => {
    const talk = { story: "marmita pequena 15, média e grande e suco 8", turns: [] };
    const s = takePlan(START, talk, localPlan(talk, store("food")));
    const before = readBefore(JSON.parse(JSON.stringify(beforeOf(s))))!;
    const next = localReply({ ...talk, turns: [{ question: "", answer: "o suco agora é 9" }], before }, store("food")) as GuidePlan;
    expect(next.items.map(show)).toEqual(["Marmita Tamanho[Pequena=15, Média, Grande] pede opt:pequena=15 opt:media opt:grande", "Suco 9"]);
  });
});

describe("o que não é tamanho do mesmo produto continua separado", () => {
  it.each<[ChargeTrade, string, string[]]>([
    ["beauty", "corte masculino 35 e corte feminino 60", ["Corte masculino 35", "Corte feminino 60"]],
    ["food", "refri lata 6 e refri 2 litros 14", ["Refri lata 6", "Refri 2 litros 14"]],
    ["auto", "lavagem simples 40 e lavagem completa 90", ["Lavagem simples 40", "Lavagem completa 90"]],
    ["retail", "celular novo 1500 e celular usado 800", ["Celular novo 1500", "Celular usado 800"]],
    ["food", "vendo marmita grande 20 e suco 300ml 6", ["Marmita grande 20", "Suco 300ml 6"]],
    ["photo", "faço fotos de família 300 e fotos de gestante 400", ["Fotos de família 300", "Fotos de gestante 400"]],
    // tamanho e sabor não cabem na mesma lista de escolha
    ["food", "Pizza grande 55 e broto 30. Sabores: calabresa e frango", ["Pizza grande 55 Sabor[Calabresa, Frango]", "Pizza broto 30 Sabor[Calabresa, Frango]"]],
  ])("[%s] %s", (trade, story, want) => expect(items(trade, story)).toEqual(want));
});

describe("mudar o item com tamanhos", () => {
  const talk = (story: string, answer: string): GuideTalk => {
    const first = { story, turns: [] };
    const s = takePlan(START, first, localPlan(first, store("food")));
    return { ...first, turns: [{ question: "", answer }], before: readBefore(JSON.parse(JSON.stringify(beforeOf(s))))! };
  };
  const change = (story: string, answer: string) => (localReply(talk(story, answer), store("food")) as GuidePlan).items.map(show);
  const M = "marmita pequena 15, média 18 e grande 23";
  it.each([
    [M, "a marmita média agora é 19", "Marmita Tamanho[Pequena=15, Média=19, Grande=23]"],
    [M, "a marmita pequena é 16 e a grande 25", "Marmita Tamanho[Pequena=16, Média=18, Grande=25]"],
    [M, "a marmita G é 25", "Marmita Tamanho[Pequena=15, Média=18, Grande=25]"],
    [M, "tira a marmita grande", "Marmita Tamanho[Pequena=15, Média=18]"],
    ["pizza broto 30 grande 50", "a pizza broto agora é 32", "Pizza Tamanho[Broto=32, Grande=50]"],
    ["pizza broto 30 média 40 grande 50", "tira a pizza broto", "Pizza Tamanho[Média=40, Grande=50]"],
    ["açaí 300ml 12 500ml 18", "o açaí 500ml agora é 20", "Açaí Tamanho[300ml=12, 500ml=20]"],
    ["marmita pequena, média e grande", "a marmita média é 18", "Marmita Tamanho[Pequena, Média=18, Grande] pede opt:pequena opt:media=18 opt:grande"],
    ["marmita pequena, média e grande", "a marmita pequena é 15, a média 18 e a grande 23", "Marmita Tamanho[Pequena=15, Média=18, Grande=23]"],
  ])("%s | %s", (story, answer, want) => expect(change(story, answer)).toEqual([want]));
});
