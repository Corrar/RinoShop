/** Assistente: "combo de 2 açaís" vira um item em que o cliente monta cada um. Conversa, regras locais, IA e gravação. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Seen } from "@/components/painel/guide/seen";
import { lookOf } from "@/components/painel/guide/guide-state";
import type { ItemFix } from "@/lib/item-check/types";
import { BUILD_ANSWERS, buildAsk, markBuilds, renameUnits, unitsAsked } from "@/lib/store-guide/builds";
import { beforeData, readBefore } from "@/lib/store-guide/before";
import { cleanPlan } from "@/lib/store-guide/clean";
import { doubtTopics } from "@/lib/store-guide/doubt";
import { localReply } from "@/lib/store-guide/local";
import { pickProduct, readPick } from "@/lib/store-guide/pick";
import { GUIDE_SYSTEM, guideTool } from "@/lib/store-guide/agent";
import { isAnswer, type GuideAnswer, type GuideBefore, type GuidePlan, type GuideStore, type GuideTurn } from "@/lib/store-guide/types";

const store = (over: Partial<GuideStore> = {}): GuideStore => ({ trade: "sweets", category: "Açaí", service: false, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [], ...over });
const plan = (story: string, turns: GuideTurn[] = [], before?: GuideBefore, over: Partial<GuideStore> = {}) => localReply({ story, turns, before }, store(over)) as GuidePlan;
const only = (story: string, over: Partial<GuideStore> = {}) => {
  const { items } = plan(story, [], undefined, over);
  expect(items.map((i) => i.name)).toHaveLength(1);
  return items[0];
};
const names = (fix: ItemFix) => fix.flavors?.items.map((i) => i.name);
const AS_ACAI = { units: 2, name: "Açaí" };

describe("a história vira um item com a montagem", () => {
  it("combo de 2 açaís por 30, o cliente escolhe os complementos", () => {
    const i = only("combo de 2 açaís por 30, o cliente escolhe os complementos");
    expect(i).toMatchObject({ name: "Combo de 2 açaís", fix: { mode: "fixed", price: 3000, build: AS_ACAI, flavors: { title: "Complemento", items: [] } } });
    expect(i.fix.packs).toBeUndefined();
    // só falta a lista do que se escolhe
    expect(i.asks).toMatchObject([{ key: "flavors", label: "Quais são os complementos?", hint: "Separe por vírgula." }]);
    expect(only("combo de 2 açaís por 30, o cliente escolhe até 3 adicionais").asks).toMatchObject([{ label: "Quais são os adicionais?", hint: "Separe por vírgula. O cliente escolhe até 3." }]);
  });
  it.each<[string, string, number, number, string, string[]]>([
    ["tenho kit com 3 pizzas por 100, sabores calabresa, frango e mussarela", "Kit com 3 pizzas", 10000, 3, "Pizza", ["Calabresa", "Frango", "Mussarela"]],
    ["Combo de dois açaís de 300 ml a 25 reais. Complementos: granola, banana e leite ninho", "Combo de dois açaís de 300 ml", 2500, 2, "Açaí", ["Granola", "Banana", "Leite ninho"]],
    ["combo 2 lanches por 35. o cliente escolhe a carne: frango, bife ou porco", "Combo 2 lanches", 3500, 2, "Lanche", ["Frango", "Bife", "Porco"]],
    ["Kit com 2 pizzas grandes e 1 refri a 90. Cada uma com seu sabor: calabresa, portuguesa e 4 queijos", "Kit com 2 pizzas grandes e 1 refri", 9000, 2, "Pizza", ["Calabresa", "Portuguesa", "4 queijos"]],
    ["dupla de pastel por 18, sabores carne e queijo", "Dupla de pastel", 1800, 2, "Pastel", ["Carne", "Queijo"]],
    ["kit de 2 camisetas por 80, tamanhos P, M e G", "Kit de 2 camisetas", 8000, 2, "Camiseta", ["P", "M", "G"]],
    ["combo 2 açaís por 30 reais cada um com 3 adicionais a escolha: paçoca, granola, banana, morango", "Combo 2 açaís", 3000, 2, "Açaí", ["Paçoca", "Granola", "Banana", "Morango"]],
    ["combo família com 4 lanches por 80, cada pessoa escolhe o seu, sabores frango e bife", "Combo família com 4 lanches", 8000, 4, "Lanche", ["Frango", "Bife"]],
    ["trio de açaí 300ml 36 reais, adicionais granola, banana e paçoca", "Trio de açaí 300ml", 3600, 3, "Açaí", ["Granola", "Banana", "Paçoca"]],
  ])("%s", (story, name, price, units, one, list) => {
    const i = only(story);
    expect(i).toMatchObject({ name, fix: { mode: "fixed", price, build: { units, name: one } } });
    expect(names(i.fix)).toEqual(list);
    expect(i.asks).toEqual([]);
  });
  it("os outros itens da história continuam", () => {
    const { items } = plan("vendo açaí por 15 e combo de 2 açaís por 28, cada um com seus complementos. Entrego no centro por 5");
    expect(items.map((i) => [i.name, i.fix.price, i.fix.build?.units])).toEqual([["Açaí", 1500, undefined], ["Combo de 2 açaís", 2800, 2]]);
  });
  it("dois combos na mesma frase: um item para cada", () => {
    const { items } = plan("combo de 2 açaís 30 reais, combo de 3 açaís 42 reais, o cliente escolhe os complementos");
    expect(items.map((i) => [i.name, i.fix.price, i.fix.build?.units])).toEqual([["Combo de 2 açaís", 3000, 2], ["Combo de 3 açaís", 4200, 3]]);
  });
  it("até 3 complementos em cada um; sem dizer, quantos quiser", () => {
    expect(only("combo de 2 açaís a 30, até 3 complementos: granola, banana, paçoca e leite ninho").fix.flavors?.max).toBe(3);
    expect(only("combo de 2 açaís a 30, complementos granola, banana, paçoca e leite ninho").fix.flavors!.max).toBeGreaterThanOrEqual(4);
  });
  it("loja de roupa também: kit em que se escolhe a cor de cada peça", () => {
    expect(only("kit com 3 camisetas por 100, o cliente escolhe a cor de cada uma", { trade: "fashion", category: "Moda" }).fix).toMatchObject({ mode: "fixed", price: 10000, build: { units: 3, name: "Camiseta" }, flavors: { title: "Cor" } });
  });
});

describe("sabor, complementos grátis e adicionais pagos: um grupo para cada", () => {
  const groups = (fix: ItemFix) => [fix.flavors, ...(fix.more ?? [])].map((g) => [g?.title, g?.max, g?.items.map((i) => (i.price != null ? `${i.name} ${i.price}` : i.name))]);
  it.each([
    "tenho um combo de dois açaís por 25 reais, o cliente escolhe o sabor, 5 complementos grátis e adicionais pagos",
    "combo de 2 açaís por 25. O cliente escolhe o sabor, 5 complementos grátis e os adicionais são pagos",
    "combo de 2 açaís por 25, cada um com seu sabor, 5 complementos e adicionais à parte",
  ])("pede a lista de cada grupo: %s", (story) => {
    const i = only(story);
    expect(i.fix).toMatchObject({ mode: "fixed", price: 2500, build: AS_ACAI, more: [{}, { paid: true }] });
    expect(groups(i.fix)).toEqual([["Sabor", 1, []], ["Complemento", 5, []], ["Adicional", 20, []]]);
    expect(i.asks.map((a) => [a.key, a.label, a.required])).toEqual([["flavors", "Quais são os sabores?", true], ["more:0", "Quais são os complementos?", true], ["more:1", "Quais são os adicionais, e quanto custa cada um?", true]]);
    expect(i.asks[1].hint).toContain("até 5");
    expect(i.asks[2].hint).toContain("morango 3,00");
  });
  it("as escolhas já vão no combo: não manda criar adicionais de novo", () => {
    const steps = (s: string) => plan(s).steps.map((x) => x.id);
    expect(steps("combo de 2 açaís por 25, o cliente escolhe o sabor, 5 complementos grátis e adicionais pagos")).not.toContain("addons");
    // outro item ainda pode precisar
    expect(steps("combo de 2 açaís por 25, o cliente escolhe o sabor. lanche por 20 com adicional de bacon")).toContain("addons");
  });
  it("o conselho diz que falta a lista", () => {
    expect(plan("combo de 2 açaís por 25, o cliente escolhe o sabor e os complementos").advice).toContain("Confira, escreva o que o cliente escolhe e coloque na loja.");
    expect(plan("combo de 2 açaís por 25, complementos granola e banana").advice).toContain("Confira e coloque na loja.");
  });
  it("“com escolha de sabor, complementos e adicionais”; o 2 do combo não é preço", () => {
    const p = plan("combo 2 açaís de 500 ml por 30 com escolha de sabor, complementos e adicionais");
    expect(p.items.map((i) => i.name)).toEqual(["Combo 2 açaís de 500 ml"]);
    expect(groups(p.items[0].fix).map((g) => g[0])).toEqual(["Sabor", "Complemento", "Adicional"]);
    expect(p.advice).not.toContain("Não achei o lugar");
  });
  it("grátis no meio não solta a lista: complemento não vira item à venda", () => {
    const i = only("vendo dois açaís por 25, cada um com 3 complementos grátis: granola, paçoca, banana e leite em pó");
    expect(i).toMatchObject({ name: "Dois açaís", fix: { price: 2500, build: AS_ACAI }, asks: [] });
    expect(groups(i.fix)).toEqual([["Complemento", 3, ["Granola", "Paçoca", "Banana", "Leite em pó"]]]);
  });
  it.each([
    "combo 2 açaís por 30. O cliente escolhe o sabor (tradicional ou ninho), até 4 complementos: granola, banana e paçoca, e adicionais: morango 3 e nutella 4",
    "combo 2 açaís por 30. Sabores: tradicional e ninho. Até 4 complementos: granola, banana e paçoca. Adicionais: morango 3 reais, nutella 4 reais",
  ])("com as listas já escritas não falta nada: %s", (story) => {
    const p = plan(story);
    expect(p.items.map((i) => i.name)).toEqual(["Combo 2 açaís"]);
    expect(groups(p.items[0].fix)).toEqual([["Sabor", 1, ["Tradicional", "Ninho"]], ["Complemento", 4, ["Granola", "Banana", "Paçoca"]], ["Adicional", 20, ["Morango 300", "Nutella 400"]]]);
    expect(p.items[0].asks).toEqual([]);
    expect(p.advice).not.toContain("Não achei o lugar");
  });
  it("frutas e coberturas têm cada uma o seu limite", () => {
    expect(groups(only("combo de 2 açaís por 30, cada um com 1 fruta e 2 coberturas").fix)).toEqual([["Fruta", 1, []], ["Cobertura", 2, []]]);
  });
  it("só adicional pago também monta cada um, e nunca sai de graça", () => {
    const i = only("combo de 2 açaís por 30, cada um com adicionais pagos: morango 3 e nutella 4");
    expect(i.fix).toMatchObject({ build: AS_ACAI, more: [{ title: "Adicional", items: [{ name: "Morango", price: 300 }, { name: "Nutella", price: 400 }] }] });
    expect(i.fix.flavors).toBeUndefined();
  });
  it("um combo para cada tamanho, com o seu preço", () => {
    const { items } = plan("combo 2 açaís 300 ml 25, 500 ml 35, o cliente monta cada um");
    expect(items.map((i) => [i.name, i.fix.price, i.fix.build?.units])).toEqual([["Combo 2 açaís 300 ml", 2500, 2], ["Combo 2 açaís 500 ml", 3500, 2]]);
  });
  const STORY3 = "combo de 2 açaís por 25, o cliente escolhe o sabor, 5 complementos grátis e adicionais pagos";
  const saved = (answers: Record<string, string>) => {
    const i = only(STORY3);
    return pickProduct(readPick({ ...i, answers }, "sweets")!, "sweets");
  };
  it("grava os três grupos, com o preço dos adicionais", () => {
    expect(saved({ flavors: "tradicional e ninho", "more:0": "granola, banana, paçoca", "more:1": "morango 3\ncreme de avelã R$ 4,50" })).toMatchObject({
      ok: true,
      data: { price: 2500, build: AS_ACAI, options: [{ name: "Sabor", min: 1, max: 1 }, { name: "Complemento", min: 0, max: 3, choices: [{ price: 0 }, { price: 0 }, { price: 0 }] }, { name: "Adicional", min: 0, max: 2, choices: [{ name: "morango", price: 300 }, { name: "creme de avelã", price: 450 }] }] },
    });
  });
  it("adicional sem preço, ou lista em branco: diz o que falta, no campo", () => {
    expect(saved({ flavors: "tradicional, ninho", "more:0": "granola, banana", "more:1": "morango, nutella 4" })).toEqual({ ok: false, errors: { "more:1": "Coloque o preço de morango. Exemplo: morango 3,00." } });
    expect(saved({ flavors: "tradicional, ninho", "more:1": "morango 3" })).toEqual({ ok: false, errors: { "more:0": "Escreva pelo menos dois complementos." } });
  });
  it("a tela mostra os três, e a mudança por conversa não perde nenhum", () => {
    const i = only(STORY3);
    const answers = { flavors: "tradicional, ninho", "more:0": "granola, banana", "more:1": "morango 3" };
    const text = renderToStaticMarkup(createElement(Seen, { look: lookOf(i, "sweets", i.name, answers), about: "", facts: [] })).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
    expect(text).toContain("Complemento (até 2): granola, banana");
    expect(text.replace(/\u00a0/g, " ")).toContain("Adicional:morango+ R$ 3,00");
    const more = [{ title: "Complemento", items: [{ name: "Granola" }, { name: "Banana" }], max: 2 }, { title: "Adicional", items: [{ name: "Morango", price: 300 }], max: 1, paid: true as const }];
    const before = screen(cup, combo({ flavors: { title: "Sabor", items: [{ name: "Tradicional" }, { name: "Ninho" }], max: 1 }, more }));
    expect(readBefore(before)!.items[1].fix.more).toEqual(more);
    for (const answer of ["o combo agora é 35", "agora são 3 açaís"]) expect(ask(answer, before).items[1].fix.more).toEqual(more);
    // tira só ele: o combo e as outras listas ficam
    const less = ask("tira o morango do combo", before);
    expect(now(less)[1]).toEqual(["Combo 2 açaís", 3000, 2]);
    expect(less.items[1].fix.more).toEqual(more.slice(0, 1));
    const added = ask("coloca o complemento paçoca no combo", before).items[1].fix;
    expect(added.flavors!.items).toHaveLength(2);
    expect(added.more![0].items.map((x) => x.name)).toEqual(["Granola", "Banana", "Paçoca"]);
  });
  it("resposta da IA com uma lista só: os outros grupos vêm da história", () => {
    const [i] = clean(STORY3, [ai({ price: "25", choices: { title: "Sabor", max: 1, items: [] } })]).items;
    expect(groups(i.fix).map((g) => g[0])).toEqual(["Sabor", "Complemento", "Adicional"]);
    expect(i.asks.map((a) => a.key)).toEqual(["flavors", "more:0", "more:1"]);
  });
});

describe("sem dizer se o cliente escolhe, pergunta", () => {
  const story = "combo de 2 açaís por 30";
  const question = buildAsk("Combo de 2 açaís");
  it("o combo sai com o preço do conjunto, e a pergunta vem junto", () => {
    const p = plan(story);
    expect(p.items[0].fix).toEqual({ mode: "fixed", price: 3000 });
    expect(p.asks).toMatchObject([{ question, options: BUILD_ANSWERS }]);
  });
  it("sim: monta cada um, e a tela pede a lista", () => {
    const first = plan(story);
    const before: GuideBefore = { lead: "items", items: first.items.map((i) => ({ ...i, on: true })), works: [], steps: [] };
    for (const p of [plan(story, [{ question, answer: BUILD_ANSWERS[0] }]), plan(story, [{ question, answer: "Sim" }], before)]) {
      expect(p.items[0].fix).toMatchObject({ price: 3000, build: AS_ACAI, flavors: { title: "Complemento", items: [] } });
      expect(p.items[0].asks.map((a) => a.key)).toEqual(["flavors"]);
      expect(p.asks).toEqual([]);
    }
  });
  it("sim, com a lista; e não", () => {
    expect(names(plan(story, [{ question, answer: "sim, granola, banana e paçoca" }]).items[0].fix)).toEqual(["Granola", "Banana", "Paçoca"]);
    const no = plan(story, [{ question, answer: BUILD_ANSWERS[1] }]);
    expect(no.items[0].fix).toEqual({ mode: "fixed", price: 3000 });
    expect(no.asks).toEqual([]);
  });
});

describe("o que não é montar cada um", () => {
  it.each([
    "guaraná 2 L a 12", "pizza 4 queijos a 50", "pizza grande a 60, serve 2 pessoas, o cliente escolhe o sabor", "marmita com 2 carnes por 20, o cliente escolhe as misturas", "kit com 10 brigadeiros por 15 e kit com 20 por 28",
    "kits com 3 marmitas por 50 e com 5 por 80", "açaí 500 ml por 18, o cliente escolhe 3 complementos", "faço bolo de 2 andares por 200, sabores ninho e morango", "vendo pastel a 8, sabores carne e queijo", "faço 2 bolos por semana, o cliente escolhe o sabor",
    "x-tudo com 2 hambúrgueres por 25, o cliente escolhe o molho", "caixa com 6 brigadeiros por 15",
  ])("%s", (story) => {
    const p = plan(story);
    expect(p.items.length).toBeGreaterThan(0);
    expect(p.items.filter((i) => i.fix.build)).toEqual([]);
    expect(p.asks.filter((a) => a.id.startsWith("ask-monta"))).toEqual([]);
  });
  it("“pizza 4 queijos” é um nome só, e “serve 2 pessoas” não é item", () => {
    expect(only("pizza 4 queijos a 50").name).toBe("Pizza 4 queijos");
    expect(only("pizza grande a 60, serve 2 pessoas, o cliente escolhe o sabor").name).toBe("Pizza grande");
  });
  it("serviço não monta por unidade", () => expect(markBuilds("combo de 2 lanches por r$ 30,00, o cliente escolhe o sabor", false).marks).toEqual([]));
});

/* ------------------------------ mudança por conversa ------------------------------ */

