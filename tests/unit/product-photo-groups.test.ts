/** Adicionais lidos da foto: cardápio inventado com a mesma lista em dois quadros, outros preços no terceiro e sabores. */
import { describe, expect, it } from "vitest";
import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { mergeReading, photoAddons, rowIssue } from "@/lib/product-photo/client";
import { choiceCents, groupChange, groupIssue, matchGroups, updatedGroup, validatePhotoAddons, withGroupsText, type PhotoGroup, type ShopGroup } from "@/lib/product-photo/groups";
import { cleanPhotoReading, validatePhotoRows, type PhotoList } from "@/lib/product-photo/rows";

const item = (name: string, price: string, section: string, groups: string[] = [], over: object = {}) => ({ name, price, priceType: "FIXED", description: "", section, groups, unsure: false, ...over });
const list = (text: string) => text.split(", ").map((x) => ({ name: x.split(" = ")[0], price: x.split(" = ")[1] }));
const group = (id: string, name: string, choices: unknown, over: object = {}) => ({ id, name, min: 0, max: 0, choices: typeof choices === "string" ? list(choices) : choices, unsure: false, ...over });

const MEATS = "Adicional de bacon = R$ 4,00, Ovo = 2,50, Calabresa = 3";
const VEGS = "Milho = 1,50, Tomate seco = 2,00";
/** resposta de um cardápio de lanches: assados e na chapa com a mesma lista, "monte o seu" com outros preços, sucos com sabor */
const MENU = {
  groups: [
    group("a", "Carnes", MEATS),
    group("b", "Verduras", VEGS),
    // a IA repetiu a lista do segundo quadro, em outra ordem
    group("c", "carnes", "Calabresa = 3,00, Bacon = 4, Ovo = 2,50"),
    group("d", "Carnes", "Bacon = 4,00, Ovo = 3,00, Calabresa = 3,50"),
    group("e", "Verduras", "Milho = 2,00, Tomate seco = 2,50"),
    group("f", "Molhos", "Barbecue = 2, Alho = 2"),
    group("g", "Sabor", "Laranja = 0, Uva = 0, Limão = 0", { min: 1, max: 1 }),
  ],
  raw: [
    item("Lanche assado de carne", "30,00", "Assados", ["a", "b"]),
    item("Lanche assado de frango", "28,00", "Assados", ["a", "b"]),
    item("Lanche na chapa", "26,00", "Na chapa", ["c", "b"]),
    item("Monte o seu lanche", "20,00", "Monte o seu", ["d", "e", "f"]),
    item("Suco natural 500 ml", "10,00", "Sucos", ["g"]),
    item("Suco verde", "12,00", "Sucos", [], { description: "Couve, limão e gengibre" }),
    item("Água", "4,00", "Bebidas"),
  ],
};
const read = (...answers: { raw: unknown; groups?: unknown }[]) => cleanPhotoReading(answers.length ? answers : [MENU]);
const shopOf = (g: PhotoGroup, id: string, productIds: string[] = []): ShopGroup => ({ id, name: g.name, min: g.min, max: g.max, rev: 1, productIds, choices: g.choices.map((c, i) => ({ id: `${id}${i}`, name: c.name, price: choiceCents(c.price)! })) });
const toMatch = (g: PhotoGroup, items: string[] = []) => ({ ...g, choices: g.choices.map((c) => ({ name: c.name, price: choiceCents(c.price) })), items });

