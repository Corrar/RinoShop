import { describe, expect, it } from "vitest";
import type { ItemFix } from "@/lib/item-check/types";
import { cleanPlan } from "@/lib/store-guide/clean";
import { localReply } from "@/lib/store-guide/local";
import { isAnswer, type GuideBefore, type GuideBeforeItem, type GuidePlan, type GuideStore } from "@/lib/store-guide/types";

/* Mudar os tamanhos de um item que já está na tela, com as regras e na conferência da resposta da IA. */

const store = (trade: GuideStore["trade"] = "food"): GuideStore => ({ trade, category: "Loja", service: false, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [] });
const kept = (name: string, fix: ItemFix): GuideBeforeItem => ({ name, description: "", section: "", fix, minutes: null, leadDays: null, on: true });
const sized = (name: string, sizes: Record<string, number | undefined>, over: Partial<ItemFix> = {}, title = "Tamanho") => kept(name, { mode: "fixed", ...over, flavors: { title, max: 1, items: Object.entries(sizes).map(([n, p]) => ({ name: n, ...(p ? { price: p * 100 } : {}) })), ...(Object.values(sizes).some((p) => p) && Object.values(sizes).some((p) => !p) ? { each: true as const } : {}) } });
const MARMITA = sized("Marmita", { Pequena: 15, Média: 18, Grande: 23 });
const FESTA = kept("Churrasco para festa", { mode: "quote" });
const PIZZA = sized("Pizza", { Média: 40, Grande: 50 });
const ACAI = sized("Açaí", { "300ml": 12, "500ml": 18 });
const COCA = kept("Refrigerante", { mode: "fixed", price: 700 });
const beforeOf = (...items: GuideBeforeItem[]): GuideBefore => ({ lead: "items", items, works: [], steps: [] });
const show = ({ name, fix }: { name: string; fix: ItemFix }) => `${name}${fix.price ? ` ${fix.price / 100}` : ""}${fix.flavors ? ` [${fix.flavors.items.map((f) => (f.price ? `${f.name}=${f.price / 100}` : f.name)).join(", ")}]` : ""}`;
const edit = (answer: string, items: GuideBeforeItem[] = [MARMITA, FESTA], s = store()): GuidePlan => {
  const r = localReply({ story: "marmita pequena 15, média 18 e grande 23 e churrasco para festa", turns: [{ question: "", answer }], before: beforeOf(...items) }, s);
  if (isAnswer(r) || !("items" in r)) throw new Error(JSON.stringify(r));
  return r;
};
const list = (answer: string, items?: GuideBeforeItem[], s?: GuideStore) => edit(answer, items, s).items.map(show);
const REST = "Churrasco para festa";
const same = (...items: GuideBeforeItem[]) => items.map(show);

