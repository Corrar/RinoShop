import { describe, expect, it } from "vitest";
import { STOPWORDS, tokenize } from "@/lib/search-text";
import { SERVED_CITIES } from "@/lib/served-cities";

describe("busca ignora o nome das cidades atendidas", () => {
  // "pizza parapuã" tem que achar pizza, não exigir a palavra "parapua" no produto
  it.each(SERVED_CITIES.map((c) => [c.name]))("%s é palavra vazia", (name) => {
    expect(tokenize(name).filter((w) => !STOPWORDS.has(w))).toEqual([]);
  });
  it("\"três\" fora do nome da cidade continua valendo na busca", () => {
    expect(tokenize("pizza três queijos").filter((w) => !STOPWORDS.has(w))).toEqual(["pizza", "tres", "queijos"]);
    for (const q of ["pizza 3 lagoas", "pizza três lagoa", "pizza três lag"]) expect(tokenize(q).filter((w) => !STOPWORDS.has(w))).toEqual(["pizza"]);
  });
});
