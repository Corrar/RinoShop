import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/search/suggest/route";
import { suggest } from "@/lib/search";
import { readSuggestions, suggestRequest } from "@/lib/suggest-request";

vi.mock("@/lib/search", () => ({ suggest: vi.fn() }));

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

describe("resposta recusada ou com erro não vira \"sem sugestões\"", () => {
  const empty = { query: "pizza", queries: [], categories: [], stores: [], products: [] };
  const ask = (ip: string) => GET(new NextRequest("http://localhost/api/search/suggest?q=pizza", { headers: { "x-forwarded-for": ip } }));
  beforeEach(() => {
    vi.mocked(suggest).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("a busca que quebrou responde 503, e a caixa não guarda a lista vazia", async () => {
    vi.mocked(suggest).mockRejectedValue(new Error("banco fora"));
    const res = await ask("203.0.113.7");
    expect(res.status).toBe(503);
    expect(await readSuggestions(res)).toBeNull();
  });

  it("limite por minuto (429): a caixa também não guarda", async () => {
    expect(await readSuggestions(Response.json(empty, { status: 429 }))).toBeNull();
  });

  it("resposta boa sem resultado vale e pode ser guardada", async () => {
    vi.mocked(suggest).mockResolvedValue(empty);
    const res = await ask("203.0.113.8");
    expect(res.status).toBe(200);
    expect(await readSuggestions(res)).toEqual(empty);
  });
});