describe("o preço de um tamanho", () => {
  it.each([
    ["a média é 19", "Marmita [Pequena=15, Média=19, Grande=23]"],
    ["média 19", "Marmita [Pequena=15, Média=19, Grande=23]"],
    ["a M é 19 reais", "Marmita [Pequena=15, Média=19, Grande=23]"],
    ["a grande agora é 25", "Marmita [Pequena=15, Média=18, Grande=25]"],
    ["muda a grande para 25", "Marmita [Pequena=15, Média=18, Grande=25]"],
    ["o preço da média é 19", "Marmita [Pequena=15, Média=19, Grande=23]"],
    ["o tamanho médio agora custa 19", "Marmita [Pequena=15, Média=19, Grande=23]"],
    ["a média passou de 18 para 19", "Marmita [Pequena=15, Média=19, Grande=23]"],
    ["a marmita média é 19", "Marmita [Pequena=15, Média=19, Grande=23]"],
    ["a P é 16 e a G 25", "Marmita [Pequena=16, Média=18, Grande=25]"],
    ["pequena 14, média 17 e grande 22", "Marmita [Pequena=14, Média=17, Grande=22]"],
    ["pequena 14 média 17 grande 22", "Marmita [Pequena=14, Média=17, Grande=22]"],
    ["P 14 M 17 G 22", "Marmita [Pequena=14, Média=17, Grande=22]"],
    ["a marmita pequena é 16 e a grande 25", "Marmita [Pequena=16, Média=18, Grande=25]"],
    ["aumenta 1 real na média", "Marmita [Pequena=15, Média=19, Grande=23]"],
    ["aumenta 1 real na marmita média", "Marmita [Pequena=15, Média=19, Grande=23]"],
    ["tira o preço da média", "Marmita [Pequena=15, Média, Grande=23]"],
  ])("%s", (answer, want) => expect(list(answer)).toEqual([want, REST]));

  it("diz de que item e de que tamanho mudou", () => {
    const p = edit("a média é 19");
    expect(p.advice.replace(/\u00a0/g, " ")).toBe("Marmita Média agora custa R$ 19,00. O resto ficou igual.");
    expect(p.items[0].asks).toEqual([]);
  });

  it.each([
    ["a de 500ml é 19", "Açaí [300ml=12, 500ml=19]"],
    ["500 ml agora é 19", "Açaí [300ml=12, 500ml=19]"],
    ["a de 300ml é 13 e a de 500ml 19", "Açaí [300ml=13, 500ml=19]"],
    ["tem também a de 700ml por 24", "Açaí [300ml=12, 500ml=18, 700ml=24]"],
    ["tira a de 300ml", "Açaí 18"],
  ])("por medida: %s", (answer, want) => expect(list(answer, [ACAI, MARMITA, COCA])).toEqual([want, ...same(MARMITA, COCA)]));

  it("litro, quilo e tamanho ainda sem preço", () => {
    expect(list("a de 1 litro é 30", [sized("Suco", { "500ml": 10, "1 litro": 18 }), COCA])).toEqual(["Suco [500ml=10, 1 litro=30]", "Refrigerante 7"]);
    expect(list("o de 2kg é 150", [sized("Bolo", { "2kg": 140, "3kg": 200 }), COCA])).toEqual(["Bolo [2kg=150, 3kg=200]", "Refrigerante 7"]);
    const p = edit("a média é 19", [sized("Marmita", { Pequena: 15, Média: undefined, Grande: undefined })]);
    expect(p.items.map(show)).toEqual(["Marmita [Pequena=15, Média=19, Grande]"]);
    expect(p.items[0].asks.filter((a) => a.value == null).map((a) => a.key)).toEqual(["opt:grande"]);
  });

  it("roupa com um preço só: o tamanho ganha o seu, e os outros ficam com o de antes", () => {
    const shirt = sized("Camiseta", { P: undefined, M: undefined, G: undefined }, { price: 4000 });
    expect(list("a G é 50", [shirt], store("fashion"))).toEqual(["Camiseta [P=40, M=40, G=50]"]);
    expect(list("a camiseta G agora é 50", [shirt], store("fashion"))).toEqual(["Camiseta [P=40, M=40, G=50]"]);
    expect(list("a camiseta agora é 45", [shirt], store("fashion"))).toEqual(["Camiseta 45 [P, M, G]"]);
  });
});

describe("todos os tamanhos do item", () => {
  it.each([
    ["aumenta 2 reais na marmita", "Marmita [Pequena=17, Média=20, Grande=25]"],
    ["sobe 10% a marmita", "Marmita [Pequena=16.5, Média=19.8, Grande=25.3]"],
    ["baixa 1 real da marmita", "Marmita [Pequena=14, Média=17, Grande=22]"],
  ])("%s", (answer, want) => expect(list(answer)).toEqual([want, REST]));
});

describe("tirar um tamanho", () => {
  it.each([
    ["tira a pequena", "Marmita [Média=18, Grande=23]"],
    ["tira o tamanho pequeno", "Marmita [Média=18, Grande=23]"],
    ["não faço mais a grande", "Marmita [Pequena=15, Média=18]"],
    ["tira a pequena e a grande agora é 25", "Marmita [Média=18, Grande=25]"],
    ["tira a pequena e a média", "Marmita 23"],
    ["tira a marmita pequena e a marmita média", "Marmita 23"],
  ])("%s", (answer, want) => expect(list(answer)).toEqual([want, REST]));

  it("sobrou um tamanho: vira preço normal, sem lista e sem pergunta", () => {
    const [i] = edit("tira a grande", [PIZZA]).items;
    expect(i.fix).toEqual({ mode: "fixed", price: 4000 });
    expect(i.asks).toEqual([]);
  });
  it("tira a marmita: sai o item inteiro", () => expect(list("tira a marmita")).toEqual([REST]));
});

