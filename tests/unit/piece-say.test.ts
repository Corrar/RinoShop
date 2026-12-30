/** O que a lojista digita na busca de "Peças": vira pedido, pergunta ou continua só busca. */
import { describe, expect, it } from "vitest";
import type { PieceRow } from "@/components/painel/pieces/list";
import { moveText, readSay, settle, whyNot } from "@/lib/piece-agent/say";
import { MAX_MOVES, type Said } from "@/lib/piece-agent/types";

const brl = (n: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
/** `grid`: "P1 M2" por tamanho; com cores, "Preto:P1 M2; Branco:M1" */
function piece(id: string, name: string, section: string, o: { grid?: string; stock?: number; kind?: PieceRow["kind"]; sizes?: string[]; colors?: string[]; price?: number; promo?: number; on?: boolean; tags?: string; text?: string } = {}): PieceRow {
  const cells = (o.grid ?? "").split(";").filter((x) => x.trim()).flatMap((part) => {
    const [color, list] = part.includes(":") ? part.split(":") : ["", part];
    return list.trim().split(/\s+/).map((c) => ({ color: color.trim(), size: c.split("=")[0], q: Number(c.split("=")[1]) }));
  });
  const uniq = (x: string[]) => [...new Set(x.filter(Boolean))];
  const sizes = o.sizes ?? uniq(cells.map((c) => c.size));
  const colors = o.colors ?? uniq(cells.map((c) => c.color));
  const v = cells.map((c) => ({ s: c.size, c: c.color, q: c.q }));
  const stock = o.grid ? v.reduce((n, x) => n + x.q, 0) : (o.stock ?? null);
  const price = o.price ?? 100;
  return {
    id, name, section, tags: o.tags ?? "", imageUrl: null, emoji: "", price: o.text ?? brl(o.promo ?? price), old: o.promo ? brl(price) : null, available: o.on ?? stock !== 0, stock,
    kind: o.kind ?? (o.grid ? "grid" : o.stock !== undefined ? "single" : "ask"),
    sizes: sizes.map((s) => ({ id: s, name: s })), colors: colors.map((c) => ({ id: c, name: c })), v,
  };
}
const LIST: PieceRow[] = [
  piece("blusa-preta", "Blusa preta", "Blusas", { grid: "P=1 M=3 G=0", price: 100 }),
  piece("blusa-branca", "Blusa branca", "Blusas", { grid: "P=2 M=2 G=1", price: 89.9 }),
  piece("canelada", "Regata canelada", "Regatas", { grid: "Preto:P=1 M=2;Branco:P=1 M=1;Azul marinho:P=0 M=1", price: 60 }),
  piece("floral", "Vestido floral", "Vestidos", { grid: "P=1 M=1 G=1", price: 159.9, promo: 129.9 }),
  piece("midi", "Vestido midi", "Vestidos", { grid: "M=1 G=2", price: 100 }),
  piece("saia-jeans", "Saia jeans", "Saias e shorts", { grid: "36=1 38=2 40=1", price: 120 }),
  piece("short", "Short de linho", "Saias e shorts", { grid: "38=1 40=1", price: 70 }),
  piece("calca", "Calça jeans skinny", "Calças", { grid: "36=1 38=2 40=2 42=1", price: 150 }),
  piece("conjunto", "Conjunto saia e blusa", "Conjuntos", { grid: "P=1 M=1", price: 200 }),
  piece("infantil", "Conjunto infantil", "Infantil", { grid: "2=2 4=2 6=2 8=1", price: 80 }),
  piece("tenis", "Tênis branco", "Calçados", { grid: "37=1 38=1 39=2", price: 250 }),
  piece("cinto", "Cinto de couro", "Acessórios", { stock: 4, price: 50 }),
  piece("bolsa", "Bolsa caramelo", "Acessórios", { stock: 1, price: 180 }),
  piece("meia", "Kit 3 meias", "Acessórios", { stock: 20, price: 30 }),
  piece("jaqueta", "Jaqueta de couro", "Casacos", { grid: "P=1", price: 400 }),
  piece("casaco", "Casaco de lã", "Casacos", { sizes: ["P", "M"], price: 300 }),
  piece("noiva", "Vestido de noiva", "Vestidos", { kind: "none", text: "Sob orçamento" }),
  piece("macacao", "Macacão pantalona", "Macacões", { grid: "P=0 M=0", price: 210, on: false }),
  piece("mochila", "Mochila volta às aulas", "Acessórios", { stock: 3, price: 90 }),
  piece("cropped", "Cropped de tricô", "Blusas", { grid: "P=1 M=1", price: 45, on: false }),
];
const k = (s: string, c = "") => ({ s, c });
const sell = (id: string, key: string | [string, string] | null, qty = 1) => ({ do: "sell", id, key: key === null ? null : typeof key === "string" ? k(key) : k(...key), qty });
const add = (id: string, key: string | [string, string] | null, qty: number) => ({ ...sell(id, key, qty), do: "add" });
const price = (id: string, reais: number) => ({ do: "price", id, price: Math.round(reais * 100) });
const promo = (id: string, reais: number | null) => ({ do: "promo", id, promo: reais === null ? null : Math.round(reais * 100) });
const show = (id: string, on: boolean) => ({ do: "show", id, on });
const say = (text: string) => readSay(text, LIST);
const closed = (...moves: object[]) => ({ kind: "moves", moves, doubts: [] });

describe("vendeu", () => {
  it.each<[string, object[]]>([
    ["vendi a blusa preta M", [sell("blusa-preta", "M")]],
    ["Vendi a Blusa Preta m", [sell("blusa-preta", "M")]],
    ["vendi blusa preta tamanho M", [sell("blusa-preta", "M")]],
    ["vendi uma blusa preta P", [sell("blusa-preta", "P")]],
    ["vendi 2 blusas pretas M", [sell("blusa-preta", "M", 2)]],
    ["vendi duas blusas pretas m", [sell("blusa-preta", "M", 2)]],
    ["vendi as duas blusas pretas M", [sell("blusa-preta", "M", 2)]],
    ["vendi 2 M da blusa preta", [sell("blusa-preta", "M", 2)]],
    ["vendi blusa preta M 2", [sell("blusa-preta", "M", 2)]],
    ["vendi blusa preta M 2 unidades", [sell("blusa-preta", "M", 2)]],
    ["vendi 2x blusa preta M", [sell("blusa-preta", "M", 2)]],
    ["vendi a blusa preta média", [sell("blusa-preta", "M")]],
    ["vendeu a blusa branca G", [sell("blusa-branca", "G")]],
    ["saiu a saia jeans 38", [sell("saia-jeans", "38")]],
    ["saíram 2 saias jeans 38", [sell("saia-jeans", "38", 2)]],
    ["foi vendida a blusa branca P", [sell("blusa-branca", "P")]],
    ["a blusa branca P foi vendida", [sell("blusa-branca", "P")]],
    ["blusa preta M vendeu", [sell("blusa-preta", "M")]],
    ["dá baixa na blusa preta M", [sell("blusa-preta", "M")]],
    ["baixa 2 da blusa preta M", [sell("blusa-preta", "M", 2)]],
    ["baixa na saia jeans 40", [sell("saia-jeans", "40")]],
    ["acabei de vender a saia jeans 36", [sell("saia-jeans", "36")]],
    ["a cliente levou 2 blusas brancas M", [sell("blusa-branca", "M", 2)]],
    ["vendi a 38 da calça jeans", [sell("calca", "38")]],
    ["vendi 38 da calça jeans", [sell("calca", "38")]],
    ["vendi a calça jeans 38", [sell("calca", "38")]],
    ["vendi calca jeans n 42", [sell("calca", "42")]],
    ["vendi a calça trinta e oito", [sell("calca", "38")]],
    ["vendi um par de tênis branco 38", [sell("tenis", "38")]],
    ["vendi o tênis 39", [sell("tenis", "39")]],
    ["vendi o cinto", [sell("cinto", null)]],
    ["vendi 3 cintos de couro", [sell("cinto", null, 3)]],
    ["vendi a jaqueta de couro", [sell("jaqueta", "P")]],
    ["vendi um kit 3 meias", [sell("meia", null)]],
    ["vendi 2 kit 3 meias", [sell("meia", null, 2)]],
    ["vendi 2 conjuntos infantis 4", [sell("infantil", "4", 2)]],
    ["vendi o conjunto infantil 2", [sell("infantil", "2")]],
    ["vendi o conjunto infantil 4 anos", [sell("infantil", "4")]],
    ["vendi o conjunto saia e blusa M", [sell("conjunto", "M")]],
    ["vendi a regata canelada preta M", [sell("canelada", ["M", "Preto"])]],
    ["vendi a regata canelada azul", [sell("canelada", ["M", "Azul marinho"])]],
    ["vendi a blusa preta M por 80", [sell("blusa-preta", "M")]],
    ["vendi a blusa preta M por 80 no cartão em 3x", [sell("blusa-preta", "M")]],
    ["vendi a mochila volta às aulas", [sell("mochila", null)]],
    ["vendi tudo da saia jeans", [sell("saia-jeans", "36"), sell("saia-jeans", "38", 2), sell("saia-jeans", "40")]],
    ["vendi a blusa preta M no pix", [sell("blusa-preta", "M")]],
    ["vendi a blusa preta M pra Joana", [sell("blusa-preta", "M")]],
    ["vendi a última blusa preta P", [sell("blusa-preta", "P")]],
    ["vendi todas as blusas brancas M", [sell("blusa-branca", "M", 2)]],
    ["acabou a blusa branca M", [sell("blusa-branca", "M", 2)]],
    ["acabou o cinto", [sell("cinto", null, 4)]],
    // erros de digitação
    ["vendi a blsa preta M", [sell("blusa-preta", "M")]],
    ["vendii a bluza pretta M", [sell("blusa-preta", "M")]],
    ["vendi o vestido florau P", [sell("floral", "P")]],
    ["vendi o vestido florido P", [sell("floral", "P")]],
    ["vendi a blusinha branca P", [sell("blusa-branca", "P")]],
  ])("%s", (text, moves) => expect(say(text)).toEqual(closed(...moves)));
  it.each<[string, object[]]>([
    ["vendi a saia jeans 38 e a blusa branca P", [sell("saia-jeans", "38"), sell("blusa-branca", "P")]],
    ["a saia jeans 38 e a blusa branca P foram vendidas", [sell("saia-jeans", "38"), sell("blusa-branca", "P")]],
    ["vendi a blusa preta M, a saia jeans 36 e 2 cintos", [sell("blusa-preta", "M"), sell("saia-jeans", "36"), sell("cinto", null, 2)]],
    ["vendi a blusa preta P e M", [sell("blusa-preta", "P"), sell("blusa-preta", "M")]],
    ["vendi 2 blusas pretas, P e M", [sell("blusa-preta", "P"), sell("blusa-preta", "M")]],
    ["vendi a blusa preta M e a branca P", [sell("blusa-preta", "M"), sell("blusa-branca", "P")]],
    ["vendi a regata canelada preta M e a branca P", [sell("canelada", ["M", "Preto"]), sell("canelada", ["P", "Branco"])]],
    ["vendi a 38 e a 40 da calça jeans", [sell("calca", "38"), sell("calca", "40")]],
    ["vendi a saia jeans 38, chegou 2 M da blusa preta", [sell("saia-jeans", "38"), add("blusa-preta", "M", 2)]],
    ["vendi 3 blusas brancas P M G", [sell("blusa-branca", "P"), sell("blusa-branca", "M"), sell("blusa-branca", "G")]],
    ["vendi 2 blusas, uma preta M e uma branca P", [sell("blusa-preta", "M"), sell("blusa-branca", "P")]],
    ["vendi 2 regatas caneladas M, uma preta e uma branca", [sell("canelada", ["M", "Preto"]), sell("canelada", ["M", "Branco"])]],
    // ditado no microfone, sem vírgula
    ["vendi blusa preta M saia jeans 38 e um cinto", [sell("blusa-preta", "M"), sell("saia-jeans", "38"), sell("cinto", null)]],
    ["vendi 1 blusa preta M 2 saia jeans 38", [sell("blusa-preta", "M"), sell("saia-jeans", "38", 2)]],
    ["vendi a saia 38 e chegou 3 vestido midi M e tira o cinto da loja", [sell("saia-jeans", "38"), add("midi", "M", 3), show("cinto", false)]],
  ])("vários: %s", (text, moves) => expect(say(text)).toEqual(closed(...moves)));
  it("sem unidade no tamanho dito: o servidor é quem sabe, e a tela mostra o motivo", () => {
    expect(say("vendi a blusa preta G")).toEqual(closed(sell("blusa-preta", "G")));
  });
});

describe("chegou", () => {
  it.each<[string, object[]]>([
    ["chegou 3 P e 2 M do vestido floral", [add("floral", "P", 3), add("floral", "M", 2)]],
    ["chegou 3P e 2M do vestido floral", [add("floral", "P", 3), add("floral", "M", 2)]],
    ["chegaram 3 P, 2 M e 1 G do vestido floral", [add("floral", "P", 3), add("floral", "M", 2), add("floral", "G", 1)]],
    ["chegou vestido floral: 3 P, 2 M", [add("floral", "P", 3), add("floral", "M", 2)]],
    ["chegou vestido floral 3 P 2 M", [add("floral", "P", 3), add("floral", "M", 2)]],
    ["chegou vestido floral P 3 M 2", [add("floral", "P", 3), add("floral", "M", 2)]],
    ["entrou 5 blusa preta G", [add("blusa-preta", "G", 5)]],
    ["repor 4 da saia jeans 38", [add("saia-jeans", "38", 4)]],
    ["repus duas calças jeans 40", [add("calca", "40", 2)]],
    ["mais 2 M da blusa preta", [add("blusa-preta", "M", 2)]],
    ["+2 M blusa preta", [add("blusa-preta", "M", 2)]],
    ["põe mais 2 M na blusa preta", [add("blusa-preta", "M", 2)]],
    ["chegou meia dúzia de cintos", [add("cinto", null, 6)]],
    ["chegaram 2 pares de tênis branco 37", [add("tenis", "37", 2)]],
    ["voltou a blusa preta M", [add("blusa-preta", "M", 1)]],
    ["a cliente devolveu a saia jeans 38", [add("saia-jeans", "38", 1)]],
    ["acabou de chegar 2 M da blusa branca", [add("blusa-branca", "M", 2)]],
    ["chegou 2 de cada da blusa preta", [add("blusa-preta", "P", 2), add("blusa-preta", "M", 2), add("blusa-preta", "G", 2)]],
    ["chegou 2 pretas M e 1 branca P da regata canelada", [add("canelada", ["M", "Preto"], 2), add("canelada", ["P", "Branco"], 1)]],
    ["chegou 5 blusas pretas, 2 P e 3 M", [add("blusa-preta", "P", 2), add("blusa-preta", "M", 3)]],
    ["chegou calça jeans 36 2 38 3 40 1", [add("calca", "36", 2), add("calca", "38", 3), add("calca", "40", 1)]],
    ["chegou 3 38 da saia jeans", [add("saia-jeans", "38", 3)]],
    ["chegou 3 M do macacão pantalona", [add("macacao", "M", 3)]],
  ])("%s", (text, moves) => expect(say(text)).toEqual(closed(...moves)));
});

describe("preço e promoção", () => {
  it.each<[string, object[]]>([
    ["vestido midi por 79,90", [price("midi", 79.9)]],
    ["vestido midi por R$ 79,90", [price("midi", 79.9)]],
    ["vestido midi por 79.90", [price("midi", 79.9)]],
    ["vestido midi, por 79", [price("midi", 79)]],
    ["muda o preço da blusa preta para 89", [price("blusa-preta", 89)]],
    ["blusa preta agora custa 110", [price("blusa-preta", 110)]],
    ["o preço da blusa preta é 95", [price("blusa-preta", 95)]],
    ["aumenta a blusa preta para 120", [price("blusa-preta", 120)]],
    ["abaixa a blusa preta para 80 reais", [price("blusa-preta", 80)]],
    ["baixa o preço da blusa preta para 80", [price("blusa-preta", 80)]],
    ["blusa preta por oitenta e nove reais", [price("blusa-preta", 89)]],
    ["blusa preta por setenta e nove e noventa", [price("blusa-preta", 79.9)]],
    ["muda a blusa preta para 80 e a branca para 70", [price("blusa-preta", 80), price("blusa-branca", 70)]],
    ["vestido midi em promoção por 59,90", [promo("midi", 59.9)]],
    ["promoção vestido midi 59,90", [promo("midi", 59.9)]],
    ["põe a saia jeans em promoção por 99", [promo("saia-jeans", 99)]],
    ["vestido midi de 100 por 80", [promo("midi", 80)]],
    ["vestido midi de 120 por 80", [price("midi", 120), promo("midi", 80)]],
    ["tira a promoção do vestido floral", [promo("floral", null)]],
    ["acabou a promoção do vestido floral", [promo("floral", null)]],
    ["volta o vestido floral ao preço normal", [promo("floral", null)]],
    // arredonda como a vitrine (cutPrice)
    ["20% na saia jeans", [promo("saia-jeans", 95.9)]],
    ["dá 10% de desconto na blusa preta", [promo("blusa-preta", 89.9)]],
    ["saia jeans com 20% off", [promo("saia-jeans", 95.9)]],
    ["20% na saia jeans e na blusa preta", [promo("saia-jeans", 95.9), promo("blusa-preta", 79.9)]],
    // o plural vale para todas
    ["20% em todas as blusas", [promo("blusa-preta", 79.9), promo("blusa-branca", 71.9)]],
  ])("%s", (text, moves) => expect(say(text)).toEqual(closed(...moves)));
  it("nunca adivinha o preço, e o que não bate não passa", () => {
    for (const text of [
      "muda o preço da blusa preta", "põe a blusa preta em promoção", "vestido midi por 0,50", "vestido midi por 9999999", "aumenta a blusa preta para 50", "abaixa a blusa preta para 150",
      "vestido midi em promoção por 150", "aumenta 10 reais na blusa preta", "abaixa 10% e deixa a blusa preta por 50", "vestido midi 79,90", "blusa preta 3 por 100", "blusa preta por 50 ou 60 reais", "95% na blusa preta", "vestido de noiva por 900",
    ])
      expect(say(text).kind, text).toBe("unclear");
  });
  it("preço é da peça inteira: tamanho ou cor na frase não pode mudar o resto", () => {
    for (const text of ["blusa preta M por 50", "calça jeans 38 por 90", "20% na regata canelada azul"]) {
      expect(say(text).kind, text).toBe("unclear");
      expect(whyNot(text, LIST)[0]?.reason, text).toBe("whole");
    }
  });
});

describe("tirar da loja e pôr de volta", () => {
  it.each<[string, object[]]>([
    ["tira a saia jeans da loja", [show("saia-jeans", false)]],
    ["tira a saia jeans e a blusa preta da loja", [show("saia-jeans", false), show("blusa-preta", false)]],
    ["esconde o vestido midi", [show("midi", false)]],
    ["pausa a blusa branca", [show("blusa-branca", false)]],
    ["acabou a bolsa da loja", [show("bolsa", false)]],
    ["põe o cropped de volta", [show("cropped", true)]],
    ["volta a vender o cropped de tricô", [show("cropped", true)]],
    ["coloca o cropped na loja", [show("cropped", true)]],
  ])("%s", (text, moves) => expect(say(text)).toEqual(closed(...moves)));
  it("um tamanho só não tira a peça inteira; o que já está assim não vira mudança", () => {
    expect(say("tira o M da blusa preta da loja").kind).toBe("unclear");
    expect(say("tira o cropped da loja").kind).toBe("unclear");
    expect(whyNot("tira o cropped da loja", LIST)[0].reason).toBe("same");
    expect(whyNot("põe o macacão de volta", LIST)[0].reason).toBe("empty");
    expect(say("tira a saia jeans").kind).toBe("unclear");
  });
});

describe("dúvida: pergunta, nunca escolhe no escuro", () => {
  const WITH = [...LIST, piece("lisa", "Blusa lisa", "Blusas", { grid: "Preto:M=1;Branco:M=1" })];
  const doubtIn = (text: string, list: PieceRow[]) => {
    const said = readSay(text, list);
    if (said.kind !== "moves" || said.doubts.length !== 1) throw new Error(`${text}: ${JSON.stringify(said)}`);
    return { said, d: said.doubts[0] };
  };
  const doubt = (text: string) => doubtIn(text, LIST);
  it("a Blusa preta e a Blusa lisa na cor preta: as duas são uma blusa preta", () => {
    expect(doubtIn("vendi a blusa preta M", WITH).d).toMatchObject({ ask: "piece", ids: ["blusa-preta", "lisa"], move: { do: "sell", qty: 1 } });
    // disse o nome inteiro de uma delas
    expect(readSay("vendi a blusa lisa preta M", WITH)).toEqual(closed(sell("lisa", ["M", "Preto"])));
  });
  it("falta o tamanho: só os que têm unidade", () => {
    const { said, d } = doubt("vendi a blusa preta");
    expect(d).toMatchObject({ ask: "key", id: "blusa-preta", keys: [k("P"), k("M")], move: { do: "sell", id: "blusa-preta", qty: 1 } });
    expect(settle(said, 0, { key: k("M") })).toEqual(closed(sell("blusa-preta", "M")));
    expect(settle(said, 0, k("M"))).toEqual(closed(sell("blusa-preta", "M")));
    // o que não foi oferecido não passa
    expect(settle(said, 0, k("G"))).toEqual(said);
    expect(settle(said, 3, k("M"))).toEqual(said);
  });
  it("vendeu 2: só o tamanho que tem 2", () => {
    expect(doubt("vendi 2 blusas brancas").d).toMatchObject({ ask: "key", keys: [k("P"), k("M")], move: { qty: 2 } });
    expect(doubt("vendi 2 da calça jeans").d).toMatchObject({ keys: [k("38"), k("40")] });
  });
  it("falta a cor", () => {
    expect(doubt("vendi a regata canelada M").d).toMatchObject({ ask: "key", id: "canelada", keys: [k("M", "Preto"), k("M", "Branco"), k("M", "Azul marinho")], move: { key: { s: "M" } } });
  });
  it("chegou: todos os tamanhos servem", () => {
    expect(doubt("chegou 3 blusas pretas").d).toMatchObject({ ask: "key", keys: [k("P"), k("M"), k("G")], move: { do: "add", qty: 3 } });
  });
  it("peças parecidas: as que têm a unidade primeiro; depois da peça ainda pode faltar a cor", () => {
    const { said, d } = doubt("vendi a blusa G");
    expect(d).toMatchObject({ ask: "piece", ids: ["blusa-branca", "blusa-preta"], move: { do: "sell", qty: 1 } });
    expect(settle(said, 0, { id: "blusa-branca" })).toEqual(closed(sell("blusa-branca", "G")));
  });
  it("a peça escolhida abre a pergunta da cor", () => {
    const { said, d } = doubtIn("vendi uma blusa M", WITH);
    expect(d).toMatchObject({ ask: "piece", ids: ["blusa-preta", "blusa-branca", "lisa"] });
    const next = settle(said, 0, "lisa") as Extract<Said, { kind: "moves" }>;
    expect(next.doubts).toMatchObject([{ ask: "key", id: "lisa", keys: [k("M", "Preto"), k("M", "Branco")] }]);
    expect(settle(next, 0, k("M", "Branco"))).toEqual(closed(sell("lisa", ["M", "Branco"])));
    // passou pela rede, a resposta continua funcionando
    expect(settle(JSON.parse(JSON.stringify(said)), 0, "blusa-preta")).toEqual(closed(sell("blusa-preta", "M")));
  });
  it("preço com duas peças parecidas também pergunta", () => {
    const { said, d } = doubt("vestido por 79,90");
    expect(d).toMatchObject({ ask: "piece", ids: ["floral", "midi"], move: { do: "price", price: 7990 } });
    expect(settle(said, 0, "midi")).toEqual(closed(price("midi", 79.9)));
  });
  it("parecida que não conta unidade também podia ser: não decide pela outra", () => {
    const list = [piece("a", "Blusa lisa", "Blusas", { grid: "M=2" }), piece("b", "Blusa de renda", "Blusas", { sizes: ["M", "G"] })];
    expect(readSay("vendi a blusa M", list)).toMatchObject({ kind: "moves", moves: [], doubts: [{ ask: "piece", ids: ["a"] }] });
  });
  it("sem dizer o que é a peça, confirma antes", () => {
    expect(doubt("vendi a canelada preta M").d).toMatchObject({ ask: "piece", ids: ["canelada"] });
  });
  it("a cor errada que pode ser duas não escolhe sozinha", () => {
    const list = [piece("r", "Blusa roxa", "Blusas", { grid: "M=2" })];
    expect(readSay("vendi a blusa roza M", list)).toMatchObject({ doubts: [{ ask: "piece", ids: ["r"] }] });
  });
  it("acabou a peça, sem dizer o tamanho: pergunta qual, e baixa todas dele", () => {
    const { said, d } = doubt("acabou a blusa preta");
    expect(d).toMatchObject({ ask: "key", keys: [k("P"), k("M")] });
    expect(settle(said, 0, k("M"))).toEqual(closed(sell("blusa-preta", "M", 3)));
  });
  it("uma parte certa e outra em dúvida ficam as duas", () => {
    const said = say("vendi a saia jeans 38 e a blusa preta");
    expect(said).toMatchObject({ kind: "moves", moves: [sell("saia-jeans", "38")], doubts: [{ ask: "key", id: "blusa-preta" }] });
    expect(settle(said, 0, k("P"))).toEqual(closed(sell("saia-jeans", "38"), sell("blusa-preta", "P")));
  });
  it("no máximo 6 opções", () => {
    const many = Array.from({ length: 9 }, (_, i) => piece(`b${i}`, `Blusa modelo ${i + 50}`, "Blusas", { grid: "M=1" }));
    expect((readSay("vendi a blusa M", many) as Extract<Said, { kind: "moves" }>).doubts[0]).toMatchObject({ ids: { length: 6 } });
  });
});

describe("não pode virar pedido", () => {
  it.each([
    "", "   ", "vestido preto", "blusa M", "saia 38", "vestido midi", "blusas pretas", "preto", "m", "38", "calça jeans 38", "2 blusas", "vestido de festa", "sandália de tiras", "calça cintura baixa", "bota preta 38", "vestido para 8 anos", "conjunto infantil 4 anos",
    "mochila volta às aulas", "vestido 100% algodão", "blusas em promoção", "vestido floral sem promoção", "vestidos até 100", "blusa abaixo de 50 reais", "menos de 100 reais", "quanto custa a blusa preta", "tem blusa preta M?", "vendi a blusa preta M?", "quantas blusas pretas vendi", "blusas vendidas", "blusa que não amassa", "leve 3 pague 2", "blusa preta em 3x de 30",
  ])("busca: %s", (text) => expect(say(text)).toEqual({ kind: "search" }));
  it.each([
    "vendi", "chegou", "não vendi a blusa preta M", "vou vender a blusa preta M", "vende a blusa preta M", "reservei a blusa preta M", "troquei a blusa preta P pela M", "vendi a blusa verde M", "vendi a blusa zebrada", "vendi o sapato 38", "vendi 500 blusas pretas M", "vendi 0 blusa preta M",
    "vendi blusas pretas M", "chegaram blusas pretas M", "chegou blusa preta M", "vendi a blusa preta 38", "vendi a calça jeans 44", "chegou 38 da calça jeans", "vendi conjunto infantil 2 4", "sobrou 2 da blusa preta M", "apaga a blusa preta", "cancela a venda da blusa preta M", "chegou 2 P e M do vestido floral",
    "vendi a preta e a branca", "chegou 5 blusas pretas, 2 P e 2 M", "vendi blusa preta M 2 saia jeans 38", "saia jeans e blusa preta por 50", "chegou 3 blusa preta M por 59,90", "vendi a saia jeans 38 e a camisola azul",
  ])("parece pedido e não fecha: %s", (text) => expect(say(text)).toEqual({ kind: "unclear" }));
  it("diz por quê quando sabe", () => {
    const why = (text: string) => whyNot(text, LIST).map((l) => l.reason);
    expect(why("vendi o casaco de lã M")).toEqual(["uncounted"]);
    expect(say("vendi o casaco de lã M")).toEqual({ kind: "unclear" });
    expect(why("vendi o vestido de noiva")).toEqual(["uncountable"]);
    expect(why("vendi o macacão")).toEqual(["empty"]);
    expect(why("vendi a calça jeans 44")).toEqual(["size"]);
    expect(why("chegaram blusas pretas M")).toEqual(["howmany"]);
    expect(why("põe a blusa preta em promoção")).toEqual(["value"]);
    expect(why("vendi a blusa preta M")).toEqual([]);
    // o que deu para entender segue, e o que ficou de fora tem motivo
    expect(say("vendi a blusa preta M e o casaco de lã")).toEqual(closed(sell("blusa-preta", "M")));
    expect(why("vendi a blusa preta M e o casaco de lã")).toEqual(["uncounted"]);
  });
  it("mudanças demais numa frase não viram uma parte delas", () => {
    const list = Array.from({ length: MAX_MOVES + 1 }, (_, i) => piece(`c${i}`, `Cinto ${100 + i}`, "Cintos", { stock: 2 }));
    expect(readSay(`vendi ${list.map((p) => `o ${p.name}`).join(", ")}`, list)).toEqual({ kind: "unclear" });
  });
});

describe("em palavras", () => {
  const p = (id: string) => LIST.find((x) => x.id === id)!;
  it("título e detalhe do cartão", () => {
    const nb = (s: string) => s.replace(/\u00a0/g, " ");
    const t = (m: object, id: string) => Object.values(moveText(m as never, p(id))).map(nb);
    expect(t(sell("blusa-preta", "M"), "blusa-preta")).toEqual(["Vendi", "Blusa preta, M"]);
    expect(t(sell("canelada", ["M", "Preto"], 2), "canelada")).toEqual(["Vendi 2", "Regata canelada, M, Preto"]);
    expect(t(add("cinto", null, 3), "cinto")).toEqual(["Chegaram 3", "Cinto de couro"]);
    expect(t(price("midi", 79.9), "midi")).toEqual(["Preço novo", "Vestido midi, R$ 100,00 → R$ 79,90"]);
    expect(t(promo("midi", 79.9), "midi")).toEqual(["Promoção", "Vestido midi, R$ 100,00 → R$ 79,90"]);
    expect(t(promo("floral", null), "floral")).toEqual(["Sai da promoção", "Vestido floral, R$ 129,90 → R$ 159,90"]);
    expect(t(show("midi", false), "midi")).toEqual(["Sai da loja", "Vestido midi"]);
    expect(t(show("cropped", true), "cropped")).toEqual(["Volta para a loja", "Cropped de tricô"]);
  });
});

describe("a cada pausa da digitação", () => {
  it("500 peças, sem travar o celular", () => {
    const [kinds, tones, more] = [["Blusa", "Vestido", "Saia", "Calça", "Camisa"], ["preta", "branca", "azul", "verde", "rosa"], ["lisa", "floral", "listrada", "de renda"]];
    const list = Array.from({ length: 500 }, (_, i) => piece(`p${i}`, `${kinds[i % 5]} ${tones[Math.floor(i / 5) % 5]} ${more[Math.floor(i / 25) % 4]} ${i}`, `${kinds[i % 5]}s`, { grid: "Preto:P=1 M=2 G=1;Branco:P=1 M=0 G=3" }));
    const texts = Array.from({ length: 40 }, (_, i) => `vendi a blza branka lisa M ${"x".repeat(i % 3)} e o vestdo azul flroal ${i % 2 ? "P" : "G"}`);
    readSay("vendi", list);
    const at = performance.now();
    for (const t of texts) readSay(t, list);
    expect((performance.now() - at) / texts.length).toBeLessThan(25);
  });
});
