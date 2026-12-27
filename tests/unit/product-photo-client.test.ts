import { afterEach, describe, expect, it, vi } from "vitest";
import { fitSize, mergeReading, mergeRows, repeatedKeys, rowIssue, shrinkPhoto } from "@/lib/product-photo/client";
import { MAX_BODY } from "@/lib/product-photo/limits";
import { groupRows } from "@/components/painel/photo-groups";
import type { PhotoRow } from "@/lib/product-photo/rows";

const row = (over: Partial<PhotoRow> = {}): PhotoRow => ({
  key: "r0",
  name: "X-Burger",
  price: "18,90",
  priceType: "FIXED",
  description: "",
  section: "Lanches",
  unsure: false,
  ...over,
});

describe("fitSize", () => {
  /** o que o modelo gasta para ver a imagem: um por quadro de 28 px */
  const blocks = ({ w, h }: { w: number; h: number }) => Math.ceil(w / 28) * Math.ceil(h / 28);

  it("print de celular vai inteiro, sem perder detalhe", () => {
    for (const [w, h] of [[1080, 2400], [1170, 2532], [800, 600]]) expect(fitSize(w, h)).toEqual({ w, h });
  });
  it("foto de câmera fica no maior tamanho que o modelo vê, na mesma proporção", () => {
    for (const [w, h] of [[4000, 3000], [3000, 4000], [4032, 2268], [1440, 3200], [12000, 9000], [3000, 3000]]) {
      const r = fitSize(w, h);
      expect(Math.max(r.w, r.h)).toBeLessThanOrEqual(2576);
      expect(blocks(r)).toBeLessThanOrEqual(4784);
      expect(Math.max(r.w, r.h) === 2576 || blocks(r) > 4600).toBe(true);
      expect(Math.abs(r.w / r.h - w / h)).toBeLessThan(0.01);
    }
    expect(fitSize(20000, 10)).toEqual({ w: 2576, h: 1 });
  });
});

describe("shrinkPhoto", () => {
  /** tela falsa: `weight` = letras por ponto da imagem na qualidade 1 */
  const fake = (w: number, h: number, weight: number) => {
    vi.stubGlobal("createImageBitmap", async () => ({ width: w, height: h, close() {} }));
    const canvas = { width: 0, height: 0, getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: (_: string, q: number) => `${canvas.width}x${canvas.height}@${q}`.padEnd(Math.round(canvas.width * canvas.height * weight * q), " ") };
    vi.stubGlobal("document", { createElement: () => canvas });
    return shrinkPhoto(new Blob() as File);
  };
  afterEach(() => vi.unstubAllGlobals());

  it("cinco fotos cheias de detalhe cabem num envio só", async () => {
    const one = await fake(4000, 3000, 0.4);
    expect(one.length * 5).toBeLessThan(MAX_BODY - 10_000);
    expect((await fake(1080, 2400, 0.2)).trim()).toBe("1080x2400@0.85");
  });
  it("só diminui para o tamanho de antes quando baixar a qualidade não basta", async () => {
    expect((await fake(4000, 3000, 0.7)).trim()).toBe("1568x1176@0.85");
    await expect(fake(4000, 3000, 9)).rejects.toThrow("pesada demais");
  });
});

describe("rowIssue", () => {
  it("aponta o que falta em cada linha", () => {
    expect(rowIssue(row({ price: "" }))).toBe("Falta o preço");
    expect(rowIssue(row({ price: "abc" }))).toBe("Preço inválido");
    expect(rowIssue(row({ price: "0" }))).toBe("Preço inválido");
    expect(rowIssue(row({ price: "2.000.000,00" }))).toBe("Preço inválido");
    expect(rowIssue(row({ name: " A " }))).toBe("Nome curto");
    expect(rowIssue(row())).toBeNull();
  });
});

