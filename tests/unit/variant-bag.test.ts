/** Sacola com quantidade por tamanho e cor: o que acabou, quanto cabe e o que dizer. */
import { describe, expect, it } from "vitest";
import { addLine, resolveLines, settleBag, type CartProduct, type OptionGroup, type StoredLine } from "@/lib/cart";
import { asksSize, bagKey, choicesText, groupToSay, onePiece, openWith, roomFor, sayAxes, soldIds, soldVariant, unitsOf } from "@/lib/variant-bag";

const choice = (id: string, name: string, price = 0) => ({ id, name, price });
const size: OptionGroup = { id: "tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: [choice("p", "P"), choice("m", "M"), choice("g", "G", 500)] };
const color: OptionGroup = { id: "cor", name: "Cor", min: 1, max: 1, axis: "color", choices: [choice("az", "Azul"), choice("pr", "Preto")] };
const v = (s: string, q: number, c = "") => ({ s, c, q });
const piece = (over: Partial<CartProduct> = {}): CartProduct => ({ id: "vest", name: "Vestido floral", price: 9900, promoPrice: null, available: true, options: [size], variants: [v("p", 0), v("m", 1), v("g", 3)], ...over });
const two = piece({ options: [size, color], variants: [v("p", 0, "az"), v("p", 0, "pr"), v("m", 0, "az"), v("m", 2, "pr"), v("g", 1, "az"), v("g", 0, "pr")] });
const plain: CartProduct = { id: "blusa", name: "Blusa", price: 5000, promoPrice: null, available: true, options: [size] };
const all = (...ps: CartProduct[]) => new Map(ps.map((p) => [p.id, p]));
const bag = (...l: [string, string[], number?][]): StoredLine[] => l.reduce<StoredLine[]>((acc, [id, options, qty = 1]) => addLine(acc, id, qty, "", options), []);

describe("a variação da linha", () => {
  it("sai das escolhas; sem grade ou faltando escolher, não tem", () => {
    expect(bagKey(piece(), ["m"])).toEqual({ s: "m", c: "" });
    expect(bagKey(two, ["m", "pr"])).toEqual({ s: "m", c: "pr" });
    expect(bagKey(two, ["m"])).toBeNull();
    expect(bagKey(plain, ["m"])).toBeNull();
    expect(unitsOf(two, ["m", "pr"])).toBe(2);
    expect(unitsOf(plain, ["m"])).toBeNull();
  });
  it("aberta pelo filtro de tamanho: marca o tamanho com o mesmo nome, se ele tem unidade", () => {
    expect(openWith(piece(), "m")).toEqual(["m"]);
    expect(openWith(piece(), "P")).toEqual([]);
    expect(openWith(piece(), "38")).toEqual([]);
    expect(openWith(piece(), null)).toEqual([]);
    // a cor continua para a pessoa escolher
    expect(openWith(two, "M")).toEqual(["m"]);
    expect(openWith(plain, "G")).toEqual(["g"]);
  });
  it("diz o que acabou: o tamanho, a cor ou só a combinação", () => {
    expect(soldVariant(piece(), ["m"])).toBeNull();
    expect(soldVariant(piece(), ["p"])).toEqual({ what: "O tamanho P", ids: ["p"], again: "outro" });
    expect(soldVariant(two, ["p", "az"])).toEqual({ what: "O tamanho P", ids: ["p"], again: "outro" });
    expect(soldVariant(two, ["m", "az"])).toEqual({ what: "O tamanho M (Azul)", ids: ["m"], again: "outro" });
    const onlyColor = piece({ options: [color], variants: [v("", 0, "az"), v("", 1, "pr")] });
    expect(soldVariant(onlyColor, ["az"])).toEqual({ what: "A cor Azul", ids: ["az"], again: "outra" });
    const noBlue = piece({ options: [size, color], variants: [v("p", 1, "pr"), v("m", 1, "pr"), v("m", 0, "az")] });
    expect(soldVariant(noBlue, ["m", "az"])).toEqual({ what: "A cor Azul", ids: ["az"], again: "outra" });
    expect(soldVariant(plain, ["m"])).toBeNull();
  });
});

describe("na sacola", () => {
  it("o tamanho que acabou espera outra escolha, com o texto que diz o que fazer", () => {
    const lines = bag(["vest", ["p"]], ["blusa", ["m"]]);
    const fix = settleBag(lines, all(piece(), plain))!;
    expect(fix.text).toBe("O tamanho P de Vestido floral acabou de sair. Escolha outro ou tire da sacola.");
    expect(fix.waiting).toBe(true);
    expect(fix.lines).toEqual(lines);
    const [l, other] = resolveLines(lines, all(piece(), plain));
    expect(l).toMatchObject({ options: [], needsOptions: "O tamanho P acabou" });
    expect(other.needsOptions).toBeUndefined();
  });
  it("a cor continua marcada quando só o tamanho acabou", () => {
    const [l] = resolveLines(bag(["vest", ["m", "az"]]), all(two));
    expect(l.options).toEqual(["az"]);
    expect(l.needsOptions).toBe("O tamanho M (Azul) acabou");
  });
  it("duas peças sem o tamanho: um texto para cada", () => {
    const b = piece({ id: "saia", name: "Saia" });
    expect(settleBag(bag(["vest", ["p"]], ["saia", ["p"]]), all(piece(), b))!.text).toBe(
      "O tamanho P de Vestido floral acabou de sair. Escolha outro ou tire da sacola. O tamanho P de Saia acabou de sair. Escolha outro ou tire da sacola.",
    );
  });
  it("com unidade, nada muda; peça sem quantidade por tamanho fica como sempre", () => {
    expect(settleBag(bag(["vest", ["m"]]), all(piece()))).toBeNull();
    expect(settleBag(bag(["blusa", ["p"]]), all(plain))).toBeNull();
  });
  it("cabe o que há daquele tamanho, menos o que as outras linhas dele já usam", () => {
    const lines = [...bag(["vest", ["g"], 2]), ...addLine([], "vest", 1, "para presente", ["g"]), ...bag(["vest", ["m"]])];
    expect(roomFor(piece(), ["g"], lines)).toBe(0);
    expect(roomFor(piece(), ["g"], lines, lines[0].key)).toBe(2);
    expect(roomFor(piece(), ["m"], [])).toBe(1);
    expect(roomFor(piece(), [], [])).toBeNull();
    expect(roomFor(plain, ["m"], lines)).toBeNull();
  });
});

describe("na ficha", () => {
  it("a cor marcada ajusta os tamanhos que dá para escolher; a cor só desliga sem nenhuma unidade", () => {
    expect([...soldIds(two, [])]).toEqual(["p"]);
    expect([...soldIds(two, ["az"])]).toEqual(["p", "m"]);
    expect([...soldIds(two, ["m", "pr"])]).toEqual(["p", "g"]);
    expect([...soldIds(plain, ["m"])]).toEqual([]);
  });
  it("peça que pergunta o tamanho: a observação não sugere tamanho", () => {
    expect(asksSize({ options: [size] })).toBe(true);
    expect(asksSize({ options: [{ ...size, axis: undefined }] })).toBe(true);
    expect(asksSize({ options: [], asks: [{ key: "Tamanho" }] })).toBe(true);
    expect(asksSize({ options: [{ ...size, axis: undefined, name: "Embrulho" }] })).toBe(false);
  });
  it("uma unidade só: roupa com estoque e no máximo uma variação", () => {
    expect(onePiece("fashion", { stock: 0, options: [] })).toBe(true);
    expect(onePiece("fashion", { stock: 0, options: [size], variants: [v("m", 0)] })).toBe(true);
    expect(onePiece("fashion", { stock: 0, options: [size], variants: [v("p", 0), v("m", 0)] })).toBe(false);
    expect(onePiece("fashion", { stock: 0, options: [size] })).toBe(false);
    expect(onePiece("fashion", { stock: null, options: [] })).toBe(false);
    expect(onePiece("food", { stock: 0, options: [] })).toBe(false);
  });
  it("a sacola diz que é tamanho", () => {
    expect(choicesText([size, color], [{ id: "az", name: "Azul" }, { id: "m", name: "M" }])).toBe("Tamanho M, Azul");
    expect(choicesText([{ ...size, axis: undefined }], [{ id: "m", name: "M" }])).toBe("M");
  });
  it("no pedido e na mensagem do WhatsApp também, sem perder o preço e sem repetir a palavra", () => {
    expect(sayAxes([color, size], [{ id: "az", name: "Azul", price: 0 }, { id: "g", name: "G", price: 500 }])).toEqual([{ id: "g", name: "Tamanho G", price: 500 }, { id: "az", name: "Azul", price: 0 }]);
    expect(sayAxes([{ ...size, choices: [choice("u", "Tamanho único")] }], [choice("u", "Tamanho único")])[0].name).toBe("Tamanho único");
  });

  it("o nome do grupo não se repete na frente do tamanho", () => {
    expect(groupToSay({ group: "Tamanho", name: "Tamanho M" })).toBe("");
    expect(groupToSay({ group: "Tamanhos", name: "Tamanho único" })).toBe("");
    expect(groupToSay({ group: "Numeração", name: "Tamanho 38" })).toBe("");
    expect(groupToSay({ group: "Número", name: "Tamanho 38" })).toBe("");
    expect(groupToSay({ group: "Tamanho", name: "M" })).toBe("Tamanho");
    expect(groupToSay({ group: "Cor", name: "Azul" })).toBe("Cor");
    expect(groupToSay({ group: "", name: "Bacon" })).toBe("");
  });
});
