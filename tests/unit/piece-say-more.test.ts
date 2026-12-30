/** Frases do dia a dia que já deram leitura errada: desconto em reais, parcela, hora, nome de cliente, pergunta e busca. */
import { describe, expect, it } from "vitest";
import type { PieceRow } from "@/components/painel/pieces/list";
import { fromAi, moveText, readSay, whyNot, worthAsking } from "@/lib/piece-agent/say";
import { forAi } from "@/lib/piece-agent/say-private";

const brl = (n: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
type Over = { price?: number; promo?: number; grid?: Record<string, number | Record<string, number>>; stock?: number; ask?: string[]; section?: string };
/** `grid`: { M: 2 } por tamanho, ou { Preto: { M: 2 } } por cor e tamanho */
function piece(id: string, name: string, o: Over = {}): PieceRow {
  const v = Object.entries(o.grid ?? {}).flatMap(([a, b]) => (typeof b === "number" ? [{ s: a, c: "", q: b }] : Object.entries(b).map(([s, q]) => ({ s, c: a, q }))));
  const named = (list: string[]) => [...new Set(list.filter(Boolean))].map((x) => ({ id: x, name: x }));
  const price = o.price ?? 100;
  const stock = o.grid ? v.reduce((n, x) => n + x.q, 0) : (o.stock ?? null);
  return {
    id, name, section: o.section ?? "", tags: "", imageUrl: null, emoji: "", price: brl(o.promo ?? price), old: o.promo ? brl(price) : null, available: true, stock,
    kind: o.grid ? "grid" : stock === null ? "ask" : "single", sizes: named(o.ask ?? v.map((x) => x.s)), colors: named(v.map((x) => x.c)), v,
  };
}
const LIST = [
  piece("preta", "Blusa preta", { price: 80, grid: { P: 3, M: 5, G: 3 } }),
  piece("branca", "Blusa branca", { price: 80, grid: { P: 3, M: 5, G: 3 } }),
  piece("regata", "Regata canelada", { price: 40, grid: { Preto: { P: 3, M: 3 }, Branco: { P: 3, M: 3 }, Rosa: { P: 3, M: 3 } } }),
  piece("midi", "Vestido midi", { price: 200, grid: { P: 2, M: 2 } }),
  piece("floral", "Vestido floral", { price: 159.9, promo: 129.9, grid: { P: 2, M: 2 } }),
  piece("calca", "Calça jeans", { price: 150, grid: { 38: 5, 40: 5, 42: 5 } }),
  piece("saia", "Saia jeans", { price: 90, grid: { P: 2, M: 2 } }),
  piece("conjunto", "Conjunto saia e blusa", { price: 180, grid: { P: 2, M: 2 } }),
  piece("bolsa", "Bolsa caramelo", { price: 120, stock: 6 }),
  piece("cinto", "Cinto", { price: 29.9, stock: 12 }),
  piece("casaco", "Casaco de lã", { ask: ["P", "M"] }),
];
const KIDS = [
  piece("dino", "Conjunto dinossauro", { grid: { 2: 3, 4: 3, 6: 3, 8: 3 } }),
  piece("tenis", "Tênis infantil", { grid: { 26: 3, 27: 3, 28: 3 } }),
  piece("time", "Camiseta time azul", { grid: { 4: 9, 6: 9 } }),
  piece("social", "Camisa social", { grid: { 2: 5, 3: 5, 4: 5 } }),
];
const k = (s: string, c = "") => ({ s, c });
const sell = (id: string, key: string | [string, string] | null, qty = 1) => ({ do: "sell", id, key: key === null ? null : typeof key === "string" ? k(key) : k(...key), qty });
const add = (id: string, key: string | null, qty: number) => ({ do: "add", id, key: key === null ? null : k(key), qty });
const price = (id: string, reais: number) => ({ do: "price", id, price: Math.round(reais * 100) });
const promo = (id: string, reais: number | null) => ({ do: "promo", id, promo: reais === null ? null : Math.round(reais * 100) });
const closed = (...moves: object[]) => ({ kind: "moves", moves, doubts: [] });
const say = (text: string, list = LIST) => readSay(text, list);
const why = (text: string, list = LIST) => whyNot(text, list).map((l) => l.text.replace(/\u00a0/g, " "));

describe("desconto em reais é diferença, e não o preço final", () => {
  it.each<[string, object]>([
    ["10 reais de desconto na bolsa", promo("bolsa", 110)],
    ["dá 20 reais de desconto no vestido midi", promo("midi", 180)],
    ["vestido midi com desconto de 20 reais", promo("midi", 180)],
    ["vestido midi com 20 reais de desconto", promo("midi", 180)],
    ["desconto de R$ 20 no vestido midi", promo("midi", 180)],
    ["bolsa 20 reais mais barata", promo("bolsa", 100)],
    ["bolsa 20 reais a menos", promo("bolsa", 100)],
    ["20 reais off na bolsa", promo("bolsa", 100)],
    ["abaixa o vestido midi em 20 reais", price("midi", 180)],
    ["aumenta o vestido midi em 20 reais", price("midi", 220)],
    // o preço final foi dito
    ["vestido midi com desconto por 150", promo("midi", 150)],
    ["bolsa em promoção por 99,90", promo("bolsa", 99.9)],
    ["bolsa com desconto de 10%", promo("bolsa", 107.9)],
  ])("%s", (text, move) => expect(say(text)).toEqual(closed(move)));
  it("sem saber se é o desconto ou o preço, não fecha", () => {
    for (const text of ["promoção de 20 reais no vestido midi", "vestido midi com desconto 20 reais", "vestido midi com desconto de 20", "20 de desconto na bolsa", "abaixa a bolsa em 20", "150 reais de desconto na bolsa", "119 reais de desconto na bolsa", "abaixa 20 reais na bolsa", "10 reais de desconto na blusa preta M"])
      expect(say(text).kind, text).toBe("unclear");
    expect(why("20 de desconto na bolsa")).toEqual(["Diga o preço com o desconto."]);
    // já tem promoção: 10 reais a menos de qual preço?
    expect(why("10 reais de desconto no vestido floral")).toEqual(["Vestido floral já está em promoção. Diga o preço novo."]);
    expect(why("5% de desconto no vestido floral")).toEqual(["Vestido floral já está em promoção por R$ 129,90, menos que isso."]);
  });
  it("venda com desconto continua sendo só a venda", () => {
    expect(say("vendi a bolsa com 10 reais de desconto")).toEqual(closed(sell("bolsa", null)));
    expect(say("vendi a bolsa com desconto por 100")).toEqual(closed(sell("bolsa", null)));
  });
  it("a IA também não troca o desconto pelo preço", () => {
    const ai = (text: string, action: string, value: string) => fromAi({ understood: true, changes: [{ action, pieces: [9], size: "", color: "", qty: 1, price: value, percent: 0 }] }, text, LIST).kind;
    for (const text of ["faz a bolsa 20 reais mais barata", "20 reais de desconto na bolsinha", "bolsa 20 reais a menos", "baixa a bolsa em 20 reais", "bolsa com desconto de 20"]) for (const act of ["promo", "price"]) expect(ai(text, act, "20"), text).toBe("unclear");
    expect(ai("faz a bolsa por 100 reais", "promo", "100")).toBe("moves");
    expect(ai("faz a bolsa por 5", "price", "5")).toBe("unclear");
  });
});

describe("pergunta, negação e lembrete não são venda", () => {
  it.each(["quem comprou a bolsa", "quem levou a bolsa", "qual cliente levou a blusa preta m", "quando a ana levou o cinto", "queria saber quem comprou o cinto", "se a maria levou a bolsa", "ver se vendeu a bolsa", "que dia chegou a bolsa", "o que chegou hoje", "o que vendeu hoje", "o que mais vende", "oq vendeu ontem", "vendas de ontem", "bolsa mais barata que 100 reais", "blusa mais barata"])("busca: %s", (text) => expect(say(text)).toEqual({ kind: "search" }));
  it.each(["ninguém levou a bolsa", "nenhuma cliente levou a bolsa", "maria quase levou a bolsa", "acho que a maria levou a bolsa", "a cliente que levou a bolsa", "a bolsa que vendi ontem", "já chegou a bolsa", "já vendeu a bolsa", "bolsa vendida"])("não fecha: %s", (text) => expect(say(text).kind).toBe("unclear"));
  it("quem comprou, dito antes, continua fora da peça", () => {
    expect(say("a maria levou a bolsa")).toEqual(closed(sell("bolsa", null)));
    expect(say("a cliente comprou 2 cintos")).toEqual(closed(sell("cinto", null, 2)));
    expect(say("já vendi a bolsa")).toEqual(closed(sell("bolsa", null)));
  });
  it("sem nenhuma palavra das peças, não pergunta à IA", () => {
    for (const text of ["chegou coleção nova", "chegou hoje", "vendi", "vendas de ontem", "ninguém levou a bolsa", "reservei a pretinha M", "troquei a pretinha P"]) expect(worthAsking(text, LIST), text).toBe(false);
    for (const text of ["vendi a pretinha M", "chegou a pretinha M e a branquinha P"]) expect(worthAsking(text, LIST), text).toBe(true);
  });
});

describe("procurar pelo preço continua busca", () => {
  it.each(["bolsa de 100 reais", "bolsas de 100 reais", "bolsa de R$ 100", "bolsa caramelo de 100,00", "blusa preta de 50 reais", "vestido de 200 reais", "blusa de 50 a 100 reais", "bolsa de 100 reais em promoção"])("%s", (text) => expect(say(text)).toEqual({ kind: "search" }));
  it("com o preço dito como preço, muda", () => {
    expect(say("o preço da bolsa é de 100 reais")).toEqual(closed(price("bolsa", 100)));
    expect(say("bolsa de 120 por 100 reais")).toEqual(closed(promo("bolsa", 100)));
    expect(say("bolsa a 100 reais").kind).toBe("unclear");
  });
});

describe("quantidade e vários tamanhos", () => {
  it.each<[string, object[]]>([
    ["vendi 2 calças jeans 38 e 40", [sell("calca", "38"), sell("calca", "40")]],
    ["vendi 3 calças jeans 38, 40 e 42", [sell("calca", "38"), sell("calca", "40"), sell("calca", "42")]],
    ["vendi 2 blusas pretas P e M", [sell("preta", "P"), sell("preta", "M")]],
    ["vendi 2 blusas pretas tamanho m e g", [sell("preta", "M"), sell("preta", "G")]],
    ["vendi 2 regata canelada m preta e branca", [sell("regata", ["M", "Preto"]), sell("regata", ["M", "Branco"])]],
    // cada pedaço disse a sua
    ["vendi 2 blusas pretas M e 1 G", [sell("preta", "M", 2), sell("preta", "G")]],
    ["vendi 2 blusas pretas M e uma branca P", [sell("preta", "M", 2), sell("branca", "P")]],
    ["vendi 2 blusas pretas uma m e uma g", [sell("preta", "M"), sell("preta", "G")]],
  ])("%s", (text, moves) => expect(say(text)).toEqual(closed(...moves)));
  it("a conta não bate: pergunta, e não manda para a IA", () => {
    for (const text of ["vendi 3 calças jeans 38 e 40", "vendi 4 blusas pretas P e M"]) {
      expect(say(text), text).toEqual({ kind: "unclear" });
      expect(why(text), text).toEqual(["Diga quantas de cada tamanho."]);
    }
    const c = (size: string, qty: number) => ({ action: "sell", pieces: [6], size, color: "", qty, price: "", percent: 0 });
    expect(fromAi({ understood: true, changes: [c("38", 3), c("40", 3)] }, "sairam 3 calças 38 e 40", LIST).kind).toBe("unclear");
  });
  it.each<[string, object[]]>([
    ["vendi conjunto dinossauro 4 e 6", [sell("dino", "4"), sell("dino", "6")]],
    ["vendi conjunto dinossauro tamanho 4 e 6", [sell("dino", "4"), sell("dino", "6")]],
    ["vendi conjunto dinossauro 4, 6 e 8", [sell("dino", "4"), sell("dino", "6"), sell("dino", "8")]],
    ["vendi 2 conjuntos dinossauro 4 e 6", [sell("dino", "4"), sell("dino", "6")]],
    ["vendi tenis infantil 26 e 27", [sell("tenis", "26"), sell("tenis", "27")]],
    ["vendi camisa social 3 e 4", [sell("social", "3"), sell("social", "4")]],
    ["vendi conjunto dinossauro 4 e 2 camisas sociais 3", [sell("dino", "4"), sell("social", "3", 2)]],
  ])("infantil: %s", (text, moves) => expect(say(text, KIDS)).toEqual(closed(...moves)));
  it("chegou dois tamanhos sem dizer quantas", () => expect(why("chegou 4 e 6 da camiseta time azul", KIDS)).toEqual(["Diga quantas chegaram."]));
  it("o número do kit não é quantidade", () => {
    const shop = [piece("kit5", "Kit 5 meias", { stock: 8 }), piece("bone", "Boné", { stock: 5 })];
    expect(say("vendi 5 meias", shop)).toEqual(closed(sell("kit5", null)));
    expect(say("vendi 2 kit 5 meias", shop)).toEqual(closed(sell("kit5", null, 2)));
    expect(say("vendi 2 kits de meia", shop)).toEqual(closed(sell("kit5", null, 2)));
    expect(why("vendi 10 meias", shop)).toEqual(["Kit 5 meias: diga quantos kits."]);
  });
  it("conjunto com as peças em outra ordem", () => {
    for (const text of ["vendi conjunto blusa e saia m", "vendi o conjunto de blusa e saia m", "vendi conjunto saia + blusa m", "vendi conjunto blusa mais saia m", "vendi conjunto saia e blusa m"]) expect(say(text), text).toEqual(closed(sell("conjunto", "M")));
    expect(say("vendi a blusa preta m e a saia jeans m")).toEqual(closed(sell("preta", "M"), sell("saia", "M")));
  });
});

describe("parcela, hora e quem comprou não são quantidade", () => {
  it.each<[string, object[]]>([
    ["vendi blusa preta m 3x no cartão", [sell("preta", "M")]],
    ["vendi bolsa 2x no credito", [sell("bolsa", null)]],
    ["vendi blusa preta m 3 vezes no cartao", [sell("preta", "M")]],
    ["vendi bolsa duas vezes no cartão", [sell("bolsa", null)]],
    ["vendi bolsa em 2", [sell("bolsa", null)]],
    ["vendi bolsa em 3x sem juros", [sell("bolsa", null)]],
    ["vendi bolsa 3x de 40 reais", [sell("bolsa", null)]],
    ["vendi bolsa parcelada em 3 vezes", [sell("bolsa", null)]],
    ["vendi bolsa no cartão 3x", [sell("bolsa", null)]],
    // aqui é quantidade
    ["vendi 2x blusa preta m no cartão", [sell("preta", "M", 2)]],
    ["vendi blusa preta m 2x", [sell("preta", "M", 2)]],
    ["vendi 2 cintos no cartão", [sell("cinto", null, 2)]],
    ["vendi cinto às 10", [sell("cinto", null)]],
    ["vendi bolsa hoje as 3", [sell("bolsa", null)]],
    ["vendi cinto as 2 da tarde", [sell("cinto", null)]],
    ["vendi cinto hoje 15h", [sell("cinto", null)]],
    ["vendi cinto 15:30", [sell("cinto", null)]],
    ["vendi cinto pra cliente 2", [sell("cinto", null)]],
    ["vendi pra cliente 2 cintos", [sell("cinto", null, 2)]],
    ["vendi as 3 blusas pretas m", [sell("preta", "M", 3)]],
  ])("%s", (text, moves) => expect(say(text)).toEqual(closed(...moves)));
  it("número solto que não dá para saber", () => {
    for (const text of ["vendi cinto de 5", "vendi 3 vezes a bolsa"]) expect(say(text).kind, text).toBe("unclear");
  });
  it.each(["p minha cliente", "p ela", "p uma cliente", "p a cliente", "p moça", "p cliente", "p maria", "pra Rosa", "p/ Rosa", "pra dona Branca", "pra Ana e Bia", "pra Joana da Silva"])("vendi blusa preta m %s", (who) => expect(say(`vendi blusa preta m ${who}`)).toEqual(closed(sell("preta", "M"))));
  it("P continua tamanho quando é tamanho", () => {
    expect(say("vendi blusa preta m p")).toEqual(closed(sell("preta", "M"), sell("preta", "P")));
    expect(say("vendi blusa preta p ontem")).toEqual(closed(sell("preta", "P")));
  });
  it("o nome da cliente não vira cor nem peça", () => {
    for (const who of ["pra Rosa", "pra dona Rosa", "pra Rosa por 35", "pra Bianca", "pra Ana Rosa"]) expect(say(`vendi regata canelada m ${who}`), who).toMatchObject({ kind: "moves", moves: [], doubts: [{ ask: "key", id: "regata" }] });
    expect(say("vendi a blusa m pra dona Branca")).toMatchObject({ moves: [], doubts: [{ ask: "piece", ids: ["preta", "branca"] }] });
    expect(say("vendi pra Rosa a regata canelada preta m")).toEqual(closed(sell("regata", ["M", "Preto"])));
    expect(say("vendi para a cliente a blusa preta M")).toEqual(closed(sell("preta", "M")));
    expect(say("vendi uma blusa preta m pra Maria", [...LIST, piece("maria", "Conjunto Maria", { grid: { M: 1 } })])).toEqual(closed(sell("preta", "M")));
  });
});

describe("preço que não combina com a peça", () => {
  it("número baixo demais, sem dizer que são reais", () => {
    for (const text of ["bolsa ficou 2", "muda a bolsa para 5", "baixa a bolsa pra 2", "bolsa agora é 12"]) expect(say(text), text).toEqual({ kind: "unclear" });
    expect(why("bolsa ficou 2")).toEqual(["Se 2 é o preço, escreva 2 reais."]);
    expect(say("bolsa por 100")).toEqual(closed(price("bolsa", 100)));
    expect(say("bolsa ficou 99")).toEqual(closed(price("bolsa", 99)));
    expect(say("cinto por 5 reais")).toEqual(closed(price("cinto", 5)));
  });
  it("subir o preço de peça em promoção sobe o que o cliente paga", () => {
    expect(say("sobe o vestido floral pra 145")).toEqual(closed(promo("floral", 145)));
    expect(say("aumenta o vestido floral para 170")).toEqual(closed(price("floral", 170), promo("floral", null)));
    expect(say("aumenta o vestido floral para 159,90")).toEqual(closed(promo("floral", null)));
    expect(say("abaixa o vestido floral para 145").kind).toBe("unclear");
    expect(say("abaixa o vestido floral para 110")).toEqual(closed(price("floral", 110)));
    expect(why("vestido floral agora custa 145")).toEqual(["Vestido floral está em promoção por R$ 129,90. Diga o preço da promoção ou tire a promoção antes."]);
  });
});

describe("jeitos comuns de dizer que vendeu", () => {
  it.each<[string, object[]]>([
    ["baixei 1 blusa preta m", [sell("preta", "M")]],
    ["baixar blusa preta m", [sell("preta", "M")]],
    ["baixar 1 bolsa do estoque", [sell("bolsa", null)]],
    ["baixei a bolsa para 100", [price("bolsa", 100)]],
    ["blusa branca m vendida", [sell("branca", "M")]],
    ["vendida blusa branca m", [sell("branca", "M")]],
    ["2 calça jeans 38 vendida", [sell("calca", "38", 2)]],
    ["vendi a blusa branca m fiado pra Joana", [sell("branca", "M")]],
    ["vendi vestido midi m 120 reais", [sell("midi", "M")]],
    ["vendi vestido midi m 120 reais no pix", [sell("midi", "M")]],
    ["menos 1 blusa branca m", [sell("branca", "M")]],
  ])("%s", (text, moves) => expect(say(text)).toEqual(closed(...moves)));
  it("tamanho duplo: um dos dois números basta", () => {
    const shop = [piece("chinelo", "Chinelo", { grid: { "37/38": 2, "39/40": 2 } })];
    expect(say("vendi chinelo 40", shop)).toEqual(closed(sell("chinelo", "39/40")));
    expect(say("vendi chinelo 39/40", shop)).toEqual(closed(sell("chinelo", "39/40")));
  });
  it("continua busca", () => {
    for (const text of ["vendidas", "blusas vendidas", "menos de 100 reais"]) expect(say(text), text).toEqual({ kind: "search" });
  });
  it("só pede o valor quando a frase fala de preço", () => {
    expect(why("baixei a bolsa")).toEqual(["Diga quantas saíram ou o preço novo."]);
    expect(why("muda foto da blusa preta")).toEqual([]);
    expect(why("mudar tamanho da blusa preta")).toEqual([]);
    expect(why("muda o preço da blusa preta")).toEqual(["Diga o valor."]);
  });
});

describe("textos", () => {
  const p = (id: string) => LIST.find((x) => x.id === id)!;
  it("uma e várias", () => {
    expect(moveText(add("bolsa", null, 1) as never, p("bolsa")).title).toBe("Chegou 1");
    expect(moveText(add("bolsa", null, 3) as never, p("bolsa")).title).toBe("Chegaram 3");
  });
  it("o que ficou de fora se lê sozinho", () => expect(why("vendi a blusa preta M e o casaco de lã P")).toEqual(["Casaco de lã: falta dizer quantas você tem."]));
});

describe("o que sai para a IA", () => {
  const out = (text: string) => forAi(text, LIST);
  it("sem nome, telefone, documento, e-mail nem endereço", () => {
    for (const text of [
      "vendi fiado pra Fulana de Tal a pretinha M", "a Fulana levou a pretinha M", "vendi a pretinha M para dona Fulana 18 90000-0000", "vendi a pretinha M p/ fulana@teste.vitraa", "vendi a pretinha M cpf 000.000.000-00 fulana", "vendi a pretinha M p fulana",
      "vendi a pretinha M entregar na rua das Fulanas 10, centro", "vendi a pretinha M da Fulana", "vendi a pretinha M fulana (18) 9 0000 0000", "vendi a pretinha M FULANA +55 18 900000000", "vendi a pretinha M pra Rosa Fulana de Tal", "Rosa fulana levou a pretinha M",
    ]) {
      const sent = out(text);
      expect(sent, text).toMatch(/pretinha M/);
      expect(sent, text).not.toMatch(/fulan|tal\b|rosa|0{3}|@|rua|centro/i);
    }
  });
  it("o que serve para entender continua", () => {
    expect(out("vendi pretinha básica nova M")).toBe("vendi pretinha básica nova M");
    expect(out("chegaram 3 branquinhas P por 59,90")).toBe("chegaram 3 branquinhas P por 59,90");
  });
  it("palavra desconhecida vira uma marca, e a peça volta como pergunta", () => {
    const sent = out("levaram a blusa zebrada M")!;
    expect(sent).toBe("levaram a blusa [desconhecida] M");
    const c = { action: "sell", pieces: [1], size: "M", color: "", qty: 1, price: "", percent: 0 };
    expect(fromAi({ understood: true, changes: [c] }, sent, LIST)).toMatchObject({ moves: [], doubts: [{ ask: "piece", ids: ["preta"] }] });
  });
  it("sem a peça na frase, não manda", () => {
    for (const text of ["vendi para Fulana", "Fulana levou 2", "vendi a M da Fulana"]) expect(out(text), text).toBeNull();
  });
});

describe("a IA só mexe no que a frase citou", () => {
  const TEXT = "a moça ficou com a pretinha M";
  const c = (action: string, piece: number, more: object = {}) => ({ action, pieces: [piece], size: "", color: "", qty: 1, price: "", percent: 0, ...more });
  const ai = (text: string, ...changes: object[]) => fromAi({ understood: true, changes }, text, LIST);
  const ok = c("sell", 1, { size: "M" });
  it("ação ou peça a mais derruba a leitura", () => {
    expect(ai(TEXT, ok)).toEqual(closed(sell("preta", "M")));
    for (const extra of [c("sell_all", 10), c("end_promo", 5), c("hide", 10), c("sell", 10)]) expect(ai(TEXT, ok, extra), extra.action).toEqual({ kind: "unclear" });
  });
  it("tirar, zerar, voltar e acabar a promoção precisam estar na frase", () => {
    for (const act of ["hide", "show", "sell_all", "end_promo"]) expect(ai("a moça quer o cinto", c(act, 10)), act).toEqual({ kind: "unclear" });
    expect(ai("some com o cinto", c("hide", 10)).kind).toBe("moves");
    expect(ai("zerou o cintinho", c("sell_all", 10)).kind).toBe("moves");
  });
  it("vendeu não vira chegou", () => expect(ai("vendi o cintinho", c("add", 10))).toEqual({ kind: "unclear" }));
  it("uma peça que a frase não citou vira pergunta", () => expect(ai(TEXT, c("sell", 10))).toMatchObject({ moves: [], doubts: [{ ask: "piece", ids: ["cinto"] }] }));
});

describe("\"2x\" no fim da venda", () => {
  it.each(["vendi a blusa preta M 2x", "vendi a blusa preta M p/ Rosa 2x", "vendi blusa preta M pra Ana 3x", "vendi a bolsa pra Ana 2x"])("%s: pode ser parcela, não muda nada sozinho", (text) => {
    expect(readSay(text, LIST).kind).not.toBe("moves");
  });
  it.each([["vendi 2x blusa preta M", 2], ["vendi blusa preta M 2x", 2], ["vendi pra Ana 2x blusa preta M", 2]])("%s: são unidades", (text, qty) => {
    expect(readSay(text, LIST)).toMatchObject({ kind: "moves", moves: [{ do: "sell", id: "preta", qty }], doubts: [] });
  });
});

describe("o que vem depois do nome de quem comprou", () => {
  it.each<[string, PieceRow[], object[]]>([
    ["vendi uma blusa preta M pra Joana e uma branca P pra Ana", LIST, [sell("preta", "M"), sell("branca", "P")]],
    ["vendi um cinto pra Joana e uma bolsa pra Ana", LIST, [sell("cinto", null), sell("bolsa", null)]],
    ["vendi blusa preta P pra Joana e uma M pra Ana", LIST, [sell("preta", "P"), sell("preta", "M")]],
    ["vendi pra Joana e Ana a blusa preta M", LIST, [sell("preta", "M")]],
    // a idade é da criança: o tamanho já foi dito
    ["vendi conjunto dinossauro 4 pra menina de 8 anos", KIDS, [sell("dino", "4")]],
    ["vendi conjunto dinossauro 4 pra Joana 8 anos", KIDS, [sell("dino", "4")]],
    ["vendi calça 38 pra Joana 40 anos", LIST, [sell("calca", "38")]],
    ["vendi pra menina de 8 anos um conjunto dinossauro 4", KIDS, [sell("dino", "4")]],
    ["vendi bolsa pra menina de 8 anos", LIST, [sell("bolsa", null)]],
    ["vendi conjunto dinossauro 4 e outro 6 pra Joana", KIDS, []],
  ])("%s", (text, list, moves) => expect(say(text, list)).toEqual(moves.length ? closed(...moves) : { kind: "unclear" }));
  it("a idade sem o tamanho antes não vira quantidade", () => {
    for (const text of ["vendi conjunto dinossauro pra menina de 8 anos", "vendi conjunto dinossauro pra Joana de 8 anos"]) expect(say(text, KIDS), text).toEqual(closed(sell("dino", "8")));
  });
  it("a inicial do sobrenome não é mais uma peça", () => {
    for (const text of ["vendi blusa preta P pra Joana G", "vendi blusa preta M pra Joana G."]) expect(say(text), text).toEqual({ kind: "unclear" });
    expect(say("vendi blusinha preta P pra Joana G")).toEqual({ kind: "unclear" });
    expect(say("vendi blusa preta pra Joana P")).toEqual(closed(sell("preta", "P")));
  });
  it("\"P vendido\": é o tamanho, e não \"para vendido\"", () => {
    for (const text of ["vestido midi P vendido", "vestido midi p vendido", "vestido midi P foi vendido"]) expect(say(text), text).toEqual(closed(sell("midi", "P")));
  });
  it("levou para provar ainda não é venda", () => {
    for (const text of ["maria levou a bolsa pra provar", "levou a bolsa para experimentar", "maria levou a bolsa pra ver"]) expect(say(text).kind, text).toBe("unclear");
  });
});

describe("valor sem dizer se é o preço ou a diferença", () => {
  it.each(["abaixa o preço da bolsa 20 reais", "baixa o preço 20 reais da bolsa", "sobe o preço da bolsa 20 reais", "tira 20 reais da bolsa"])("%s", (text) => {
    expect(say(text)).toEqual({ kind: "unclear" });
    expect(why(text)).toHaveLength(1);
  });
  it("com o preço dito, continua fechando", () => {
    expect(say("abaixa o preço da bolsa para 100 reais")).toEqual(closed(price("bolsa", 100)));
    expect(say("abaixa o preço da bolsa pra R$ 100")).toEqual(closed(price("bolsa", 100)));
    expect(say("muda o preço da bolsa 100 reais")).toEqual(closed(price("bolsa", 100)));
  });
  it("\"baixa 10 na bolsa\" não vende dez", () => {
    expect(say("baixa 10 na bolsa")).toEqual({ kind: "unclear" });
    expect(say("baixa 2 na blusa preta M")).toEqual(closed(sell("preta", "M", 2)));
    expect(say("baixa 10 cintos")).toEqual(closed(sell("cinto", null, 10)));
  });
  it("o número do kit não é o desconto", () => {
    const shop = [piece("kit", "Kit 3 meias", { price: 30, stock: 9 })];
    expect(say("kit 3 meias com 10 reais de desconto", shop)).toEqual(closed(promo("kit", 20)));
    expect(say("kit 3 meias com 10% de desconto", shop).kind).toBe("moves");
    expect(say("kit 3 meias em promoção por 25", shop)).toEqual(closed(promo("kit", 25)));
  });
  it("a IA também não põe a diferença no lugar do preço", () => {
    const ai = (text: string, action: string, value: string) => fromAi({ understood: true, changes: [{ action, pieces: [9], size: "", color: "", qty: 0, price: value, percent: 0 }] }, text, LIST);
    for (const text of ["bolsa - 20 reais", "tira 20 reais da bolsinha", "bolsinha 20 reais"]) for (const act of ["price", "promo"]) expect(ai(text, act, "20"), text).toEqual({ kind: "unclear" });
    expect(ai("bolsinha agora sai por 20 reais", "price", "20")).toEqual(closed(price("bolsa", 20)));
    expect(ai("bolsinha 99,90", "price", "99,90")).toEqual(closed(price("bolsa", 99.9)));
  });
  it("na venda, o que o cliente pagou não atrapalha a leitura", () =>
    expect(fromAi({ understood: true, changes: [{ action: "sell", pieces: [1], size: "M", color: "", qty: 1, price: "", percent: 0 }] }, "a moça ficou com a pretinha M por 25", LIST)).toEqual(closed(sell("preta", "M"))));
});

describe("a frase cortada ainda diz a peça", () => {
  it.each([
    ["a moça levou a pretinha e pagou 50", "a moça levou a pretinha e pagou 50"],
    ["ela gostou da pretinha e levou", "ela gostou da pretinha e levou"],
    ["a pretinha ficou com a Fulana", "a pretinha ficou com a [desconhecida]"],
    ["vendi a pretinha M para a Fulana e a branquinha P para Sicrana", "vendi a pretinha M para a [cliente] e a branquinha P para [cliente]"],
    ["Rosa e Fulana levaram a pretinha", "[cliente] e [cliente] levaram a pretinha"],
    ["acho que saiu a bolsinha", "acho que saiu a bolsinha"],
    ["o vestidinho midi ficou com a Fulana", "o vestidinho midi ficou com a [desconhecida]"],
    ["vestido midi P vendido ontem", "vestido midi P vendido ontem"],
  ])("%s", (text, sent) => expect(forAi(text, LIST)).toBe(sent));
});
