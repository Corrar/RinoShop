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
  it("a folha do botão + é anunciada como janela", () => {
    const sheet = src.slice(src.indexOf("ref={createRef}"), src.indexOf("{create.title}</h2>"));
    expect(sheet).toContain('role="dialog"');
    expect(sheet).toContain("aria-modal={creating || undefined}");
  });
  it("número branco no vermelho escuro: contraste de pelo menos 4,5", () => {
    expect(src).not.toMatch(/bg-brand px/);
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    expect(1.05 / (lum(/BADGE = "bg-\[(#[0-9a-f]{6})\]/.exec(src)![1]) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