const combo = (over: Partial<ItemFix> = {}): GuideBefore["items"][number] => ({ name: "Combo 2 açaís", description: "", section: "Açaí", fix: { mode: "fixed", price: 3000, build: AS_ACAI, flavors: { title: "Complemento", items: [{ name: "Granola" }, { name: "Banana" }], max: 2 }, ...over }, minutes: null, leadDays: null, on: true });
const cup: GuideBefore["items"][number] = { name: "Açaí 500 ml", description: "", section: "Açaí", fix: { mode: "fixed", price: 1800 }, minutes: null, leadDays: null, on: true };
const screen = (...items: GuideBefore["items"]): GuideBefore => ({ lead: "items", items, works: [], steps: [] });
const ask = (answer: string, before = screen(cup, combo())) => plan("vendo açaí", [{ question: "", answer }], before);
const now = (p: GuidePlan) => p.items.map((i) => [i.name, i.fix.price, i.fix.build?.units]);

describe("a conversa muda quantos vêm", () => {
  it.each(["são 3 açaís", "na verdade são 3", "agora são três açaís", "muda o combo para 3 açaís", "o combo vem com 3 açaís", "o combo agora é de 3"])("%s", (answer) => {
    const p = ask(answer);
    expect(now(p)).toEqual([["Açaí 500 ml", 1800, undefined], ["Combo 3 açaís", 3000, 3]]);
    expect(p.advice).toContain("Agora são 3 em Combo 3 açaís");
    expect(names(p.items[1].fix)).toEqual(["Granola", "Banana"]);
  });
  it("com o preço novo junto", () => expect(now(ask("agora são 3 açaís por 42"))[1]).toEqual(["Combo 3 açaís", 4200, 3]));
  it("mais do que cabe: avisa e não muda", () => {
    const p = ask("são 8 açaís");
    expect(now(p)[1]).toEqual(["Combo 2 açaís", 3000, 2]);
    expect(p.advice).toContain("no máximo 6");
  });
  it.each(["o combo já vem pronto", "no combo o cliente não escolhe"])("desliga: %s", (answer) => expect(now(ask(answer))[1]).toEqual(["Combo 2 açaís", 3000, undefined]));
  it("liga num combo que era item comum, com a lista que já existe ou pedindo", () => {
    expect(ask("o cliente monta cada um", screen(cup, combo({ build: undefined }))).items[1].fix.build).toEqual(AS_ACAI);
    const p = ask("no combo o cliente escolhe os complementos de cada um", screen(cup, combo({ build: undefined, flavors: undefined })));
    expect(p.items[1]).toMatchObject({ fix: { build: AS_ACAI, flavors: { title: "Complemento", items: [] } }, asks: [{ key: "flavors" }] });
  });
  it.each<[string, unknown[]]>([
    ["o combo agora é 35", ["Combo 2 açaís", 3500, 2]], ["aumenta o combo em 2 reais", ["Combo 2 açaís", 3200, 2]], ["o combo precisa de 3 dias de antecedência", ["Combo 2 açaís", 3000, 2]], ["coloca o sabor paçoca no combo", ["Combo 2 açaís", 3000, 2]],
  ])("%s: a montagem fica", (answer, want) => expect(now(ask(answer))[1]).toEqual(want));
  it("acrescentar o combo na lista", () => {
    const p = ask("acrescenta combo de 2 açaís por 30, o cliente escolhe os complementos", screen(cup));
    expect(now(p)).toEqual([["Açaí 500 ml", 1800, undefined], ["Combo de 2 açaís", 3000, 2]]);
  });
  it("tirou tudo o que se escolhe, ou virou outro jeito de cobrar: não há o que montar", () => {
    expect(ask("tira a granola do combo", screen(combo({ flavors: { title: "Complemento", items: [{ name: "Granola" }], max: 1 } }))).items[0].fix.build).toBeUndefined();
    expect(ask("o combo é sob orçamento").items[1].fix.build).toBeUndefined();
  });
  it("tirar um complemento não tira o combo; “3 reais” continua sendo preço", () => {
    const p = ask("tira a granola do combo");
    expect(now(p)[1]).toEqual(["Combo 2 açaís", 3000, 2]);
    expect(names(p.items[1].fix)).toEqual(["Banana"]);
    expect(now(ask("tira o combo"))).toEqual([["Açaí 500 ml", 1800, undefined]]);
    expect(now(ask("o combo agora é 3 reais"))[1]).toEqual(["Combo 2 açaís", 300, 2]);
  });
  it("ler o número e trocar o nome", () => {
    expect([unitsAsked("sao 3 sabores", "Açaí"), unitsAsked("vem 3 complementos", "Açaí"), unitsAsked("sao 3 acais", "Açaí"), unitsAsked("agora sao 2 pizzas", "Pizza"), unitsAsked("demora 3 dias", "Açaí")]).toEqual([undefined, undefined, 3, 2, undefined]);
    expect([renameUnits("Combo dois açaís 300 ml", 2, 3), renameUnits("Trio de açaí", 3, 2), renameUnits("Combo 2x açaí", 2, 4)]).toEqual(["Combo 3 açaís 300 ml", "Trio de açaí", "Combo 4x açaí"]);
  });
});

