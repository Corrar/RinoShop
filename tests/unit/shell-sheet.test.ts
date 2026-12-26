/** Folhas Mais e Criar do painel: seguram o Voltar pela mesma regra das outras janelas (window-history.test.ts). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/components/shell/app-shell.tsx", "utf8");

describe("menu do painel no celular", () => {
  it("o Voltar fecha a folha, e o link tocado nela abre a página no lugar dela", () => {
    expect(src).toMatch(/useBackToClose\(openKind != null, close, \{ links: \{ box: root, visit: \(to\) => router\.replace\(to\) \} \}\)/);
  });
  it("\"Pular para o conteúdo\" leva o foco sem criar uma parada a mais no Voltar", () => {
    const skip = src.slice(src.indexOf('href="#conteudo"'), src.indexOf("Pular para o conteúdo"));
    expect(skip).toContain("e.preventDefault()");
    expect(skip).toContain(".focus()");
  });
});
