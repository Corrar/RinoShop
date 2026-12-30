/** Papel: só a página da comanda e a do cartaz escondem o resto; todas as outras saem com o conteúdo. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** o que está dentro dos `@media print { ... }` do arquivo */
const blocks = css.split("@media print").slice(1).map((rest) => {
  let depth = 0;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "{") depth++;
    if (rest[i] === "}" && --depth === 0) return rest.slice(rest.indexOf("{") + 1, i);
  }
  return rest;
});
const rules = blocks.join("\n").split("}").map((r) => {
  const [selector, body = ""] = r.split("{");
  return { selector: selector.trim().replace(/\s+/g, " "), body: body.replace(/\s+/g, " ").trim() };
});
const body = (selector: string) => rules.filter((r) => r.selector === selector).map((r) => r.body).join(" ");

describe("impressão", () => {
  it("nenhuma regra apaga página comum: esconder tudo só com a comanda ou o cartaz na tela", () => {
    const hiding = rules.filter((r) => /visibility: hidden|display: none/.test(r.body) && /\*/.test(r.selector));
    expect(hiding).toHaveLength(1);
    expect(hiding[0].selector.startsWith("body:has(.print-area, .print-poster) ")).toBe(true);
  });

  it("o que não é a comanda sai da conta (display), senão o vazio dele vira uma segunda folha", () => {
    const hiding = rules.find((r) => /\*/.test(r.selector) && /display: none/.test(r.body));
    expect(hiding?.body).toContain("display: none !important");
    // as caixas em volta não cortam nem empurram
    const around = rules.find((r) => r.selector.includes("body *:has(.print-area, .print-poster)"));
    for (const rule of ["overflow: visible !important", "min-height: 0 !important", "padding: 0 !important", "transform: none !important", "background: none !important"]) expect(around?.body).toContain(rule);
  });

  it("o contrato usa a folha inteira, com o texto dele: o que está dentro também não some", () => {
    const hiding = rules.find((r) => /\*/.test(r.selector) && /display: none/.test(r.body));
    expect(hiding?.selector).toContain(".print-area *");
    expect(hiding?.selector).toContain(".print-poster *");
    // a comanda é estreita: a folha do contrato não pode levar a classe dela
    const sheet = readFileSync("src/components/motoboy/contract-view.tsx", "utf8");
    expect(sheet).toContain('"print-poster ');
    expect(sheet).not.toContain("print-area");
  });

  it("a comanda cabe na largura do papel de 58 mm", () => {
    const ticket = body(".print-area");
    expect(ticket).toContain("width: 100%");
    expect(ticket).toContain("max-width: 72mm");
    expect(ticket).not.toMatch(/(^|[ ;])width: 72mm|position: absolute/);
  });
});