/* ------------------------------ ida e volta da tela, e gravar ------------------------------ */

describe("tela e gravação", () => {
  it("a sugestão da tela volta com a montagem; a estragada sai sozinha", () => {
    expect(readBefore(screen(combo()))!.items[0].fix.build).toEqual(AS_ACAI);
    expect(readBefore(screen(combo({ build: { units: 90, name: "x" } })))!.items[0].fix).toMatchObject({ mode: "fixed", price: 3000 });
    expect(readBefore(screen(combo({ build: { units: 90, name: "x" } })))!.items[0].fix.build).toBeUndefined();
    expect(beforeData(screen(combo(), cup)).items.map((i) => i.build)).toEqual([AS_ACAI, null]);
  });
  const pick = (fix: ItemFix, answers = {}, asks: unknown[] = []) => readPick({ ...combo(), fix, asks, answers }, "sweets");
  it("grava build no produto, com as escolhas de um açaí só", () => {
    const made = pickProduct(pick(combo().fix)!, "sweets");
    expect(made).toMatchObject({ ok: true, data: { price: 3000, build: AS_ACAI, options: [{ name: "Complemento", min: 0, choices: [{ name: "Granola" }, { name: "Banana" }] }] } });
  });
  it("com a lista escrita na tela", () => {
    const asks = [{ key: "flavors", label: "Quais?", kind: "names", required: true }];
    const made = pickProduct(pick({ mode: "fixed", price: 3000, build: AS_ACAI, flavors: { title: "Complemento", items: [], max: 20 } }, { flavors: "granola, banana e paçoca" }, asks)!, "sweets");
    expect(made).toMatchObject({ ok: true, data: { build: AS_ACAI, options: [{ max: 3 }] } });
  });
  it("item comum grava sem montagem; número fora do limite é recusado", () => {
    expect(pickProduct(pick({ mode: "fixed", price: 3000 })!, "sweets")).toMatchObject({ ok: true, data: { build: null } });
    expect(pick({ mode: "fixed", price: 3000, build: { units: 9, name: "Açaí" } })).toBeNull();
    // por quantidade não há o que montar
    expect(pick({ mode: "qty", packs: [{ name: "2 unidades", units: 2, price: 3000 }], build: AS_ACAI })!.fix.build).toBeUndefined();
  });
});

