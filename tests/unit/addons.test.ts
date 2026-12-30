/** Adicionais da loja: regra em português, "acabou", cópia dentro do item, formulário do item e grupos repetidos. */
import { describe, expect, it } from "vitest";
import {
  adoptCopy, applyLinks, canShare, checkAddonGroup, copyOf, customerOptions, findRepeats, goneChoices, linkCopy, looseCopy, newAddonId, oddPrice, offBlocks, priceOptions, rewriteCopy, ruleOf, ruleText, sameKey, saleOptions, shortGroups,
  type AddonGroupData,
} from "@/lib/addons";
import { addLine, goneNames, parseOptionGroups, resolveLines, resolveOptions, settleBag, type CartProduct } from "@/lib/cart";
import { saleView, type SaleRow } from "@/lib/combo";
import { flavorTerms, listPrice } from "@/lib/list-price";

const extras: AddonGroupData = { id: "g1", name: "Adicionais", min: 0, max: 3, choices: [{ id: "bac", name: "Bacon", price: 500 }, { id: "che", name: "Cheddar", price: 400 }, { id: "ovo", name: "Ovo", price: 200 }] };
const bread: AddonGroupData = { id: "g2", name: "Pão", min: 1, max: 1, choices: [{ id: "fra", name: "Francês", price: 0 }, { id: "bri", name: "Brioche", price: 300 }] };
const without = (g: AddonGroupData, ...ids: string[]): AddonGroupData => ({ ...g, choices: g.choices.map((c) => (ids.includes(c.id) ? { ...c, off: true as const } : c)) });
const own = (id: string, over: Record<string, unknown> = {}) => ({ id, name: "Molhos", min: 0, max: 1, choices: [{ id: `${id}a`, name: "Barbecue", price: 100 }, { id: `${id}b`, name: "Mostarda", price: 100 }], ...over });

describe("parseOptionGroups com grupo da loja", () => {
  it("guarda lib, off e was; ignora lixo e não aceita em quantidade ou sabor", () => {
    const [g] = parseOptionGroups([{ ...copyOf(without(extras, "bac")), choices: [{ id: "bac", name: "Bacon", price: 500, off: true, was: "velho" }, { id: "che", name: "Cheddar", price: 400, off: "sim", was: "não pode" }] }]);
    expect(g.lib).toBe("g1");
    expect(g.choices).toEqual([{ id: "bac", name: "Bacon", price: 500, off: true, was: "velho" }, { id: "che", name: "Cheddar", price: 400 }]);
    const [pack] = parseOptionGroups([{ id: "q", name: "Quantidade", role: "pack", lib: "g1", min: 1, max: 1, choices: [{ id: "c", name: "Cento", price: 0, off: true }] }]);
    expect(pack.lib).toBeUndefined();
    expect(pack.choices[0].off).toBeUndefined();
  });
});

describe("preço que parece faltar a vírgula", () => {
  it("alto e dez vezes acima dos outros", () => {
    expect(oddPrice(500_000, [500, 400])).toBe(true);
    expect(oddPrice(500_000, [])).toBe(true);
    expect(oddPrice(5000, [500, 400])).toBe(false);
    // loja que vende caro mesmo
    expect(oddPrice(120_000, [90_000, 60_000])).toBe(false);
  });
});

describe("priceOptions: o preço de quem está fora de venda", () => {
  it("com o obrigatório todo em falta o preço continua o de sempre", () => {
    const sizes: AddonGroupData = { id: "t", name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "Pequena", price: 3000 }, { id: "g", name: "Grande", price: 5000 }] };
    expect(priceOptions([copyOf(without(sizes, "p", "g"))])[0].choices).toHaveLength(2);
    expect(priceOptions([copyOf(without(sizes, "p"))])[0].choices.map((c) => c.id)).toEqual(["g"]);
  });
});