describe("cleanPhotoReading", () => {
  it("lê o cardápio inteiro: a mesma lista em dois quadros é um grupo; outro preço é outro grupo", () => {
    const { items, groups } = read();
    expect(groups.map((g) => [g.key, g.name, g.choices.length, g.min, g.max, g.unsure])).toEqual([
      ["g0", "Carnes", 3, 0, 20, false],
      ["g1", "Verduras", 2, 0, 20, false],
      ["g2", "Carnes", 3, 0, 20, false],
      ["g3", "Verduras", 2, 0, 20, false],
      ["g4", "Molhos", 2, 0, 20, false],
      ["g5", "Sabor", 3, 1, 1, false],
    ]);
    expect(groups[0].choices).toEqual([{ name: "Bacon", price: "4,00" }, { name: "Ovo", price: "2,50" }, { name: "Calabresa", price: "3,00" }]);
    expect(items.map((r) => r.groups)).toEqual([["g0", "g1"], ["g0", "g1"], ["g0", "g1"], ["g2", "g3", "g4"], ["g5"], undefined, undefined]);
    expect(withGroupsText(items[3].groups, groups)).toBe("Com Carnes, Verduras e Molhos");
    expect(withGroupsText(undefined, groups)).toBe("");
  });

  it("resposta estragada não derruba o que presta", () => {
    const { items, groups } = read({
      groups: ["x", null, { id: 1 }, group("v", "Vazio", []), group("a", "", [{ name: "", price: "1" }, 7, { name: "Queijo", price: "três" }, { name: "Queijo" }, { name: "Ovo" }], { min: 9, max: -2 })],
      raw: [item("X-Teste", "10", "Lanches", ["a", "nao-existe"]), item("X-Dois", "10", "Lanches", ["v"]), { ...item("X-Tres", "10", "Lanches"), groups: "a" }, 5],
    });
    expect(groups).toEqual([{ key: "g0", name: "Adicionais", min: 2, max: 20, unsure: true, choices: [{ name: "Queijo", price: "" }, { name: "Ovo", price: "" }] }]);
    expect(items.map((r) => [r.name, r.groups, r.unsure])).toEqual([["X-Teste", ["g0"], true], ["X-Dois", undefined, true], ["X-Tres", undefined, false]]);
    expect(read({ raw: "nada", groups: "nada" })).toEqual({ items: [], groups: [], lost: false });
  });

  it("preço ilegível ou ausente fica vazio, para a loja conferir; sabor obrigatório sem preço não tem acréscimo", () => {
    const { groups } = read({ raw: [], groups: [group("a", "Adicionais", "Bacon = xx, Ovo = +R$ 2, Mel = grátis"), group("b", "Sabor", [{ name: "Uva", price: "" }], { min: 1, max: 1 })] });
    expect(groups[0].choices.map((c) => c.price)).toEqual(["", "2,00", "0,00"]);
    expect(groups[0].unsure).toBe(true);
    expect(groups[1].choices[0].price).toBe("0,00");
  });

  it("grupo sem dono fica na lista, com dúvida", () => {
    const { groups } = read({ raw: [item("X-Um", "10", "Lanches")], groups: [group("a", "Adicionais", MEATS)] });
    expect(groups).toMatchObject([{ key: "g0", unsure: true }]);
  });

  it("adicional geral, com dúvida, nunca fica na bebida", () => {
    const { items } = read({ raw: [item("X-Um", "10", "Lanches", ["a"]), item("Refrigerante lata", "5", "Bebidas", ["a"])], groups: [group("a", "Adicionais", MEATS, { unsure: true })] });
    expect(items.map((r) => r.groups)).toEqual([["g0"], undefined]);
  });

  it("lista livre maior que o limite se divide; a de regra fica inteira e a tela aponta", () => {
    const many = Array.from({ length: 45 }, (_, i) => ({ name: `Extra ${i}`, price: "1" }));
    const { items, groups } = read({ raw: [item("X-Um", "10", "Lanches", ["a", "b"])], groups: [group("a", "Adicionais", many), group("b", "Sabor", many.slice(0, 25), { min: 1, max: 1 })] });
    expect(groups.map((g) => [g.name, g.choices.length])).toEqual([["Adicionais", 20], ["Adicionais 2", 20], ["Adicionais 3", 5], ["Sabor", 25]]);
    expect(items[0].groups).toEqual(["g0", "g1", "g2", "g3"]);
    expect(groupIssue(groups[2])).toBeNull();
    expect(groupIssue(groups[3])).toBe(`Cabem ${MAX_OPTION_CHOICES} escolhas em cada grupo: tire 5`);
  });

  it("mais de 8 grupos num item: ficam todos na lista e a linha avisa", () => {
    const groups = Array.from({ length: 9 }, (_, i) => group(`a${i}`, `Grupo ${i}`, "Bacon = 1"));
    const r = read({ raw: [item("X-Um", "10", "Lanches", groups.map((g) => g.id))], groups });
    expect(r.items[0].groups).toHaveLength(9);
    expect(rowIssue(r.items[0])).toBe("Cabem 8 grupos em cada item: tire 1");
  });

  it("passou do teto de grupos: avisa que ficou incompleto", () => {
    expect(read({ raw: [], groups: Array.from({ length: 101 }, (_, i) => group(`a${i}`, `Grupo ${i}`, "Bacon = 1")) }).lost).toBe(true);
  });

  it("a segunda foto traz os adicionais do produto que a primeira já mostrou", () => {
    const { items, groups } = read({ raw: [item("X-Um", "10", "Lanches")] }, { raw: [item("x-um", "10", "lanches", ["a"])], groups: [group("a", "Carnes", MEATS)] });
    expect(items).toMatchObject([{ name: "X-Um", groups: ["g0"] }]);
    expect(groups[0].unsure).toBe(false);
  });
});

