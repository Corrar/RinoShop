import { describe, expect, it } from "vitest";
import { askLabel, missingText, ruleText } from "@/components/site/store/by-amount";
import { coverStrip, fillsColumn, mixHex, topTone } from "@/components/site/store/photo-color";
import { servesUpTo, storeTag, tagFee, type TagDelivery } from "@/components/site/store/store-tag";
import { money } from "@/lib/format";

type Store = Parameters<typeof storeTag>[0];
const loja: Store = {
  name: "Loja", kind: "food", garage: false, neighborhood: "Centro", open: true, openLabel: "Aberto até 22:00", acceptingOrders: true, deliveryAvailable: true, pickupAvailable: true,
  deliveryTimeMin: 40, deliveryTimeMax: 50, ratingAvg: 4.8, ratingCount: 111,
};
const entrega: TagDelivery = { pickup: false, zoned: false, neighborhood: "", served: true, fee: 700, range: { min: 700, max: 700 } };
const facts = (s: Partial<Store> = {}, d: Partial<TagDelivery> = {}) => storeTag({ ...loja, ...s }, { ...entrega, ...d }).facts.map((f) => f.text);

describe("etiqueta da loja na ficha do item", () => {
  it("nota, tempo e taxa", () => {
    const t = storeTag(loja, entrega);
    expect(t.rating).toEqual({ value: "4,8", count: 111 });
    expect(t.facts.map((f) => f.text)).toEqual(["40–50 min", money(700)]);
    // o leitor de tela diz do que é o valor
    expect(t.facts.map((f) => f.said)).toEqual([undefined, "entrega"]);
    expect(storeTag({ ...loja, kind: "service" }, entrega).facts.at(-1)?.said).toBe("deslocamento");
  });
  it("sem avaliação não inventa nota", () => {
    for (const s of [{ ratingAvg: null, ratingCount: 0 }, { ratingAvg: 0, ratingCount: 0 }, { ratingAvg: 5, ratingCount: 0 }]) expect(storeTag({ ...loja, ...s }, entrega).rating).toBeNull();
  });
  it("só o que a loja preencheu", () => {
    expect(facts({ deliveryTimeMin: null, deliveryTimeMax: null })).toEqual([money(700)]);
    expect(facts({}, { fee: null })).toEqual(["40–50 min", "Taxa a combinar"]);
  });
  it("entrega grátis em verde", () => expect(storeTag(loja, { ...entrega, fee: 0 }).facts[1]).toEqual({ text: "Grátis", free: true, said: "entrega" }));
  it("taxa por bairro: faixa sem bairro escolhido, a do bairro quando atende", () => {
    const zoned = { ...entrega, zoned: true, range: { min: 300, max: 800 } };
    expect(tagFee("food", zoned)?.text).toBe(`${money(300).replace(",00", "")} a ${money(800).replace(",00", "")}`);
    expect(tagFee("food", { ...zoned, neighborhood: "Centro", fee: 300 })?.text).toBe(money(300));
    expect(tagFee("food", { ...zoned, neighborhood: "Longe", served: false })?.text).toBe("Não entrega no seu bairro");
  });
  it("sem entrega, ou com retirada escolhida, mostra a retirada", () => {
    expect(facts({ deliveryAvailable: false })).toEqual(["Retirada", "Centro"]);
    expect(facts({}, { pickup: true })).toEqual(["Retirada", "Centro"]);
    expect(facts({ deliveryAvailable: false, pickupAvailable: false })).toEqual(["Atendimento no local"]);
  });
  it("serviço e garagem com o texto deles", () => {
    expect(facts({ kind: "service" }, { fee: 0 })).toEqual(["No seu endereço", "Sem taxa"]);
    expect(facts({ kind: "service", deliveryAvailable: false })).toEqual(["No local", "Centro"]);
    expect(facts({ garage: true })).toEqual(["Visite a loja"]);
  });
  it("pausada ou fechada: isso no lugar do tempo de entrega", () => {
    expect(facts({ acceptingOrders: false })).toEqual(["Pausada", money(700)]);
    expect(facts({ open: false, openLabel: "Abre às 18:00" })).toEqual(["Fechada", money(700)]);
  });
});

it("serve até N pessoas", () => expect([null, undefined, 0, 1, 3].map((n) => servesUpTo(n))).toEqual([null, null, null, "Serve 1 pessoa", "Serve até 3 pessoas"]));

it("regra do grupo de adicionais", () => {
  expect(ruleText(0, 1, 12)).toBe("Escolha até 1 opção");
  expect(ruleText(1, 1, 4)).toBe("Escolha 1 opção");
  expect(ruleText(0, 3, 9)).toBe("Escolha até 3 opções");
  expect(ruleText(1, 3, 9)).toBe("Escolha de 1 a 3 opções");
  expect(ruleText(2, 2, 9)).toBe("Escolha 2 opções");
  // máximo que não limita nada: a mesma frase do painel; com mínimo, não promete mais do que existe
  expect(ruleText(0, 20, 4)).toBe("Escolha quantos quiser");
  expect(ruleText(0, 20, 1)).toBe("Escolha até 1 opção");
  expect(ruleText(2, 20, 4)).toBe("Escolha de 2 a 4 opções");
});

it("cor da barra do relógio: o alto da foto que aparece, com a sombra", () => {
  // foto quadrada numa caixa deitada: corta em cima e embaixo
  expect(coverStrip({ w: 800, h: 800 }, { w: 400, h: 200 }, 20)).toEqual({ x: 0, y: 200, w: 800, h: 40 });
  expect(topTone([200, 100, 0, 255, 100, 100, 0, 255], 0.5)).toEqual({ color: "#4b3200", light: false });
  // fundo branco de produto: sem sombra
  expect(topTone([255, 255, 255, 255], 0.5)).toEqual({ color: "#ffffff", light: true });
});

it("sem foto: a cor da loja por cima da folha", () => {
  expect(mixHex("#000000", "#ffffff", 0.4)).toBe("#999999");
  expect(mixHex("#b45309", "#fbfbfa", 0)).toBe("#fbfbfa");
});

it("no computador a foto preenche a coluna, menos a em pé e a faixa larga", () => {
  expect([[1400, 800], [800, 800], [800, 1400], [1200, 300]].map(([w, h]) => fillsColumn(w, h))).toEqual([true, true, false, false]);
});

describe("falta escolher", () => {
  it("o cartão diz quantas faltam e o mínimo", () => {
    expect(missingText(1, 0)).toBe("Escolha 1 opção para continuar");
    expect(missingText(2, 0)).toBe("Escolha 2 opções para continuar");
    expect(missingText(2, 1)).toBe("Escolha mais 1 opção (mínimo 2)");
    expect(missingText(5, 2)).toBe("Escolha mais 3 opções (mínimo 5)");
  });
  it("o botão não repete o verbo e não corta o nome", () => {
    expect(askLabel("pick", "Sabor")).toBe("Escolha: Sabor");
    expect(askLabel("pick", "Escolha o sabor")).toBe("Escolha o sabor");
    expect(askLabel("pick", "Qual o tamanho?")).toBe("Qual o tamanho?");
    expect(askLabel("pick", "Escolha a cor da embalagem de presente")).toBe("Falta escolher");
    expect(askLabel("pick", "Bebidas para acompanhar o café")).toBe("Falta escolher");
    expect(askLabel("answer", "Alguma alergia?")).toBe("Responda: Alguma alergia?");
    expect(askLabel("answer", "Qual a marca e o modelo do aparelho?")).toBe("Falta responder");
  });
});
