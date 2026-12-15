import { describe, expect, it } from "vitest";
import { isNoiseSearch } from "@/lib/search-noise";
import { normalize } from "@/lib/utils";

const noise = (q: string) => isNoiseSearch(normalize(q));

describe("buscas sem sentido", () => {
  it("descarta teclado apertado, repetição e termo enorme", () => {
    for (const q of ["Aaaaaaaaaaaaaaaaaaaa", "kkkkkk", "asdfgh", "qwerty", "xzqwrt", "12345", "!!!", "a".repeat(60), "pizza ".repeat(10)])
      expect(noise(q), q).toBe(true);
  });
  it("mantém buscas de verdade", () => {
    for (const q of ["Lanche", "Farmácia", "Pizza", "açaí", "x-tudo", "pão de queijo", "bolo de pote", "ração", "eletricista", "chopp", "mdf", "farmácia 24h", "fralda geriátrica", "cerveja"])
      expect(noise(q), q).toBe(false);
  });
});
