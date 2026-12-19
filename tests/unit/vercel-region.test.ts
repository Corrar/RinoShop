import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * O banco de produção (Neon, projeto Vitraa) fica em us-east-1 (Virgínia). As funções
 * precisam rodar na mesma região: cada consulta ao banco a partir de São Paulo (gru1)
 * custa ~120 ms de ida e volta, e uma página faz várias.
 */
describe("região das funções na Vercel", () => {
  it("fica junto do banco (iad1, us-east-1)", () => {
    const cfg = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as { regions?: string[] };
    expect(cfg.regions).toEqual(["iad1"]);
  });
});