/* ------------------------------ a resposta da IA ------------------------------ */

const ai = (over: object = {}) => ({ name: "Combo 2 açaís", description: "", section: "", why: "", mode: "fixed", unit: "", price: "30", packs: [], choices: { title: "Complemento", max: 2, items: [{ name: "Granola", price: "" }, { name: "Banana", price: "" }] }, build: AS_ACAI, minutes: 0, leadDays: 0, ...over });
const clean = (story: string, items: object[], turns: GuideTurn[] = [], before?: GuideBefore) => cleanPlan({ story, turns, before }, store(), { possible: true, kind: "sugestao", heard: "", lead: "items", advice: "", service: "", asks: [], items, works: [], steps: [] }) as GuidePlan;
const STORY = "tenho combo de 2 açaís por 30, o cliente escolhe os complementos: granola e banana";

describe("o que o cliente vê", () => {
  const html = (story: string, answers = {}) => {
    const i = only(story);
    return renderToStaticMarkup(createElement(Seen, { look: lookOf(i, "sweets", i.name, answers), about: "", facts: [] })).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  };
  it("O cliente monta 2, um por um", () => {
    const text = html("combo de 2 açaís por 30, complementos granola, banana e paçoca");
    expect(text).toContain("O cliente monta 2: Açaí 1, Açaí 2");
    expect(text).toContain("Complemento (até 3): Granola, Banana, Paçoca");
  });
  it("sem a lista ainda não diz quantos; escreveu, aparece", () => {
    const story = "combo de 2 açaís por 30, o cliente escolhe os complementos";
    expect(html(story)).toContain("Complemento: falta a lista");
    expect(html(story, { flavors: "granola, banana" })).toContain("Complemento (até 2): granola, banana");
  });
  it("item comum não fala em montar", () => expect(html("açaí 500 ml por 18")).not.toContain("O cliente monta"));
});