describe("saleOptions: o que o cliente vê", () => {
  it("tira o que acabou, ajusta o máximo e não conta de qual grupo da loja veio", () => {
    const [g] = saleOptions([copyOf(without(extras, "bac", "ovo"))]);
    expect(g).toEqual({ id: "g1", name: "Adicionais", min: 0, max: 1, choices: [{ id: "che", name: "Cheddar", price: 400 }] });
  });
  it("o máximo escolhido volta quando a escolha volta", () => {
    expect(copyOf(without(extras, "bac")).max).toBe(3);
    expect(saleOptions([copyOf(extras)])[0].max).toBe(3);
  });
  it("grupo opcional todo em falta some; o obrigatório fica e trava o pedido", () => {
    expect(saleOptions([copyOf(without(extras, "bac", "che", "ovo"))])).toEqual([]);
    const all = [copyOf(without(bread, "fra", "bri"))];
    expect(shortGroups(all).map((g) => g.name)).toEqual(["Pão"]);
    expect(resolveOptions(saleOptions(all), []).ok).toBe(false);
    expect(resolveOptions(saleOptions(all), ["fra"]).ok).toBe(false);
  });
  it("opções sem nada em falta passam iguais", () => {
    const raw = [own("m"), { id: "q", name: "Quantidade", role: "pack", min: 1, max: 1, choices: [{ id: "c", name: "Cento", price: 0 }] }];
    expect(customerOptions(raw)).toEqual(parseOptionGroups(raw));
  });
  it("offBlocks avisa antes de travar", () => {
    expect(offBlocks(bread, "fra")).toBe(false);
    expect(offBlocks(without(bread, "bri"), "fra")).toBe(true);
    expect(offBlocks(without(extras, "bac", "che"), "ovo")).toBe(false);
  });
});

describe("saleView e preço na lista", () => {
  const row = (over: Partial<SaleRow>): SaleRow => ({ id: "p", name: "X-Burguer", description: "", price: 2000, promoPrice: null, priceType: "FIXED", available: true, stock: null, options: [], comboItems: null, saleHours: null, leadTimeDays: 0, requiresPrescription: false, ...over }) as SaleRow;
  it("item com obrigatório em falta não está disponível, e diz qual grupo", () => {
    const v = saleView(row({ options: [copyOf(without(bread, "fra", "bri"))] }), new Map(), "food");
    expect(v).toMatchObject({ available: false, short: ["Pão"] });
    expect(v.gone.map((g) => g.name)).toEqual(["Francês", "Brioche"]);
    expect(saleView(row({ options: [copyOf(without(bread, "fra"))] }), new Map(), "food")).toMatchObject({ available: true, short: [] });
  });
  it("no combo, a falta vale pela parte e os ids ganham o prefixo", () => {
    const burger = row({ id: "b", options: [{ ...copyOf(without(bread, "fra")), choices: [{ id: "fra", name: "Francês", price: 0, off: true, was: "x1" }, { id: "bri", name: "Brioche", price: 300, was: "x2" }] }] });
    const combo = row({ id: "c", name: "Combo", comboItems: [{ productId: "b", qty: 1 }] });
    const v = saleView(combo, new Map([["b", burger]]), "food");
    expect(v.available).toBe(true);
    expect(v.gone).toEqual([{ id: "c0u0-fra", name: "Francês", was: "c0u0-x1" }]);
    expect(v.options.find((g) => g.name.includes("Pão"))?.choices).toMatchObject([{ id: "c0u0-bri", was: "c0u0-x2" }]);
    const dead = saleView(combo, new Map([["b", { ...burger, options: [copyOf(without(bread, "fra", "bri"))] }]]), "food");
    expect(dead).toMatchObject({ available: false, short: ["X-Burguer: Pão"] });
  });
  it("preço feito pela escolha obrigatória: vale a mais barata que sobrou; sabor da busca ignora o que acabou", () => {
    const p = { price: 0, promoPrice: null, priceType: "FIXED" as const };
    const size: AddonGroupData = { id: "t", name: "Tamanho", min: 1, max: 1, choices: [{ id: "p", name: "Pequeno", price: 1000 }, { id: "g", name: "Grande", price: 1800 }] };
    expect(listPrice({ ...p, options: [copyOf(size)] }).price).toBe(1000);
    expect(listPrice({ ...p, options: [copyOf(without(size, "p"))] }).price).toBe(1800);
    // todo em falta: não vira "Grátis"
    expect(listPrice({ ...p, options: [copyOf(without(size, "p", "g"))] }).price).toBe(1000);
    const flavor = { id: "s", name: "Sabor", min: 1, max: 1, choices: [{ id: "u", name: "Uva", price: 0, off: true }, { id: "l", name: "Limão", price: 0 }] };
    expect(JSON.stringify(flavorTerms([flavor]))).not.toMatch(/uva/i);
  });
});

