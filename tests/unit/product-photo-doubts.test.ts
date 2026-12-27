import { describe, expect, it } from "vitest";
import { applyEffect, openQuestions, photoDoubts, photoSummary, shopDoubts } from "@/lib/product-photo/doubts";
import type { PhotoList, PhotoRow } from "@/lib/product-photo/rows";
import type { PhotoGroup } from "@/lib/product-photo/groups";

const row = (key: string, name: string, price: string, section: string, over: Partial<PhotoRow> = {}): PhotoRow => ({ key, name, price, priceType: "FIXED", description: "", section, unsure: false, ...over });
const group = (key: string, name: string, over: Partial<PhotoGroup> = {}): PhotoGroup => ({ key, name, min: 0, max: 20, unsure: false, choices: [{ name: "Molho verde", price: "3,00" }, { name: "Bacon", price: "4,00" }], ...over });
const base = (): PhotoList => ({
  items: [row("a", "X-Salada", "18,00", "Lanches", { groups: ["g"] }), row("b", "X-Tudo", "25,00", "Lanches", { groups: ["g"] }), row("c", "Pastel", "9,00", "Pastéis"), row("d", "Suco", "8,00", "Bebidas")],
  groups: [group("g", "Adicionais")],
});
const texts = (l: PhotoList, h = {}) => photoDoubts(l, h).questions.map((q) => q.text.replace(/\u00a0/g, " "));