describe("a resposta da IA", () => {
  it("vale quando o número e o nome estão escritos", () => {
    const [i] = clean(STORY, [ai()]).items;
    expect(i).toMatchObject({ name: "Combo 2 açaís", fix: { mode: "fixed", price: 3000, build: AS_ACAI, flavors: { title: "Complemento" } } });
  });
  it("lista que ela não disse vira pergunta", () => {
    const [i] = clean("combo de 2 açaís por 30, o cliente escolhe os complementos", [ai({ choices: { title: "Complemento", max: 1, items: [] } })]).items;
    expect(i.fix).toMatchObject({ build: AS_ACAI, flavors: { title: "Complemento", items: [] } });
    expect(i.asks.map((a) => a.key)).toEqual(["flavors"]);
  });
  it.each<[string, string, object]>([
    ["número inventado", STORY, { build: { units: 4, name: "Açaí" } }], ["fora do limite", "combo de 9 açaís por 30, complementos granola e banana", { name: "Combo 9 açaís", build: { units: 9, name: "Açaí" } }], ["o que vai dentro", "pizza 4 queijos por 50, borda granola e banana", { name: "Pizza 4 queijos", price: "50", build: { units: 4, name: "Queijo" } }],
    ["pessoas", "pizza por 50 serve 2 pessoas, sabores granola e banana", { name: "Pizza", price: "50", build: { units: 2, name: "Pessoa" } }], ["formato estranho", "açaí por 30, complementos granola e banana", { name: "Açaí", build: "2" }],
  ])("não vale: %s", (_why, story, over) => {
    const build = clean(story, [ai(over)]).items[0].fix.build;
    expect(build === undefined || JSON.stringify(build) === JSON.stringify(AS_ACAI && (story === STORY ? AS_ACAI : null))).toBe(true);
  });
  it("esqueceu, ou leu como quantidade: as regras completam", () => {
    expect(clean(STORY, [ai({ build: null })]).items[0].fix.build).toEqual(AS_ACAI);
    expect(clean(STORY, [ai({ build: null, mode: "qty", price: "", packs: [{ name: "2 açaís", units: 2, price: "30" }] })]).items[0].fix).toMatchObject({ mode: "fixed", price: 3000, build: AS_ACAI });
    // resposta antiga, sem o campo
    const old: Record<string, unknown> = ai();
    delete old.build;
    expect(clean("açaí por 30, complementos granola e banana", [{ ...old, name: "Açaí" }]).items[0].fix.build).toBeUndefined();
  });
  it("mudança: “são 3 açaís” muda, e o que ninguém pediu fica", () => {
    const say = (answer: string, over: object = {}) => clean("vendo açaí", [ai({ price: "30,00", ...over })], [{ question: "", answer }], screen(combo())).items[0];
    expect(say("são 3 açaís", { name: "Combo 3 açaís", build: { units: 3, name: "Açaí" } })).toMatchObject({ name: "Combo 3 açaís", fix: { price: 3000, build: { units: 3 } } });
    expect(say("agora são 3 no combo", { name: "Combo 3 açaís", build: { units: 3, name: "Açaí" } }).fix.build?.units).toBe(3);
    expect(say("o combo agora é 35", { price: "35", build: null }).fix).toMatchObject({ price: 3500, build: AS_ACAI });
    expect(say("o combo agora é 35", { price: "35", build: { units: 5, name: "Açaí" } }).fix.build).toEqual(AS_ACAI);
    expect(say("o combo já vem pronto, ninguém escolhe", { build: null }).fix.build).toBeUndefined();
  });
  it("as instruções e a ferramenta falam do campo", () => {
    const item = (guideTool.input_schema.properties as unknown as { items: { items: { required: string[] } } }).items.items;
    expect(item.required).toContain("build");
    expect(GUIDE_SYSTEM).toMatch(/- build:/);
  });
});

