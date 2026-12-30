import { describe, expect, it } from "vitest";
import { afterMove, leaves, countTabs, filterPieces, oneNotice, pieceRow, soldNow, tapOf, tabFrom, uncounted, unitsText, type PieceRow, type PieceSource } from "@/components/painel/pieces/list";
import type { Variant } from "@/lib/variants";

const FASHION = { categorySlug: "moda", offersServices: false };
const axis = (id: string, name: string, kind: "size" | "color", choices: [string, string][]) => ({ id, name, axis: kind, min: 1, max: 1, choices: choices.map(([i, n]) => ({ id: i, name: n, price: 0 })) });
const SIZE = axis("eixo_tam", "Tamanho", "size", [["tam_p", "P"], ["tam_m", "M"]]);
const COLOR = axis("eixo_cor", "Cor", "color", [["az", "Azul"], ["pt", "Preto"]]);
const source = (over: Partial<PieceSource> = {}): PieceSource => ({
  id: "p1", name: "Vestido florido", section: "Vestidos", tags: "verão", imageUrl: null, available: true, stock: null, price: 8990, promoPrice: null, priceType: "FIXED", measure: null, course: null, comboItems: [], leadTimeDays: null, options: [], ...over,
});
const row = (over: Partial<PieceSource> = {}, v: Variant[] | null = null): PieceRow => pieceRow(source(over), v, FASHION, "👗");
const q = (s: string, c: string, n: number): Variant => ({ s, c, q: n });

describe("a linha da peça", () => {
  it("diz os tamanhos que tem, com o preço", () => {
    const r = row({ options: [SIZE], stock: 3 }, [q("tam_p", "", 1), q("tam_m", "", 2)]);
    expect(r.kind).toBe("grid");
    // "P 1 · M 1" é só ruído: o número aparece quando há mais de uma
    expect(unitsText(r)).toBe("P · M (2)");
    expect(r.price).toMatch(/89,90/);
  });
  it("tamanho único mostra só a quantidade; sem quantidade, não inventa", () => {
    expect(unitsText(row({ stock: 1 }))).toBe("1 unidade");
    expect(unitsText(row({ stock: 4 }))).toBe("4 unidades");
    expect(unitsText(row())).toBe("");
  });
  it("o que não conta unidade não tem Vendi", () => {
    expect(row({ leadTimeDays: 5 }).kind).toBe("none");
    expect(row({ priceType: "QUOTE" }).kind).toBe("none");
    expect(row({ comboItems: [{ productId: "x", qty: 1 }, { productId: "y", qty: 1 }] }).kind).toBe("none");
  });
});

describe("Vendi", () => {
  const grid = (v: Variant[], stock: number) => row({ options: [SIZE, COLOR], stock }, v);
  it("só uma variação com unidade: um toque", () => {
    expect(tapOf(grid([q("tam_p", "az", 0), q("tam_m", "pt", 1)], 1))).toEqual({ go: "sell", key: { s: "tam_m", c: "pt" } });
  });
  it("mais de uma: escolhe na folha", () => {
    expect(tapOf(grid([q("tam_p", "az", 1), q("tam_m", "pt", 1)], 2))).toEqual({ go: "choose" });
  });
  it("tamanho único com quantidade: um toque", () => {
    expect(tapOf(row({ stock: 3 }))).toEqual({ go: "sell", key: null });
  });
  it("peça antiga sem quantidade: pergunta quantas tem", () => {
    expect(tapOf(row({ options: [{ ...SIZE, axis: undefined }], stock: 5 }))).toEqual({ go: "ask" });
    expect(tapOf(row())).toEqual({ go: "ask" });
  });
  it("depois da venda a linha fica com o que o servidor disse", () => {
    const r = afterMove(grid([q("tam_p", "az", 1), q("tam_m", "pt", 1)], 2), { stock: 0, variants: [q("tam_p", "az", 0), q("tam_m", "pt", 0)] });
    expect(soldNow(r)).toBe(true);
    expect(unitsText(r)).toBe("");
    // o Desfazer devolve à venda
    expect(soldNow(afterMove(r, { stock: 1, variants: [q("tam_p", "az", 1), q("tam_m", "pt", 0)] }))).toBe(false);
    // a linha sai da lista: o segundo toque cairia na peça de baixo
    expect(leaves(grid([q("tam_p", "az", 1)], 1), r)).toBe(true);
    expect(leaves(row({ stock: 3 }), row({ stock: 2 }))).toBe(false);
    // tirada de venda pela loja, com unidades: continua fora
    expect(soldNow(afterMove(row({ stock: 3, available: false }), { stock: 2, variants: [] }))).toBe(true);
  });
});

