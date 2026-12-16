import { describe, expect, it } from "vitest";
import { suggestRequest } from "@/lib/suggest-request";

describe("suggestRequest (autocompletar do cabeçalho)", () => {
  it("a mesma busca em outra cidade não reaproveita o cache nem a resposta HTTP", () => {
    const a = suggestRequest(" Pizza ", "rinopolis");
    const b = suggestRequest("pizza", "piacatu");
    expect(a.key).not.toBe(b.key);
    expect(a.url).not.toBe(b.url);
    expect(b.url).toBe("/api/search/suggest?q=pizza&cidade=piacatu");
  });

  it("na mesma cidade, caixa e espaços não mudam a chave", () => {
    expect(suggestRequest(" PIZZA ", "rinopolis").key).toBe(suggestRequest("pizza", "rinopolis").key);
    expect(suggestRequest("açaí & cia", "rinopolis").url).toBe("/api/search/suggest?q=a%C3%A7a%C3%AD%20%26%20cia&cidade=rinopolis");
  });
});