describe("sacola", () => {
  const product = (options: unknown): CartProduct => {
    const all = parseOptionGroups(options);
    return { id: "p", name: "X-Burguer", price: 2000, promoPrice: null, available: !shortGroups(all).length, options: saleOptions(all), gone: goneChoices(all) } as CartProduct;
  };
  const line = (options: string[]) => ({ productId: "p", qty: 1, note: "", options });
  const bag = (options: string[], qty = 1) => addLine([], "p", qty, "", options);
  it("adicional opcional que acabou sai e o item continua, com o preço sem ele", () => {
    const products = new Map([["p", product([copyOf(without(extras, "bac"))])]]);
    const lines = [...bag(["bac", "che"]), ...bag(["che"], 2)];
    expect(resolveLines(lines.slice(0, 1), products)).toMatchObject([{ options: ["che"], chosen: [{ name: "Cheddar" }] }]);
    expect(resolveLines(lines.slice(0, 1), products)[0].needsOptions).toBeUndefined();
    const fixed = settleBag(lines, products)!;
    // sem o bacon ficou igual à outra linha: as duas viram uma
    expect(fixed.lines).toEqual(bag(["che"], 3));
    expect(fixed).toMatchObject({ waiting: false, text: "Bacon acabou: tiramos de X-Burguer, que continua na sacola." });
    expect(settleBag(fixed.lines, products)).toBeNull();
  });
  it("escolha obrigatória que acabou: o item fica esperando outra", () => {
    const products = new Map([["p", product([copyOf(without(bread, "fra")), copyOf(extras)])]]);
    const lines = bag(["fra", "bac"]);
    expect(resolveLines(lines, products)).toMatchObject([{ needsOptions: "Francês acabou", options: ["bac"] }]);
    expect(settleBag(lines, products)).toEqual({ lines, waiting: true, text: "Francês acabou. Escolha de novo em X-Burguer, na sacola." });
    expect(resolveLines(bag(["bri"]), products)[0].needsOptions).toBeUndefined();
  });
  it("acabou tudo num obrigatório: o item sai, dizendo o nome e o motivo", () => {
    const products = new Map([["p", product([copyOf(without(bread, "fra", "bri"))])]]);
    expect(settleBag(bag(["bri"]), products)).toMatchObject({ lines: [], text: "X-Burguer saiu da sacola porque Brioche acabou." });
  });
  it("adicional apagado do cardápio continua tirando o item, com o nome", () => {
    const products = new Map([["p", product([copyOf(extras)])]]);
    expect(settleBag(bag(["sumiu"]), products)).toMatchObject({ lines: [], text: "X-Burguer saiu da sacola porque não está mais disponível como antes." });
  });
  it("sacola de antes de o grupo virar da loja continua valendo, com os ids novos", () => {
    const copy = { ...copyOf(extras), choices: extras.choices.map((c) => ({ ...c, was: `v-${c.id}` })) };
    const p = product([copy]);
    const r = resolveOptions(p.options!, ["v-bac"]);
    expect(r).toMatchObject({ ok: true });
    expect(resolveLines([line(["v-bac"])] as never, new Map([["p", p]]))[0].options).toEqual(["bac"]);
    const off = product([{ ...copy, choices: copy.choices.map((c) => (c.id === "bac" ? { ...c, off: true } : c)) }]);
    expect(goneNames(off, ["v-bac"])).toEqual(["Bacon"]);
  });
});

describe("ruleText e ruleOf", () => {
  it.each([
    [0, 3, 8, "Escolha até 3"],
    [0, 20, 8, "Escolha quantos quiser"],
    [0, 1, 8, "Escolha 1, se quiser"],
    [0, 20, 1, "Escolha 1, se quiser"],
    [1, 1, 3, "Escolha 1 (obrigatório)"],
    [2, 3, 5, "Escolha de 2 a 3 (obrigatório)"],
    [1, 20, 5, "Escolha pelo menos 1 (obrigatório)"],
  ])("%i a %i de %i", (min, max, total, text) => expect(ruleText({ min, max }, total)).toBe(text));
  it("reconhece os três botões", () => {
    expect([ruleOf({ min: 1, max: 1 }), ruleOf({ min: 0, max: 1 }), ruleOf({ min: 0, max: 5 }), ruleOf({ min: 2, max: 3 })]).toEqual(["one", "maybe", "many", null]);
  });
});