describe("photoDoubts", () => {
  it("lista sem problema não pergunta nada", () => expect(photoDoubts(base())).toEqual({ questions: [], look: [] }));

  it("adicional ou produto: a resposta faz a mudança", () => {
    const l = base();
    const [q] = photoDoubts(l, { hints: [{ kind: "addon", group: "g", choice: "Molho verde" }] }).questions;
    expect(q.text.replace(/\u00a0/g, " ")).toBe("“Molho verde” R$ 3,00 é adicional ou se vende sozinho?");
    expect(q.answers.map((a) => a.label)).toEqual(["É adicional", "Vende sozinho"]);
    const sold = applyEffect(l, q.answers[1].effect);
    expect(sold.items.at(-1)).toMatchObject({ name: "Molho verde", price: "3,00" });
    expect(sold.groups[0].choices.map((c) => c.name)).toEqual(["Bacon"]);
    expect(applyEffect(l, q.answers[0].effect).items).toHaveLength(4);
  });

  it("sem a conferência da IA, a seção Adicionais que virou produto ainda vira uma pergunta só", () => {
    const l = base();
    l.groups = [];
    l.items = [...l.items.map((r) => ({ ...r, groups: undefined })), row("x", "Adicional bacon", "4,00", "Adicionais"), row("y", "Adicional ovo", "2,00", "Adicionais")];
    const { questions } = photoDoubts(l);
    expect(questions).toHaveLength(1);
    expect(questions[0].text).toBe("Os 2 itens de “Adicionais” são adicionais ou se vendem sozinhos?");
    const r = applyEffect(l, questions[0].answers[0].effect);
    expect(r.items.map((x) => x.key)).toEqual(["a", "b", "c", "d"]);
    expect(r.groups[0]).toMatchObject({ name: "Adicionais", choices: [{ name: "Bacon", price: "4,00" }, { name: "Ovo", price: "2,00" }] });
    expect(r.items.map((x) => Boolean(x.groups))).toEqual([true, true, true, false]);
  });

  it("preço que falta, fora da curva, lido de dois jeitos", () => {
    const l = base();
    l.items = [1, 2, 3, 4].map((i) => row(`r${i}`, `Lanche ${i}`, `${17 + i},00`, "Lanches"));
    l.items.push(row("caro", "Lanche especial", "1890,00", "Lanches"), row("sem", "Lanche do dia", "", "Lanches"), row("dois", "Lanche duplo", "10,00", "Lanches", { alt: "12,00" }));
    l.groups = [];
    const { questions, look } = photoDoubts(l);
    expect(questions.map((q) => q.text.replace(/\u00a0/g, " "))).toEqual(["Quanto custa “Lanche do dia”?", "“Lanche especial” custa mesmo R$ 1.890,00?", "“Lanche duplo” aparece por R$ 10,00 e R$ 12,00. Qual vale?"]);
    expect(questions[0]).toMatchObject({ input: "price" });
    expect(questions[1].answers.map((a) => a.label.replace(/\u00a0/g, " "))).toEqual(["Sim", "R$ 18,90"]);
    expect(applyEffect(l, questions[1].answers[1].effect).items[4]).toMatchObject({ price: "18,90", unsure: false });
    const two = applyEffect(l, questions[2].answers[1].effect).items[6];
    expect(two.price).toBe("12,00");
    expect(two.alt).toBeUndefined();
    expect(look.map((x) => x.key)).toEqual(expect.arrayContaining(["caro", "sem", "dois"]));
  });

  it("grupo sem dono pergunta onde vale; regra em dúvida pergunta se é obrigatório", () => {
    const l = base();
    l.groups = [group("g", "Adicionais", { unsure: true }), group("s", "Sabor", { min: 1, max: 1 })];
    l.items[3].groups = ["s"];
    const { questions } = photoDoubts(l, { hints: [{ kind: "required", group: "s" }] });
    const where = questions.find((q) => q.kind === "where")!;
    expect(where.text).toBe("“Adicionais” vale para quais itens?");
    expect(where.answers.map((a) => a.label)).toEqual(["Como está (2 itens)", "Todos, menos bebidas", "Só Lanches", "Só Pastéis"]);
    expect(applyEffect(l, where.answers[0].effect)).toEqual({ items: l.items, groups: [{ ...l.groups[0], unsure: false }, l.groups[1]] });
    const all = applyEffect(l, where.answers[1].effect);
    expect(all.items.map((r) => r.groups?.includes("g") ?? false)).toEqual([true, true, true, false]);
    expect(all.groups[0].unsure).toBe(false);
    const must = questions.find((q) => q.kind === "required")!;
    expect(must.text).toBe("Escolher “Sabor” em “Suco” é obrigatório?");
    expect(applyEffect(l, must.answers[1].effect).groups[1]).toMatchObject({ min: 0 });
  });

  it("no máximo 5 perguntas; o resto fica só marcado", () => {
    const l = base();
    l.items = Array.from({ length: 12 }, (_, i) => row(`r${i}`, `Lanche ${i}`, "10,00", "Lanches", { alt: "12,00" }));
    l.groups = [];
    const r = photoDoubts(l);
    expect(r.questions).toHaveLength(5);
    expect(r.look).toHaveLength(12);
  });

  it("cardápio sem preços: uma pergunta só, e o que a pessoa já preencheu fica", () => {
    const l = base();
    l.items = [...l.items, ...Array.from({ length: 6 }, (_, i) => row(`r${i}`, `Torta ${i}`, "", "Tortas"))];
    const { questions, look } = photoDoubts(l);
    expect(questions.map((q) => q.text)).toEqual(["Estes 6 itens não têm preço na foto. São sob consulta?"]);
    expect(look).toHaveLength(6);
    const r = applyEffect(l, questions[0].answers[0].effect);
    expect(r.items.filter((x) => x.priceType === "QUOTE").map((x) => x.key)).toEqual(["r0", "r1", "r2", "r3", "r4", "r5"]);
    expect(openQuestions(r, questions)).toEqual([]);
    expect(applyEffect(l, questions[0].answers[1].effect)).toEqual(l);
    l.items = l.items.slice(0, 6);
    expect(photoDoubts(l).questions.map((q) => q.text)).toEqual(["Quanto custa “Torta 0”?", "Quanto custa “Torta 1”?"]);
  });

  it("lista de escolhas sem preço: uma pergunta para o grupo", () => {
    const l = base();
    l.groups = [group("g", "Molhos", { choices: [{ name: "Barbecue", price: "" }, { name: "Verde", price: "" }, { name: "Cheddar", price: "3,00" }] })];
    const { questions } = photoDoubts(l);
    expect(questions.map((q) => q.text)).toEqual(["Estas 2 escolhas de “Molhos” não têm preço na foto. São sem acréscimo?"]);
    const r = applyEffect(l, questions[0].answers[0].effect);
    expect(r.groups[0].choices.map((c) => c.price)).toEqual(["0,00", "0,00", "3,00"]);
    expect(openQuestions(l, questions)).toHaveLength(1);
    expect(openQuestions(r, questions)).toEqual([]);
  });

  it("grupos com a mesma dúvida são uma pergunta só, e a resposta vale para todos", () => {
    const l = base();
    l.groups = ["g", "h"].map((k, i) => group(k, ["Proteínas", "Molhos"][i], { unsure: true }));
    l.items = l.items.map((r) => (r.groups ? { ...r, groups: ["g", "h"] } : r));
    const { questions } = photoDoubts(l, { hints: [] });
    expect(questions.map((q) => q.text)).toEqual(["“Proteínas” e “Molhos” valem para quais itens?"]);
    const only = applyEffect(l, questions[0].answers[0].effect);
    expect(only.groups.map((g) => g.unsure)).toEqual([false, false]);
    const all = applyEffect(l, questions[0].answers[1].effect);
    expect(all.items.map((r) => r.groups ?? [])).toEqual([["g", "h"], ["g", "h"], ["g", "h"], []]);
    expect(all.groups.map((g) => g.unsure)).toEqual([false, false]);
  });

  it("não pergunta onde vale quando só há uma resposta e ela já está na lista", () => {
    const l: PhotoList = { items: [row("a", "X-Salada", "18,00", "Lanches", { groups: ["g"] }), row("d", "Suco", "8,00", "Bebidas")], groups: [group("g", "Adicionais", { unsure: true })] };
    expect(photoDoubts(l, { hints: [] })).toEqual({ questions: [], look: [{ key: "g", why: "Confira em quais itens vale" }] });
  });

  it("nome repetido e grupo com problema ficam marcados", () => {
    const l = base();
    l.items.push(row("z", "x-tudo", "25,00", "Outros"));
    l.groups[0].choices[0].price = "";
    const { look } = photoDoubts(l);
    expect(look).toEqual(expect.arrayContaining([{ key: "z", why: "Nome repetido" }, { key: "g", why: "Falta o preço em “Molho verde”" }]));
  });

  it("pergunta de item que já saiu da lista some, e a resposta velha não faz nada", () => {
    const l = base();
    const { questions } = photoDoubts(l, { hints: [{ kind: "addon", rows: ["c"] }] });
    expect(texts(l, { hints: [{ kind: "addon", rows: ["c"] }] })).toEqual(["“Pastel” R$ 9,00 é adicional ou se vende sozinho?"]);
    const gone = { ...l, items: l.items.filter((r) => r.key !== "c") };
    expect(openQuestions(gone, questions)).toEqual([]);
    expect(applyEffect(gone, questions[0].answers[0].effect)).toEqual(gone);
  });
});