describe("mergeReading", () => {
  const first: PhotoList = read();
  it("a mesma foto de novo não repete nada", () => {
    expect(mergeReading(first, read())).toEqual({ items: first.items, groups: first.groups });
  });
  it("o preço que a loja corrigiu no grupo fica, e o grupo tirado de um item não volta", () => {
    const fixed: PhotoList = {
      items: first.items.map((r, i) => (i === 0 ? { ...r, groups: ["g1"] } : r)),
      groups: first.groups.map((g, i) => (i === 0 ? { ...g, choices: g.choices.map((c) => ({ ...c, price: "9,00" })) } : g)),
    };
    expect(mergeReading(fixed, read())).toEqual(fixed);
  });
  it("grupo novo entra com chave própria nos itens novos e nos que já estavam", () => {
    const next = read({ raw: [item("Lanche na chapa", "26,00", "Na chapa", ["a"]), item("Pastel", "9", "Pastéis", ["a"])], groups: [group("a", "Queijos", "Prato = 2")] });
    const out = mergeReading(first, next);
    expect(out.groups.at(-1)).toMatchObject({ key: "b1g0", name: "Queijos" });
    expect(out.items[2].groups).toEqual(["g0", "g1", "b1g0"]);
    expect(out.items.at(-1)).toMatchObject({ key: "b1r1", name: "Pastel", groups: ["b1g0"] });
  });
  it("rascunho antigo, sem grupos, recebe a leitura nova", () => {
    const out = mergeReading({ items: [{ key: "b4r0", name: "Bolo", price: "5,00", priceType: "FIXED", description: "", section: "Doces", unsure: false }], groups: [] }, first);
    expect(out.groups[0].key).toBe("b5g0");
    expect(out.items[1].groups).toEqual(["b5g0", "b5g1"]);
  });
});