describe("checkAddonGroup", () => {
  const ok = { name: " Adicionais ", min: 0, max: 20, choices: [{ id: "bac", name: "Bacon", price: 500, off: true }, { name: "", price: 0 }, { name: "Ovo", price: 200, minutes: 15 }] };
  it("limpa, ignora linha vazia, dá id a quem não tem e nunca aceita off da tela", () => {
    const r = checkAddonGroup(ok);
    if (!r.ok) throw new Error(r.message);
    expect(r.value).toMatchObject({ name: "Adicionais", min: 0, max: 20 });
    expect(r.value.choices).toEqual([{ id: "bac", name: "Bacon", price: 500 }, { id: expect.stringMatching(/^[a-z0-9]{14}$/), name: "Ovo", price: 200, minutes: 15 }]);
  });
  it.each([
    ["sem nome", { ...ok, name: " " }, "name"],
    ["sem adicional", { ...ok, choices: [] }, "choices"],
    ["preço sem nome", { ...ok, choices: [{ name: "", price: 300 }] }, "choice:0"],
    ["repetido", { ...ok, choices: [{ name: "Pão", price: 0 }, { name: "pao ", price: 0 }] }, "choice:1"],
    ["preço negativo", { ...ok, choices: [{ name: "Ovo", price: -1 }] }, "choice:0"],
    ["21 adicionais", { ...ok, choices: Array.from({ length: 21 }, (_, i) => ({ name: `A${i}`, price: 0 })) }, "choices"],
    ["obrigatório maior que a lista", { ...ok, min: 3 }, "choices"],
    ["lixo", null, "name"],
  ])("recusa %s", (_, input, field) => expect(checkAddonGroup(input)).toMatchObject({ ok: false, field }));
  it("dois ids iguais não viram a mesma escolha", () => {
    const r = checkAddonGroup({ ...ok, choices: [{ id: "a", name: "A", price: 0 }, { id: "a", name: "B", price: 0 }] });
    expect(r.ok && new Set(r.value.choices.map((c) => c.id)).size).toBe(2);
  });
  it("newAddonId cabe na regra dos ids e não repete", () => {
    const all = Array.from({ length: 500 }, newAddonId);
    expect(new Set(all).size).toBe(500);
    expect(all.every((id) => /^[a-z0-9]{14}$/.test(id))).toBe(true);
  });
});