it("resumo", () => {
  expect(photoSummary(base())).toBe("4 itens em 3 seções, 1 grupo de adicionais");
  expect(photoSummary({ items: [row("a", "Bolo", "1", "Bolos")], groups: [] })).toBe("1 item em 1 seção");
});

/* ------------------------------ achados dos testadores ------------------------------ */

const plain = (s: string) => s.replace(/\u00a0/g, " ");
const withG = (l: PhotoList, key: string) => l.items.filter((r) => r.groups?.includes(key)).map((r) => r.key);

describe("onde o adicional entra", () => {
  const menu = (): PhotoList => ({
    items: [
      row("m1", "Molho da casa", "4,00", "Molhos"), row("m2", "Maionese temperada", "4,00", "Molhos"), row("x", "X-Tudo", "25,00", "Lanches"), row("y", "X-Salada", "20,00", "Lanches"),
      row("cha", "Chá gelado", "7,00", "Bebidas"), row("lim", "Limonada", "8,00", "Diversos"), row("det", "Laranja com acerola", "14,00", "Sucos detox"), row("caip", "Caipirinha", "15,00", "Drinks"),
      row("cafe", "Café da manhã completo", "30,00", "Cafés da manhã"), row("pud", "Pudim", "9,00", "Sobremesas"),
    ],
    groups: [],
  });
  it("molho não entra em chá, limonada, detox, drink nem sobremesa", () => {
    const l = menu();
    const [q] = photoDoubts(l, { hints: [{ kind: "addon", rows: ["m1"] }, { kind: "addon", rows: ["m2"] }] }).questions;
    const r = applyEffect(l, q.answers[0].effect);
    expect(withG(r, r.groups[0].key)).toEqual(["x", "y", "cafe"]);
    // o app escolheu por conta própria: a loja confere
    expect(r.groups[0].unsure).toBe(true);
  });
  it("“Todos, menos bebidas” usa a mesma regra, e o texto diz o que ficou de fora", () => {
    const l = { ...menu(), groups: [group("g", "Adicionais", { unsure: true })] };
    const q = photoDoubts(l, { hints: [] }).questions.find((x) => x.kind === "where")!;
    const all = q.answers.find((a) => a.label.startsWith("Todos"))!;
    expect(all.label).toBe("Todos, menos bebidas e sobremesas");
    expect(withG(applyEffect(l, all.effect), "g")).toEqual(["m1", "m2", "x", "y", "cafe"]);
  });
  it("grupo que é só de bebida não oferece a comida", () => {
    const l = menu();
    l.groups = [group("g", "Turbine o suco", { unsure: true })];
    l.items = l.items.map((r) => (r.key === "det" ? { ...r, groups: ["g"] } : r));
    const q = photoDoubts(l, { hints: [] }).questions.find((x) => x.kind === "where")!;
    expect(q.answers.map((a) => a.label)).toEqual(["Só Laranja com acerola", "Todas as bebidas", "Só Sucos detox", "Só Bebidas"]);
  });
  it("grupos de mesmo nome mostram as escolhas, e a seção onde ele já está vem primeiro", () => {
    const l = base();
    l.items.push(row("p1", "Batata", "20,00", "Porções", { groups: ["h"] }), row("p2", "Mandioca", "22,00", "Porções"));
    l.groups = [group("g", "Acréscimos", { unsure: true }), group("h", "Acréscimos", { unsure: true, choices: [{ name: "Cheddar", price: "5,00" }] })];
    const w = photoDoubts(l, { hints: [] }).questions.filter((q) => q.kind === "where");
    expect(w.map((q) => q.text)).toEqual(["“Acréscimos” (Molho verde e Bacon) vale para quais itens?", "“Acréscimos” (Cheddar) vale para quais itens?"]);
    expect(w[1].answers.map((a) => a.label)).toContain("Só Porções");
  });
});