/* ------------------------------ a dúvida ------------------------------ */

describe("o assunto", () => {
  const place = { service: false, vehicles: false, food: true };
  it.each(["combo de 2 açaís", "como faço para o cliente montar cada um", "o combo só deixa escolher os adicionais uma vez", "kit com 3 pizzas de sabores diferentes", "como cadastro um combo com dois lanches", "o cliente só consegue montar um açaí no combo", "quero que a pessoa escolha o sabor de cada pizza do combo", "como faço o cliente escolher os adicionais do segundo açaí"])("%s", (q) => expect(doubtTopics(q, place)[0]).toBe("monta-cada-um"));
  it.each(["Como faço para o cliente montar cada um?", "como faço pra cliente montar cada um", "o combo só deixa escolher os adicionais uma vez", "como cadastro combo de 2 açaís?", "Por que o combo só deixa montar um?"])("responde: %s", (q) => {
    const r = localReply({ story: q, turns: [] }, store()) as GuideAnswer;
    expect(isAnswer(r) && r.topics[0]).toBe("monta-cada-um");
    expect(r.answer).toContain("“Vem mais de um?”");
  });
  it.each([["como monto um combo?", "combo"], ["como faço pizza meio a meio?", "meio-a-meio"], ["pizza com 2 sabores", "meio-a-meio"], ["como coloco adicionais?", "adicionais"], ["combo de lanche com bebida", "combo"]])("não toma o lugar dos outros: %s", (q, id) => expect(doubtTopics(q, place)[0]).toBe(id));
});