describe("cópia no item", () => {
  const raw = [own("m"), { ...copyOf(extras), choices: extras.choices.map((c) => ({ ...c, was: `v${c.id}` })) }, own("n")];
  it("reescreve na mesma posição, mantém os ids antigos e não mexe no resto", () => {
    const next = rewriteCopy(raw, { ...extras, name: "Extras", choices: [extras.choices[1], { id: "novo", name: "Picles", price: 100 }] }) as Record<string, unknown>[];
    expect(next[0]).toBe(raw[0]);
    expect(next[2]).toBe(raw[2]);
    expect(next[1]).toMatchObject({ id: "g1", lib: "g1", name: "Extras", max: 2, choices: [{ id: "che", was: "vche" }, { id: "novo" }] });
  });
  it("ligar duas vezes não repete; com 8 grupos não cabe", () => {
    const once = linkCopy([own("m")], extras)!;
    expect(linkCopy(once, extras)).toHaveLength(2);
    expect(linkCopy(Array.from({ length: 8 }, (_, i) => own(`m${i}`)), extras)).toBeNull();
  });
  it("ligar de novo depois de soltar troca a cópia solta, sem repetir o grupo", () => {
    const loose = looseCopy(linkCopy([own("m")], extras), "g1");
    expect(parseOptionGroups(loose).some((g) => g.lib)).toBe(false);
    const again = parseOptionGroups(linkCopy(loose, extras));
    expect(again.map((g) => g.lib ?? null)).toEqual([null, "g1"]);
    const ids = again.flatMap((g) => g.choices.map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("applyLinks: o que o cadastro do item manda", () => {
  const libs = new Map([[extras.id, without(extras, "ovo")]]);
  const current = parseOptionGroups([copyOf(without(extras, "ovo")), own("m", { choices: [{ id: "ma", name: "Barbecue", price: 100, off: true, was: "antes" }] })]);
  it("grupo da loja usa a tabela, nunca o que veio da tela", () => {
    const { list, error } = applyLinks([{ id: "g1", lib: "g1", name: "Hackeado", choices: [{ id: "bac", name: "Bacon", price: 1 }] }, { id: "g1", lib: "g1" }], current, libs);
    expect(error).toBeNull();
    expect(parseOptionGroups(list)).toEqual(parseOptionGroups([copyOf(without(extras, "ovo"))]));
  });
  it("tela antiga (sem lib) não desliga; lib null desliga e fica com o que foi digitado", () => {
    expect(parseOptionGroups(applyLinks([{ ...copyOf(extras), lib: undefined }], current, libs).list)[0].lib).toBe("g1");
    const alone = parseOptionGroups(applyLinks([{ ...copyOf(extras), lib: null, name: "Só aqui" }], current, libs).list)[0];
    expect(alone).toMatchObject({ name: "Só aqui" });
    expect(alone.lib).toBeUndefined();
    expect(alone.choices.find((c) => c.name === "Ovo")?.off).toBe(true);
  });
  it("grupo só do item: o acabou fica se a tela não disser nada, e was vem do banco", () => {
    const send = (over: object) => parseOptionGroups(applyLinks([own("m", { choices: [{ id: "ma", name: "Barbecue", price: 150, was: "inventado", ...over }] })], current, libs).list)[0].choices[0];
    expect(send({})).toEqual({ id: "ma", name: "Barbecue", price: 150, off: true, was: "antes" });
    expect(send({ off: false }).off).toBeUndefined();
  });
  it("grupo de outra loja ou apagado é recusado com o nome; apagado deixando cópia usa a cópia", () => {
    expect(applyLinks([{ id: "x", lib: "outra", name: "Bordas" }], current, libs).error).toContain("“Bordas”");
    const kept = parseOptionGroups(looseCopy([copyOf(extras)], "g1"));
    const r = applyLinks([{ id: "g1", lib: "g1" }], kept, new Map());
    expect(r.error).toBeNull();
    expect(parseOptionGroups(r.list)).toEqual(kept);
  });
  it("cópia solta guardada na loja junto com o grupo de onde ela saiu: o pedido de guardar acompanha o id novo", () => {
    const { list, share } = applyLinks([{ ...copyOf(extras), lib: null, share: true, name: "Outros" }, { id: "g1", lib: "g1" }], current, libs);
    const got = parseOptionGroups(list);
    expect(got[0].id).not.toBe("g1");
    expect(share).toEqual([got[0].id]);
  });
  it("quantidade e sabor nunca ligam nem são guardados na loja", () => {
    const { list, share } = applyLinks([{ id: "q", role: "pack", lib: "g1", share: true, name: "Quantidade", min: 1, max: 1, choices: [{ id: "c", name: "Cento", price: 0 }] }], [], libs);
    expect(share).toEqual([]);
    expect(list[0]).not.toHaveProperty("lib");
  });
});

describe("grupos repetidos", () => {
  const items = [
    { id: "p1", name: "X-Salada", options: [own("a")] },
    { id: "p2", name: "X-Bacon", options: [own("b", { name: "MOLHOS", choices: [{ id: "z", name: "mostarda", price: 100 }, { id: "y", name: "Barbecue", price: 100 }] })] },
    { id: "p3", name: "X-Egg", options: [own("c", { choices: [{ id: "k", name: "Barbecue", price: 200 }] })] },
  ];
  it("junta iguais em qualquer ordem de escolha e deixa de fora o preço diferente", () => {
    const [set, ...rest] = findRepeats(items, []);
    expect(rest).toEqual([]);
    expect(set).toMatchObject({ name: "Molhos", into: null, items: [{ id: "p1" }, { id: "p2" }] });
    expect(set.key).toBe(sameKey(parseOptionGroups(items[0].options)[0]));
  });
  it("um item só aparece quando já existe um grupo da loja igual", () => {
    expect(findRepeats(items.slice(0, 1), [])).toEqual([]);
    expect(findRepeats(items.slice(0, 1), [{ ...own("L"), id: "L" } as AddonGroupData])[0]).toMatchObject({ into: "L", items: [{ id: "p1" }] });
  });
  it("adoptCopy troca os ids e guarda os antigos, casando pelo nome", () => {
    const [g] = parseOptionGroups(adoptCopy(items[1].options, "b", { id: "L", name: "Molhos", min: 0, max: 20, choices: [{ id: "n1", name: "Barbecue", price: 100 }, { id: "n2", name: "Mostarda", price: 100 }] }));
    expect(g).toMatchObject({ id: "L", lib: "L", max: 2, choices: [{ id: "n1", was: "y" }, { id: "n2", was: "z" }] });
  });
  it("canShare: quantidade, sabor, acabamento e preço por kg ficam no item", () => {
    const g = parseOptionGroups([own("a")])[0];
    expect(canShare(g)).toBe(true);
    expect(canShare({ ...g, role: "flavor" })).toBe(false);
    expect(canShare({ ...g, id: "acabamento" })).toBe(false);
    // roupa: a quantidade é por tamanho e cor da própria peça
    expect(canShare({ ...g, axis: "size" })).toBe(false);
    expect(findRepeats(["p1", "p2"].map((id) => ({ id, name: id, options: [{ id: "tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: [{ id: "p", name: "P", price: 0 }] }] })), [])).toEqual([]);
  });
});
