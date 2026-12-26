/** Sugestões guardadas na caixa de busca: no app aberto o dia todo, "Fechada" de manhã não pode valer à noite. */
import { describe, expect, it } from "vitest";
import { keptSuggestions } from "@/components/site/use-suggestions";
import type { Suggestions } from "@/lib/search";
import { suggestRequest } from "@/lib/suggest-request";

const MIN = 60_000;
const at = Date.UTC(2026, 11, 26, 14, 0);
const data: Suggestions = { query: "pizza", queries: [], categories: [], stores: [], products: [] };
const { key } = suggestRequest("pizza", "rinopolis");
const kept = new Map([[key, { at, data }]]);

describe("resposta guardada das sugestões", () => {
  it("recém-chegada: mostra na hora, sem perguntar de novo", () => {
    expect(keptSuggestions(kept, key, at)).toEqual({ show: data, ask: false });
    expect(keptSuggestions(kept, suggestRequest(" PIZZA ", "rinopolis").key, at + 59_000)).toEqual({ show: data, ask: false });
  });

  it("antiga: continua na tela, mas pergunta de novo", () => {
    for (const later of [MIN, 5 * MIN, 8 * 60 * MIN]) expect(keptSuggestions(kept, key, at + later), `${later}`).toEqual({ show: data, ask: true });
  });

  it("relógio do celular acertado para trás: pergunta, em vez de confiar por horas", () => {
    expect(keptSuggestions(kept, key, at - 2 * 60 * MIN)).toEqual({ show: data, ask: true });
  });

  it("outra cidade ou outro texto: nada para mostrar, pergunta", () => {
    for (const other of [suggestRequest("pizza", "piacatu").key, suggestRequest("pizz", "rinopolis").key])
      expect(keptSuggestions(kept, other, at), other).toEqual({ show: null, ask: true });
  });
});