describe("abas e busca", () => {
  const list = [row({ id: "a", stock: 3 }), row({ id: "b", name: "Calça de linho", section: "Calças", tags: "", stock: 1 }), row({ id: "c", stock: 0, available: false }), row({ id: "d", name: "Saia midi", section: "Saias", tags: "" })];
  it("conta e filtra: a última unidade está à venda e também acabando", () => {
    expect(countTabs(list)).toEqual({ venda: 3, acabando: 1, vendidas: 1 });
    expect(filterPieces(list, "acabando", "").map((p) => p.id)).toEqual(["b"]);
    expect(filterPieces(list, "vendidas", "").map((p) => p.id)).toEqual(["c"]);
  });
  it("busca por nome, seção e etiqueta, sem acento; procurando, olha todas as abas", () => {
    expect(filterPieces(list, "venda", "calca").map((p) => p.id)).toEqual(["b"]);
    expect(filterPieces(list, "venda", "saias").map((p) => p.id)).toEqual(["d"]);
    expect(filterPieces(list, "venda", "verao vestido").map((p) => p.id)).toEqual(["a", "c"]);
  });
  it("tamanho na busca: só as peças que têm aquele tamanho com unidade", () => {
    const NUM = axis("eixo_tam", "Tamanho", "size", [["n38", "38"], ["n40", "40"]]);
    const shop = [
      row({ id: "midi", name: "Vestido midi", options: [SIZE], stock: 2 }, [q("tam_p", "", 2), q("tam_m", "", 0)]),
      row({ id: "longo", name: "Vestido longo", options: [SIZE], stock: 2 }, [q("tam_p", "", 1), q("tam_m", "", 1)]),
      row({ id: "antigo", name: "Vestido de festa", options: [{ ...SIZE, axis: undefined }], stock: 5 }),
      row({ id: "saia", name: "Saia jeans", section: "Saias", tags: "", options: [NUM], stock: 1 }, [q("n38", "", 1), q("n40", "", 0)]),
      row({ id: "macacao", name: "Macacão", section: "Macacões", tags: "", options: [NUM], stock: 1 }, [q("n40", "", 1)]),
      row({ id: "kit", name: "Kit 38 presilhas", section: "Acessórios", tags: "", stock: 1 }),
    ];
    const ids = (text: string) => filterPieces(shop, "venda", text).map((p) => p.id);
    expect(ids("vestido m")).toEqual(["longo", "antigo"]);
    expect(ids("Vestido P")).toEqual(["midi", "longo", "antigo"]);
    expect(ids("vestido tamanho m")).toEqual(["longo", "antigo"]);
    expect(ids("saia 38")).toEqual(["saia"]);
    // sozinho: quem tem o tamanho, e o nome que tem o número
    expect(ids("38")).toEqual(["kit", "saia"]);
    expect(ids("40")).toEqual(["macacao"]);
    // ninguém tem: a busca de sempre, que não acha por tamanho
    expect(ids("saia 40")).toEqual([]);
    // digitando "macacão", a primeira letra não pode esconder o macacão
    expect(ids("m")).toEqual(expect.arrayContaining(["macacao", "midi", "longo"]));
    expect(ids("ma")).toEqual(["macacao"]);
    expect(ids("vestido mi")).toEqual(["midi"]);
  });
  it("tamanho com mais de uma palavra ou duplo", () => {
    const of = (id: string, name: string, sizes: string[], over: Partial<PieceSource> = {}) =>
      row({ id, name, section: "", tags: "", options: [axis("t", "Tamanho", "size", sizes.map((s, i): [string, string] => [`${id}${i}`, s]))], stock: sizes.length, ...over }, sizes.map((_, i) => q(`${id}${i}`, "", 1)));
    const shop = [of("infantil", "Conjunto infantil", ["2 anos", "4 anos"]), of("jeans", "Conjunto jeans", ["4", "6"]), of("bebe", "Macacão bebê", ["4 meses", "6 meses"]), of("chinelo", "Chinelo", ["37/38", "39/40"]), of("longo", "Vestido longo", ["M", "Plus size"]), of("curto", "Vestido curto", ["G"], { tags: "plus size" })];
    const ids = (text: string) => filterPieces(shop, "venda", text).map((p) => p.id);
    expect(ids("conjunto 4 anos")).toEqual(["infantil", "jeans"]);
    expect(ids("4 anos")).toEqual(["infantil", "jeans"]);
    expect(ids("conjunto 4")).toEqual(["infantil", "jeans"]);
    expect(ids("conjunto infantil 4")).toEqual(["infantil"]);
    expect(ids("macacao 6 meses")).toEqual(["bebe"]);
    expect(ids("4 meses")).toEqual(["bebe"]);
    expect(ids("chinelo 39/40")).toEqual(["chinelo"]);
    expect(ids("chinelo 40")).toEqual(["chinelo"]);
    expect(ids("chinelo 41")).toEqual([]);
    expect(ids("vestido plus size")).toEqual(["longo", "curto"]);
  });
  it("o nome inteiro vale mais que o tamanho", () => {
    const two = [row({ id: "a", name: "Conjunto 2 peças", section: "", tags: "", stock: 1 }), row({ id: "b", name: "Conjunto infantil", section: "", tags: "", options: [axis("t", "Tamanho", "size", [["i2", "2"]])], stock: 1 }, [q("i2", "", 1)])];
    expect(filterPieces(two, "venda", "conjunto 2").map((p) => p.id)).toEqual(["a", "b"]);
    expect(filterPieces(two, "venda", "conjunto 2 pecas").map((p) => p.id)).toEqual(["a"]);
  });
  it("links antigos caem na aba certa", () => {
    expect(tabFrom("repor")).toBe("vendidas");
    expect(tabFrom("esgotados")).toBe("vendidas");
    expect(tabFrom("acabando")).toBe("acabando");
    expect(tabFrom(undefined)).toBe("venda");
    expect(tabFrom("qualquer")).toBe("venda");
  });
  it("sem quantidade: só a peça à venda com mais de um tamanho ou cor que ninguém contou", () => {
    const old = { options: [{ ...SIZE, axis: undefined }] };
    const pieces = [row({ id: "a", ...old, stock: 5 }), row({ id: "b", options: [SIZE], stock: 3 }, [q("tam_p", "", 3)]), row({ id: "c", ...old, available: false }), row({ id: "d", options: [axis("t", "Tamanho", "size", [["u", "Único"]])] }), row({ id: "e", stock: 2 }), row({ id: "f", options: [COLOR] })];
    expect(uncounted(pieces).map((p) => p.id)).toEqual(["a", "f"]);
  });
});