describe("tamanho novo", () => {
  it.each([
    ["acrescenta a família por 35", "Marmita [Pequena=15, Média=18, Grande=23, Família=35]"],
    ["acrescenta a marmita família por 35", "Marmita [Pequena=15, Média=18, Grande=23, Família=35]"],
    ["acrescenta o tamanho família por 35", "Marmita [Pequena=15, Média=18, Grande=23, Família=35]"],
    ["tem também a mini por 10", "Marmita [Mini=10, Pequena=15, Média=18, Grande=23]"],
    ["coloca a gigante por 40", "Marmita [Pequena=15, Média=18, Grande=23, Gigante=40]"],
  ])("%s", (answer, want) => expect(list(answer)).toEqual([want, REST]));

  it("sem preço, a tela pergunta o dele", () => {
    const [i] = edit("acrescenta a família").items;
    expect(show(i)).toBe("Marmita [Pequena=15, Média=18, Grande=23, Família]");
    expect(i.asks.filter((a) => a.value == null).map((a) => a.key)).toEqual(["opt:familia"]);
  });
  it("produto de verdade continua sendo item novo", () => {
    expect(list("acrescenta coxinha grande por 8")).toEqual([...same(MARMITA, FESTA), "Coxinha grande 8"]);
    expect(list("tem também suco por 8")).toEqual([...same(MARMITA, FESTA), "Suco 8"]);
    expect(list("acrescenta a marmita vegetariana por 20")).toEqual([...same(MARMITA, FESTA), "Marmita vegetariana 20"]);
  });
});

describe("trocar um tamanho por outro", () => {
  it("muda só o tamanho, e nunca o nome do item", () => {
    expect(list("troca a média por família")).toEqual(["Marmita [Pequena=15, Família, Grande=23]", REST]);
    expect(list("muda a média para família")).toEqual(["Marmita [Pequena=15, Família=18, Grande=23]", REST]);
    expect(list("troca a média por grande")).toEqual(same(MARMITA, FESTA));
  });
  it("o aumento diz de quais tamanhos foi", () => {
    const p = edit("aumenta 1 real na pequena e na média");
    expect(show(p.items[0])).toBe("Marmita [Pequena=16, Média=19, Grande=23]");
    expect(p.advice).toMatch(/^Aumentei o preço de Marmita Pequena e Média\./);
    expect(edit("aumenta 2 reais na marmita").advice).toMatch(/^Aumentei o preço de Marmita\./);
  });
  it("um preço para dois tamanhos juntos: não entende, e não cria item", () => {
    expect(list("a pequena e a média são 17")).toEqual(same(MARMITA, FESTA));
  });
});

describe("na dúvida, não chuta", () => {
  it.each(["a média é 19", "média 19", "tira a média", "aumenta 1 real na grande", "acrescenta a família por 35", "acrescenta o tamanho família por 35", "a M é 19 e a G 25"])("dois itens com tamanhos: %s", (answer) => {
    const p = edit(answer, [MARMITA, PIZZA]);
    expect(p.items.map(show)).toEqual(same(MARMITA, PIZZA));
    expect(p.advice).toMatch(/Marmita e Pizza/);
  });
  it("só um dos dois tem o tamanho, ou o item já foi dito na frase: aí dá para saber", () => {
    expect(list("a pequena é 16", [MARMITA, PIZZA])).toEqual(["Marmita [Pequena=16, Média=18, Grande=23]", show(PIZZA)]);
    expect(list("a pizza média é 42 e a grande 55", [MARMITA, PIZZA])).toEqual([show(MARMITA), "Pizza [Média=42, Grande=55]"]);
    expect(list("a pizza média é 42 e a marmita média 19", [MARMITA, PIZZA])).toEqual(["Marmita [Pequena=15, Média=19, Grande=23]", "Pizza [Média=42, Grande=50]"]);
  });
  it.each(["a família é 35", "tira a gigante", "a marmita é 20"])("tamanho que não existe, ou preço sem dizer de qual: %s", (answer) => {
    const p = edit(answer);
    expect(p.items.map(show)).toEqual(same(MARMITA, FESTA));
    expect(p.advice).toMatch(/Não entendi/);
  });
});