describe("adicional ou produto", () => {
  it("dúvidas soltas da mesma seção viram uma pergunta", () => {
    const l = base();
    l.items.push(row("s1", "Arroz", "6,00", "Acompanhamentos"), row("s2", "Feijão", "6,00", "Acompanhamentos"), row("s3", "Farofa", "5,00", "Acompanhamentos"), row("s4", "Purê", "8,00", "Acompanhamentos"));
    const { questions } = photoDoubts(l, { hints: ["s1", "s2", "s3"].map((k) => ({ kind: "addon" as const, rows: [k] })) });
    expect(questions.map((q) => q.text)).toEqual(["Estes 3 itens de “Acompanhamentos” são adicionais ou se vendem sozinhos?"]);
    expect(applyEffect(l, questions[0].answers[0].effect).items.at(-1)).toMatchObject({ key: "s4" });
  });
  it("foto só de adicionais também pergunta", () => {
    const l: PhotoList = { items: [row("a", "Adicional bacon", "4,00", "Adicionais"), row("b", "Adicional ovo", "2,00", "Adicionais")], groups: [] };
    const { questions, look } = photoDoubts(l);
    expect(questions.map((q) => q.text)).toEqual(["Os 2 itens de “Adicionais” são adicionais ou se vendem sozinhos?"]);
    expect(look).toHaveLength(2);
    expect(applyEffect(l, questions[0].answers[0].effect)).toMatchObject({ items: [], groups: [{ name: "Adicionais", unsure: true, choices: [{ name: "Bacon" }, { name: "Ovo" }] }] });
  });
  it("sem a conferência, seção barata de ingrediente também vira pergunta e não recebe os outros adicionais", () => {
    const l = base();
    l.groups = [];
    l.items = [...l.items.map((r) => ({ ...r, groups: undefined })), row("x", "Adicional bacon", "4,00", "Adicionais"), row("q1", "Cheddar", "3,50", "Cremes, queijos e molhos"), row("q2", "Creme de milho", "2,50", "Cremes, queijos e molhos")];
    const { questions } = photoDoubts(l);
    expect(questions.map((q) => plain(q.text))).toEqual(["“Adicional bacon” R$ 4,00 é adicional ou se vende sozinho?", "Os 2 itens de “Cremes, queijos e molhos” são adicionais ou se vendem sozinhos?"]);
    const r = applyEffect(l, questions[0].answers[0].effect);
    expect(withG(r, r.groups[0].key)).toEqual(["a", "b", "c"]);
    // a conferência viu a foto e deixou como produto: não pergunta de novo
    expect(photoDoubts(l, { hints: [] }).questions).toHaveLength(1);
  });
});

