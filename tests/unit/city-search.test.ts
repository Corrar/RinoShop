import { describe, expect, it } from "vitest";
import rows from "@/data/municipios.json";
import { searchCities, HOME_CITY, type CityRow } from "@/lib/city-search";

const LIST = rows as CityRow[];
const names = (q: string, n = 5) => searchCities(LIST, q, n).map((r) => `${r[1]}-${r[2]}`);

describe("busca de cidades", () => {
  it("tem todos os municípios do IBGE", () => {
    expect(LIST.length).toBeGreaterThan(5500);
    expect(LIST.find((r) => r[0] === HOME_CITY.id)?.[1]).toBe("Rinópolis");
  });
  it("sem texto, sugere a região do app com Rinópolis primeiro", () => {
    const near = names("", 50);
    expect(near[0]).toBe("Rinópolis-SP");
    expect(near).toContain("Tupã-SP");
  });
  it("ignora acento e prioriza o estado do app", () => {
    expect(names("tupa")[0]).toBe("Tupã-SP");
    expect(names("sao jose do rio p", 2).sort()).toEqual(["São José do Rio Pardo-SP", "São José do Rio Preto-SP"]);
  });
  it("aceita a sigla do estado no fim", () => {
    expect(names("bonito ms")).toEqual(["Bonito-MS"]);
  });
  it("acha por palavras na ordem", () => {
    expect(names("s jose rio preto")[0]).toBe("São José do Rio Preto-SP");
  });
});
