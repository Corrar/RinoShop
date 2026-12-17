import { describe, expect, it } from "vitest";
import { STOPWORDS } from "@/lib/search-text";
import { SERVED_CITIES } from "@/lib/served-cities";
import { normalize } from "@/lib/utils";

describe("busca ignora o nome das cidades atendidas", () => {
  // "pizza parapuã" tem que achar pizza, não exigir a palavra "parapua" no produto
  it.each(SERVED_CITIES.map((c) => [c.name]))("%s é palavra vazia", (name) => {
    for (const w of normalize(name).split(/\s+/)) expect(STOPWORDS.has(w)).toBe(true);
  });
});