describe("preço", () => {
  const small = (price: string): PhotoList => ({ items: [row("a", "Batata com frango", "23,00", "Batatas"), row("b", "Batata com bacon", "30,00", "Batatas"), row("c", "Batata com cheddar", price, "Batatas")], groups: [] });
  it("dez vezes maior em seção pequena vira pergunta", () => {
    const { questions } = photoDoubts(small("359,00"));
    expect(questions.map((q) => plain(q.text))).toEqual(["“Batata com cheddar” custa mesmo R$ 359,00?"]);
    expect(questions[0].answers.map((a) => plain(a.label))).toEqual(["Sim", "R$ 35,90"]);
    expect(photoDoubts(small("90,00")).questions).toEqual([]);
  });
  it("item sozinho na seção compara com a comida do cardápio", () => {
    const l = base();
    l.items.push(row("d2", "Pastel doce", "11,00", "Pastéis"), row("s", "Lasanha", "289,00", "Massas"), row("w", "Vinho tinto", "250,00", "Vinhos"));
    expect(photoDoubts(l).questions.map((q) => q.about.row)).toEqual(["s"]);
  });
  it("“Sim, é um só” com preços diferentes diz qual preço fica", () => {
    const l = base();
    l.items.push(row("b2", "X-Tudo", "22,00", "Mais pedidos", { description: "Com bacon" }));
    const [q] = photoDoubts(l, { hints: [{ kind: "same", row: "b", other: "b2" }] }).questions;
    expect(q.answers.map((a) => plain(a.label))).toEqual(["Sim, por R$ 25,00", "Sim, por R$ 22,00", "São dois"]);
    const r = applyEffect(l, q.answers[1].effect);
    expect(r.items.find((x) => x.key === "b")).toMatchObject({ price: "22,00", description: "Com bacon", unsure: false });
    expect(r.items.find((x) => x.key === "b")!.alt).toBeUndefined();
    expect(r.items).toHaveLength(4);
  });
  it("linha sem nome só fica marcada: a tela pede o nome", () => {
    const l = base();
    l.items.push(row("n1", "", "10,00", "Pastéis", { unsure: true }), row("n2", "", "", "Pastéis"));
    expect(photoDoubts(l)).toEqual({ questions: [], look: [{ key: "n1", why: "Falta o nome" }, { key: "n2", why: "Falta o nome" }] });
  });
});