describe("um aviso por vez", () => {
  const none = { stuck: [], used: 10, max: 100, check: 0 };
  it("primeiro o que impede de vender, depois o limite; a foto que falta se vê na própria peça", () => {
    const all = { stuck: [{ id: "s1", name: "Blusa" }], used: 100, max: 100, check: 3 };
    expect(oneNotice(all)).toMatchObject({ key: "stuck", href: "/painel/produtos/s1" });
    expect(oneNotice({ ...all, stuck: [] })).toMatchObject({ key: "limit" });
    expect(oneNotice({ ...all, stuck: [], used: 5 })).toMatchObject({ key: "check" });
    expect(oneNotice({ ...none, check: 3 })).toMatchObject({ key: "check" });
  });
  it("sem nada para resolver, nenhum aviso; plano sem limite também", () => {
    expect(oneNotice(none)).toBeNull();
    expect(oneNotice({ ...none, max: null, used: 900 })).toBeNull();
  });
  it("no app da loja de aplicativos o limite não leva ao plano", () => {
    expect(oneNotice({ ...none, used: 100, inApp: true })).toMatchObject({ key: "limit", href: null });
  });
});

describe("kit em que o cliente monta cada um", () => {
  const kit = (stock: number | null) => row({ name: "Kit 2 camisetas", build: { units: 2, name: "Camiseta" }, options: [{ ...SIZE, axis: undefined }], stock, available: stock !== 0 });
  it("conta o kit, e não o tamanho de cada camiseta", () => {
    expect(kit(3)).toMatchObject({ kind: "single", sizes: [], colors: [] });
    expect(unitsText(kit(3))).toBe("3 unidades");
    expect(tapOf(kit(3))).toEqual({ go: "sell", key: null });
    expect(kit(0)).toMatchObject({ kind: "single", sizes: [] });
    expect(kit(null)).toMatchObject({ kind: "ask", sizes: [] });
  });
  it("sob encomenda segue sem contar", () => {
    expect(row({ build: { units: 2, name: "Camiseta" }, leadTimeDays: 5, options: [{ ...SIZE, axis: undefined }] }).kind).toBe("none");
  });
});