describe("nome que só parece tamanho não muda de comportamento", () => {
  const MEDIA = kept("Média com leite", { mode: "fixed", price: 600 });
  const BIG = kept("Bolo grande", { mode: "fixed", price: 9000 });
  it("sem nenhum item com tamanhos", () => {
    expect(list("a média é 7", [MEDIA, COCA])).toEqual(["Média com leite 7", "Refrigerante 7"]);
    expect(list("o bolo grande é 95", [BIG, COCA])).toEqual(["Bolo grande 95", "Refrigerante 7"]);
    expect(list("tira o bolo grande", [BIG, COCA])).toEqual(["Refrigerante 7"]);
    expect(list("acrescenta média por 6", [COCA])).toEqual(["Refrigerante 7", "Média 6"]);
  });
  it("com um item de tamanhos ao lado", () => {
    expect(list("a média com leite é 7", [MEDIA, MARMITA])).toEqual(["Média com leite 7", show(MARMITA)]);
    expect(list("o bolo grande é 95", [BIG, MARMITA])).toEqual(["Bolo grande 95", show(MARMITA)]);
    expect(list("a média é 7", [MEDIA, MARMITA])).toEqual(same(MEDIA, MARMITA));
  });
  it("sabor sem preço próprio continua como lista", () => {
    const drink = kept("Suco", { mode: "fixed", price: 800, flavors: { title: "Sabor", max: 1, items: [{ name: "Uva" }, { name: "Limão" }] } });
    expect(list("tira o limão", [drink])).toEqual(["Suco 8 [Uva]"]);
    expect(list("o suco agora é 9", [drink])).toEqual(["Suco 9 [Uva, Limão]"]);
  });
});