describe("mergeRows", () => {
  const lista = (rows: PhotoRow[]) => rows.map((r) => [r.key, r.name, r.price]);

  it("junta a leitura nova na lista atual sem repetir produto e com chaves novas", () => {
    const cur = [row({ key: "r0", name: "X-Burger", price: "20,00" })];
    const out = mergeRows(cur, [row({ key: "r0", name: "x-burger", price: "1" }), row({ key: "r1", name: "Suco" })]);
    expect(lista(out)).toEqual([
      ["r0", "X-Burger", "20,00"],
      ["b1r1", "Suco", "18,90"],
    ]);
  });

  it("segunda leitura com o mesmo nome em outra seção: os dois ficam, e o novo leva a seção no nome", () => {
    const pizzas = ["Calabresa", "Frango"].map((name, i) => row({ key: `r${i}`, name, section: "Pizzas", price: "45,00" }));
    const esfihas = ["Calabresa", "Frango"].map((name, i) => row({ key: `r${i}`, name, section: "Esfihas", price: "6,00" }));
    const out = mergeRows(mergeRows([], pizzas), esfihas);
    expect(out.map((r) => [r.name, r.section, r.price])).toEqual([
      ["Calabresa", "Pizzas", "45,00"],
      ["Frango", "Pizzas", "45,00"],
      ["Calabresa (Esfihas)", "Esfihas", "6,00"],
      ["Frango (Esfihas)", "Esfihas", "6,00"],
    ]);
    // a mesma página lida outra vez não repete
    expect(mergeRows(out, esfihas)).toHaveLength(4);
  });

  it("a foto nova não mostra a seção: mesmo preço é o mesmo produto; preço diferente fica na lista para conferir", () => {
    const cur = [row({ name: "Calabresa", section: "Pizzas", price: "45,00" })];
    expect(mergeRows(cur, [row({ name: "Calabresa", section: "Cardápio", price: "45,00" })])).toHaveLength(1);
    expect(mergeRows(cur, [row({ name: "Calabresa", section: "Cardápio", price: "" })])).toHaveLength(1);
    expect(mergeRows(cur, [row({ name: "Calabresa", section: "Cardápio", price: "6,00" })]).map((r) => r.name)).toEqual(["Calabresa", "Calabresa (Cardápio)"]);
  });

  it("lista recuperada do rascunho: a leitura nova não repete as chaves dela", () => {
    const guardada = mergeRows([], [row({ key: "r0", name: "Bolo" }), row({ key: "r1", name: "Torta" })]);
    const out = mergeRows(guardada, [row({ key: "r0", name: "Pudim" }), row({ key: "r1", name: "Pavê" })]);
    expect(new Set(out.map((r) => r.key)).size).toBe(4);
  });
});

describe("mergeReading", () => {
  const merge = (cur: Partial<PhotoRow>, over: Partial<PhotoRow>, kept: string[] = []) => mergeReading({ items: [row(cur)], groups: [] }, { items: [row(over)], groups: [] }, kept).items;
  it("outro preço para um item que já está na lista vira pergunta, e o da lista fica", () => {
    expect(merge({}, { price: "20,00" })).toEqual([row({ alt: "20,00", unsure: true })]);
    expect(merge({ price: "" }, {})).toEqual([row({ unsure: true })]);
    expect(merge({}, {})).toEqual([row()]);
    expect(merge({}, { price: "20,00" }, ["r0"])).toEqual([row()]);
  });
  it("terceiro preço e linha sem nome entram como linhas novas", () => {
    expect(merge({ alt: "20,00" }, { price: "21,00" }).map((r) => [r.name, r.price])).toEqual([["X-Burger", "18,90"], ["X-Burger (Lanches)", "21,00"]]);
    expect(merge({ name: "" }, { name: "" })).toHaveLength(2);
  });
});

describe("repeatedKeys", () => {
  it("acha o que aparece mais de uma vez", () => {
    expect([...repeatedKeys(["pao", "bolo", "pao", "pao"])]).toEqual(["pao"]);
  });
});

describe("groupRows", () => {
  it("linha sem seção numa loja que não é de comida fica em Catálogo", () => {
    expect(groupRows([{ key: "a", section: "" }] as PhotoRow[], null, "Catálogo").map(([s]) => s)).toEqual(["Catálogo"]);
  });

  const rows = [row({ key: "a", section: "Lanches" }), row({ key: "b", section: "" }), row({ key: "c", section: "Lanches " })];
  it("agrupa pela seção; em branco cai em Cardápio", () => {
    expect(groupRows(rows, null).map(([s, l]) => [s, l.map((r) => r.key)])).toEqual([["Lanches", ["a", "c"]], ["Cardápio", ["b"]]]);
  });
  it("a linha em edição fica no grupo onde estava até sair dela", () => {
    const typing = rows.map((r) => (r.key === "b" ? { ...r, section: "Be" } : r));
    const held = groupRows(typing, { key: "b", section: "" });
    expect(held.map(([s]) => s)).toEqual(["Lanches", "Cardápio"]);
    // o texto digitado já está na linha: salvar no meio grava o que está na tela
    expect(held[1][1][0].section).toBe("Be");
    expect(groupRows(typing, null).map(([s]) => s)).toEqual(["Lanches", "Be"]);
  });
});