describe("mais de 20 sabores obrigatórios", () => {
  const flavors = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ name: `Sabor ${from + i}`, price: from + i === 1 ? "5,00" : "0,00" }));
  const pizza = (groups: PhotoGroup[]): PhotoList => ({ items: [row("z", "Refrigerante lata", "6,00", "Bebidas"), row("p", "Pizza grande", "50,00", "Pizzas", { groups: [...groups.map((g) => g.key), "b"] })], groups: [...groups, group("b", "Bordas", { max: 1 })] });
  it.each([
    ["um grupo só", [group("s", "Sabor", { min: 1, max: 1, choices: flavors(1, 22) })]],
    ["divididos em dois", [group("s", "Sabor", { min: 1, max: 1, choices: flavors(1, 20) }), group("s2", "Sabor 2", { min: 1, max: 1, choices: flavors(21, 2) })]],
  ])("%s: oferece um item por sabor", (_, groups) => {
    const l = pizza(groups);
    const q = photoDoubts(l, { hints: [] }).questions.find((x) => x.kind === "required")!;
    expect(q.answers[0].label).toBe("Sim, criar 22 itens");
    const r = applyEffect(l, q.answers[0].effect);
    expect(r.items).toHaveLength(23);
    expect(r.items[1]).toMatchObject({ name: "Pizza grande Sabor 1", price: "55,00", section: "Pizzas", groups: ["b"] });
    expect(r.items[2]).toMatchObject({ name: "Pizza grande Sabor 2", price: "50,00" });
    expect(new Set(r.items.map((x) => x.key)).size).toBe(23);
    expect(r.groups.map((g) => g.key)).toEqual(["b"]);
    expect(openQuestions(r, [q])).toEqual([]);
  });
  it("duas escolhas obrigatórias de verdade não perguntam", () => {
    const l = pizza([group("s", "Carne", { min: 1, max: 1 }), group("s2", "Ponto", { min: 1, max: 1, choices: flavors(1, 3) })]);
    expect(photoDoubts(l, { hints: [] }).questions).toEqual([]);
  });
});

describe("adicional que a loja já tem", () => {
  const shop = { groups: [{ name: "Molhos", choices: [{ name: "Molho da casa", price: 400 }, { name: "Maionese temperada", price: 400 }, { name: "Coca-Cola lata", price: 600 }] }], products: ["Coca-Cola lata"] };
  it("volta como produto na leitura nova: pergunta, e continuar tira da lista", () => {
    const l = base();
    l.items.push(row("m1", "Molho da casa", "4,00", "Molhos"), row("m2", "Adicional maionese temperada", "4,00", "Molhos"), row("k", "Coca-Cola lata", "6,00", "Bebidas"));
    const [q, ...rest] = shopDoubts(l, shop);
    expect(rest).toEqual([]);
    expect(q).toMatchObject({ kind: "addon", text: "Estes 2 itens já são adicionais em “Molhos”. Deixar assim?" });
    expect(q.answers.map((a) => a.label)).toEqual(["Continuam adicionais", "Vendem sozinhos"]);
    const r = applyEffect(l, q.answers[0].effect);
    expect(r.items.map((x) => x.key)).toEqual(["a", "b", "c", "d", "k"]);
    expect(r.groups).toEqual(l.groups);
    expect(applyEffect(l, q.answers[1].effect).items).toHaveLength(7);
  });
  it("preço diferente ou produto que a loja também vende: não pergunta", () => {
    const l = base();
    l.items.push(row("m1", "Molho da casa", "18,00", "Molhos"));
    expect(shopDoubts(l, shop)).toEqual([]);
  });
});
