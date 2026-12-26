import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * O not-found.tsx de uma pasta aparece DENTRO do layout dela. Quando é o próprio layout que chama
 * notFound() (para a resposta sair com 404 de verdade), só vale o da pasta de cima: no mesmo lugar,
 * o texto feito para o caso nunca é visto e a pessoa recebe o 404 geral.
 */
const APP = fileURLToPath(new URL("../../src/app", import.meta.url));
const guarded = readdirSync(APP, { recursive: true, encoding: "utf8" })
  .filter((f) => /(^|[\\/])layout\.tsx$/.test(f) && /\bnotFound\(\)/.test(readFileSync(join(APP, f), "utf8")))
  .map((f) => dirname(f).replaceAll("\\", "/"));

describe("tela de 'não encontrado' de quem confere no layout", () => {
  it("encontra os layouts que conferem o endereço", () => {
    expect(guarded).toEqual(expect.arrayContaining(["(site)/loja/[slug]", "(site)/categoria/[slug]"]));
  });

  it("não fica na mesma pasta do layout, onde nunca aparece", () => {
    expect(guarded.filter((dir) => existsSync(join(APP, dir, "not-found.tsx")))).toEqual([]);
  });

  it("loja e categoria têm a sua na pasta de cima", () => {
    for (const dir of ["(site)/loja", "(site)/categoria"]) expect(existsSync(join(APP, dir, "not-found.tsx")), dir).toBe(true);
  });
});