describe("validatePhotoAddons e validatePhotoRows", () => {
  const { groups, items } = read();
  it("aceita o que a tela manda e converte para centavos", () => {
    const r = validatePhotoAddons(photoAddons(groups, { g0: { into: "loja1", rev: 3 } }, { remove: ["p1"] }));
    expect(r.ok && r.value.groups[0]).toMatchObject({ key: "g0", name: "Carnes", into: "loja1", rev: 3, max: 20, items: [], choices: [{ name: "Bacon", price: 400 }, { price: 250 }, { price: 300 }] });
    expect(r.ok && r.value.remove).toEqual(["p1"]);
    const rows = validatePhotoRows(items);
    expect(rows.ok && rows.rows[0].groups).toEqual(["g0", "g1"]);
  });
  it("sem grupos = aba antiga", () => {
    expect(validatePhotoAddons(undefined)).toEqual({ ok: true, value: { groups: [], remove: [], sure: false } });
  });
  it("recusa preço faltando, repetido, vazio, forma errada e dois no mesmo grupo da loja", () => {
    const one = (over: object) => validatePhotoAddons({ groups: [{ key: "g0", name: "Carnes", min: 0, max: 20, choices: [{ name: "Bacon", price: "1" }], ...over }] });
    expect(one({ choices: [{ name: "Bacon", price: "" }] })).toEqual({ ok: false, message: "Grupo “Carnes”: Falta o preço em “Bacon”." });
    expect(one({ choices: [{ name: "Bacon", price: "1" }, { name: "bacon", price: "2" }] }).ok).toBe(false);
    expect(one({ choices: [] }).ok).toBe(false);
    expect(one({ name: " " }).ok).toBe(false);
    expect(one({ min: "x" })).toEqual({ ok: false, message: "Lista inválida. Leia as fotos de novo." });
    expect(validatePhotoAddons("x").ok).toBe(false);
    expect(validatePhotoAddons({ groups: [groups[0], groups[0]] }).ok).toBe(false);
    expect(validatePhotoAddons(photoAddons(groups, { g0: { into: "z" }, g2: { into: "z" } })).ok).toBe(false);
    expect(validatePhotoAddons({ groups: Array.from({ length: 41 }, (_, i) => ({ ...groups[0], key: `k${i}` })) }).ok).toBe(false);
  });
});

describe("matchGroups", () => {
  const { groups } = read();
  const [meats, , other] = groups;
  it("igual reaproveita, com dois de mesmo nome cada um acha o seu", () => {
    const m = matchGroups([toMatch(meats), toMatch(other)], [shopOf(other, "B"), shopOf(meats, "A")]);
    expect([...m]).toEqual([["g0", { to: "same", id: "A" }], ["g2", { to: "same", id: "B" }]]);
  });
  it("preços novos: pergunta pelo que está nos mesmos itens e diz o que muda", () => {
    const up = { ...toMatch(meats, ["p1"]), choices: [{ name: "Bacon", price: 500 }, { name: "Ovo", price: 250 }, { name: "Queijo", price: 200 }] };
    const m = matchGroups([up], [shopOf(other, "B", ["p9"]), shopOf(meats, "A", ["p1", "p2"])]).get("g0");
    expect(m).toEqual({ to: "ask", id: "A", rev: 1, change: { prices: [{ name: "Bacon", from: 400, to: 500 }], added: [{ name: "Queijo", price: 200 }], stay: ["Calabresa"] } });
  });
  it("a loja acrescentou uma escolha ou mudou a regra: continua o mesmo", () => {
    const shop = shopOf(meats, "A");
    expect(matchGroups([toMatch(meats)], [{ ...shop, max: 3, choices: [...shop.choices, { id: "z", name: "Picanha", price: 900 }] }]).get("g0")).toEqual({ to: "same", id: "A" });
  });
  it("\"Sabor\" de outra coisa não é o mesmo grupo", () => {
    const flavor = { key: "x", name: "Sabor", min: 1, max: 1, choices: [{ name: "Chocolate", price: 0 }, { name: "Uva", price: 0 }, { name: "Coco", price: 0 }] };
    expect(matchGroups([flavor], [shopOf(groups[5], "S")]).get("x")).toEqual({ to: "new" });
    expect(matchGroups([flavor], [shopOf(groups[5], "S")], 0).get("x")).toMatchObject({ to: "ask", id: "S" });
  });
  it("atualizar guarda ids, regra, o que acabou e o que a foto não mostra", () => {
    const shop = { ...shopOf(meats, "A"), max: 2 };
    shop.choices[0] = { ...shop.choices[0], off: true };
    const next = updatedGroup(shop, { choices: [{ name: "Adicional bacon", price: 500 }, { name: "Mel", price: 100 }, { name: "Ovo", price: null }] });
    expect(next.max).toBe(2);
    expect(next.choices).toMatchObject([{ id: "A0", name: "Bacon", price: 500, off: true }, { id: "A1", price: 250 }, { id: "A2", name: "Calabresa", price: 300 }, { name: "Mel", price: 100 }]);
    expect(groupChange(next, { choices: [{ name: "Mel", price: 100 }] })).toMatchObject({ prices: [], added: [] });
  });
});