describe("a resposta da IA ao pedido de mudança", () => {
  const ai = (answer: string, sizes: [string, string][] | null, items = [MARMITA, FESTA], over: Record<string, unknown> = {}) => {
    const raw = { kind: "sugestao", heard: "", advice: "Mudei o preço.", lead: "items", asks: [], works: [], steps: [], items: [{ name: "Marmita", mode: "fixed", price: "", choices: sizes && { title: "Tamanho", max: 1, items: sizes.map(([name, price]) => ({ name, price })) }, ...over }, ...items.slice(1).map((i) => ({ name: i.name, mode: i.fix.mode, price: "" }))] };
    return cleanPlan({ story: "marmita pequena 15, média 18 e grande 23 e churrasco para festa", turns: [{ question: "", answer }], before: beforeOf(...items) }, store(), raw) as GuidePlan;
  };
  const marmita = (...a: Parameters<typeof ai>) => show(ai(...a).items[0]);
  const ALL: [string, string][] = [["Pequena", "15"], ["Média", "19"], ["Grande", "23"]];

  it.each(["a média é 19", "média 19", "a marmita média é 19", "a M é 19", "a marmita M agora é 19"])("o preço dito vai para o tamanho certo: %s", (answer) => expect(marmita(answer, ALL)).toBe("Marmita [Pequena=15, Média=19, Grande=23]"));
  it("dois tamanhos no mesmo pedido, e todos juntos", () => {
    expect(marmita("a P é 16 e a G 25", [["Pequena", "16"], ["Média", "18"], ["Grande", "25"]])).toBe("Marmita [Pequena=16, Média=18, Grande=25]");
    expect(marmita("pequena 14, média 17 e grande 22", [["Pequena", "14"], ["Média", "17"], ["Grande", "22"]])).toBe("Marmita [Pequena=14, Média=17, Grande=22]");
    expect(marmita("aumenta 2 reais na marmita", [["Pequena", "17"], ["Média", "20"], ["Grande", "25"]])).toBe("Marmita [Pequena=17, Média=20, Grande=25]");
  });
  it("a IA pôs o preço no tamanho errado, ou inventou: vale o que a pessoa disse, e o resto fica como na tela", () => {
    expect(marmita("a média é 19", [["Pequena", "19"], ["Média", "18"], ["Grande", "23"]])).toBe("Marmita [Pequena=15, Média=19, Grande=23]");
    expect(marmita("a média é 19", [["Pequena", "15"], ["Média", "19"], ["Grande", "30"]])).toBe("Marmita [Pequena=15, Média=19, Grande=23]");
    expect(marmita("a média é 19", [["Pequena", ""], ["Média", "19"], ["Grande", ""]])).toBe("Marmita [Pequena=15, Média=19, Grande=23]");
  });
  it("tamanho esquecido sem pedido volta, no lugar em que estava; pedido para tirar vale", () => {
    expect(marmita("a média é 19", [["Média", "19"]])).toBe("Marmita [Pequena=15, Média=19, Grande=23]");
    expect(marmita("a média é 19", [["Pequena", "15"], ["Média", "19"]])).toBe("Marmita [Pequena=15, Média=19, Grande=23]");
    expect(marmita("a média é 19", null)).toBe("Marmita [Pequena=15, Média=19, Grande=23]");
    expect(marmita("aumenta 1 real na média", [["Pequena", "16"], ["Média", "19"], ["Grande", "24"]])).toBe("Marmita [Pequena=15, Média=19, Grande=23]");
    expect(marmita("muda a descrição da marmita", [["Pequena", "15"], ["Grande", "30"]])).toBe("Marmita [Pequena=15, Média=18, Grande=23]");
    expect(marmita("tira o preço da média", [["Pequena", "15"], ["Média", ""], ["Grande", "23"]])).toBe("Marmita [Pequena=15, Média, Grande=23]");
    expect(marmita("tira a pequena", [["Média", "18"], ["Grande", "23"]])).toBe("Marmita [Média=18, Grande=23]");
    expect(marmita("tira a P", [["Média", "18"]])).toBe("Marmita [Média=18, Grande=23]");
    expect(marmita("tira a pequena e a média", null, undefined, { price: "23" })).toBe("Marmita 23");
    expect(marmita("tira os tamanhos da marmita, agora é 20", null, undefined, { price: "20" })).toBe("Marmita 20");
  });
  it("a marmita passa a ter um preço só", () => {
    expect(marmita("a marmita agora tem preço único, 20", null, undefined, { price: "20" })).toBe("Marmita 20");
    expect(marmita("a marmita custa 20", null, undefined, { price: "20" })).toBe("Marmita 20");
  });
  it("dois itens com o mesmo tamanho: nada muda, e a pessoa é avisada; tamanho não vira item", () => {
    const p = ai("a média é 19", ALL, [MARMITA, PIZZA]);
    expect(p.items.map(show)).toEqual(same(MARMITA, PIZZA));
    expect(p.advice).toMatch(/Marmita e Pizza/);
    expect(ai("a média é 19", ALL, [MARMITA, FESTA, kept("Média", { mode: "fixed", price: 1900 })]).items).toHaveLength(3);
    const raw = { kind: "sugestao", items: [{ name: "Marmita", mode: "fixed", price: "", choices: null }, { name: "Média", mode: "fixed", price: "19" }] };
    const got = cleanPlan({ story: "marmita", turns: [{ question: "", answer: "a média é 19" }], before: beforeOf(MARMITA) }, store(), raw) as GuidePlan;
    expect(got.items.map(show)).toEqual(["Marmita [Pequena=15, Média=19, Grande=23]"]);
  });
  it("roupa com um preço só continua assim, e o tamanho esquecido volta", () => {
    const shirt = sized("Camiseta", { P: undefined, M: undefined, G: undefined }, { price: 4000 });
    const go = (answer: string, items: [string, string][], price: string) => show((cleanPlan({ story: "camiseta P, M e G 40", turns: [{ question: "", answer }], before: beforeOf(shirt) }, store("fashion"), { kind: "sugestao", items: [{ name: "Camiseta", mode: "fixed", price, choices: { title: "Tamanho", max: 1, items: items.map(([name, p]) => ({ name, price: p })) } }] }) as GuidePlan).items[0]);
    expect(go("a camiseta agora é 45", [["P", ""], ["M", ""]], "45")).toBe("Camiseta 45 [P, M, G]");
    expect(go("a G é 50", [["P", "40"], ["M", "40"], ["G", "50"]], "")).toBe("Camiseta [P=40, M=40, G=50]");
  });
  it("tamanho novo com o preço dito entra junto dos outros", () => {
    expect(marmita("acrescenta a família por 35", [["Pequena", "15"], ["Média", "18"], ["Grande", "23"], ["Família", "35"]])).toBe("Marmita [Pequena=15, Média=18, Grande=23, Família=35]");
  });
});
