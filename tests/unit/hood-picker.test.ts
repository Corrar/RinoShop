import { describe, expect, it } from "vitest";
import { exactHood, hoodScore } from "@/components/painel/hood-picker";

const LIST = ["Centro", "Jardim América", "Jardim Bela Vista", "Vila Nova", "Parque das Flores", "São José"];
const search = (q: string) =>
  LIST.map((n, i) => ({ n, i, s: hoodScore(n, q) }))
    .filter((x) => x.s != null)
    .sort((a, b) => a.s! - b.s! || a.i - b.i)
    .map((x) => x.n);

describe("busca de bairro", () => {
  it("ignora acento e maiúscula", () => {
    expect(search("sao j")).toEqual(["São José"]);
    expect(search("CENT")).toEqual(["Centro"]);
  });
  it("entende abreviações comuns", () => {
    expect(search("jd")).toEqual(["Jardim América", "Jardim Bela Vista"]);
    expect(search("vl nova")).toEqual(["Vila Nova"]);
    expect(search("pq flores")).toEqual(["Parque das Flores"]);
  });
  it("acha pelo começo de qualquer palavra", () => {
    expect(search("bela")).toEqual(["Jardim Bela Vista"]);
    expect(search("nova")).toEqual(["Vila Nova"]);
  });
  it("não acha o que não existe", () => {
    expect(search("água limpa")).toEqual([]);
  });
  it("devolve a grafia da lista para texto igual", () => {
    expect(exactHood(LIST, "  jardim america ")).toBe("Jardim América");
    expect(exactHood(LIST, "jardim")).toBeUndefined();
  });
});