describe("loja de roupa: o kit fica inteiro", () => {
  const CLOTHES = { trade: "fashion", category: "Moda" } as const;
  const lists = (fix: ItemFix) => [fix.flavors, ...(fix.more ?? [])].flatMap((g) => (g ? [[g.title, g.items.map((x) => x.name)]] : []));
  const SIZES = ["Tamanho", ["P", "M", "G"]];
  it.each([
    ["Kit 3 camisetas por 100, tamanhos P, M e G", 3, 10000, [SIZES]],
    ["Kit 3 camisetas por 100, o cliente escolhe o tamanho: P, M e G", 3, 10000, [SIZES]],
    ["kit de 2 camisetas por 80, tamanhos P, M e G", 2, 8000, [SIZES]],
    ["Kit 3 camisetas por 100. Tamanhos P, M e G", 3, 10000, [SIZES]],
    ["Kit 3 camisetas básicas por 99, tamanhos P, M, G e GG, o cliente escolhe a cor: preta, branca ou cinza", 3, 9900, [["Tamanho", ["P", "M", "G", "GG"]], ["Cor", ["Preta", "Branca", "Cinza"]]]],
  ])("%s", (story, units, price, want) => {
    const i = only(story, CLOTHES);
    expect(i.fix).toMatchObject({ price, build: { units } });
    expect(lists(i.fix)).toEqual(want);
  });
  it("pede as cores que faltam", () => {
    const i = only("Kit 3 cuecas por 60, tamanhos P ao GG, o cliente escolhe a cor de cada uma", CLOTHES);
    expect(i.fix.build?.units).toBe(3);
    expect(i.asks.map((a) => a.label).join(" ")).toMatch(/cores/);
  });
  it("a outra peça da história segue com os tamanhos dela", () => {
    const { items } = plan("Kit 3 camisetas por 100, tamanhos P, M e G. Vestido 90 do P ao GG", [], undefined, CLOTHES);
    expect(items.map((i) => [i.name, i.fix.price, i.fix.build?.units, names(i.fix)])).toEqual([["Kit 3 camisetas", 10000, 3, ["P", "M", "G"]], ["Vestido", 9000, undefined, ["P", "M", "G", "GG"]]]);
  });
});
