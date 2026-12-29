import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A Vercel junta numa função só as rotas de mesma configuração (tempo máximo e opções do vercel.json).
 * O plano atual aceita 12 funções por publicação, e passar disso derruba a publicação inteira depois do build.
 * Fora destas, a Vercel ainda cria umas 3 por conta própria: por isso o teto aqui é 9.
 */
const MAX_GROUPS = 9;

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /^(route|page|layout)\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );

const options: Record<string, object> = JSON.parse(readFileSync("vercel.json", "utf8")).functions;
const groupOf = (file: string) => {
  const seconds = readFileSync(file, "utf8").match(/^export const maxDuration = (\d+)/m)?.[1] ?? "padrão";
  return `${seconds} ${JSON.stringify(options[file] ?? {})}`;
};

describe("funções na Vercel", () => {
  it("cabem no limite do plano", () => {
    expect([...new Set(files("src/app").map(groupOf))].sort().length).toBeLessThanOrEqual(MAX_GROUPS);
  });

  it("as rotas de IA com cancelamento dividem uma função só", () => {
    const ai = Object.keys(options).filter((f) => "supportsCancellation" in options[f]);
    expect(ai).toHaveLength(5);
    expect(new Set(ai.map(groupOf)).size).toBe(1);
  });
});
