import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Modo escuro: o app é claro por padrão; o escuro vale quando o <html> tem data-theme="dark"
// (escolha do usuário no Perfil). Os tokens de cor trocam de valor e o resto do app continua
// usando as mesmas classes (bg-bg, text-ink, bg-card...).

const css = readFileSync(join(__dirname, "../../src/app/globals.css"), "utf8");

/** pega as variáveis --color-* de um bloco CSS */
function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--color-([a-z0-9-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

/** conteúdo entre as chaves do primeiro bloco que começa em `start` */
function blockAfter(start: number): string {
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(css.indexOf("{", start) + 1, i);
  }
  throw new Error("bloco sem fim");
}

const light = tokens(blockAfter(css.indexOf("@theme {")));
const darkAt = css.indexOf(':root[data-theme="dark"] {');
const dark = darkAt >= 0 ? tokens(blockAfter(darkAt)) : {};

function lum(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// superfícies e textos que precisam de outro valor no escuro
const FLIPPED = ["bg", "side", "card", "sunken", "raised", "hover", "line", "line-2", "fg", "fg-2", "fg-3", "muted", "ink", "on-ink", "coral", "coral-soft", "mint", "mint-soft", "bone", "danger"];

describe("tokens do modo escuro", () => {
  it("existe uma cor para texto sobre o fundo ink (botões pretos)", () => {
    expect(light["on-ink"]).toBe("#ffffff");
  });

  it("todo token de superfície e de texto troca de valor no escuro", () => {
    for (const t of FLIPPED) {
      expect(dark[t], `--color-${t} no escuro`).toBeTruthy();
      expect(dark[t], `--color-${t} igual ao claro`).not.toBe(light[t]);
    }
  });

  it("textos têm contraste AA (4,5:1) sobre o fundo e os cartões no escuro", () => {
    for (const fg of ["fg", "fg-2", "fg-3", "muted", "ink", "coral", "mint", "danger"]) {
      for (const bg of ["bg", "card"]) {
        expect(contrast(dark[fg], dark[bg]), `${fg} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const fg of ["fg-2", "fg-3"]) expect(contrast(dark[fg], dark.sunken), `${fg} sobre sunken`).toBeGreaterThanOrEqual(4.5);
  });

  it("botões pretos viram claros com texto escuro legível", () => {
    expect(contrast(dark["on-ink"], dark.ink)).toBeGreaterThanOrEqual(7);
    expect(contrast(light["on-ink"], light.ink)).toBeGreaterThanOrEqual(7);
  });

  it("botão coral com texto branco segue legível (texto grande/negrito, 3:1)", () => {
    expect(contrast("#ffffff", dark.coral)).toBeGreaterThanOrEqual(3);
  });

  it("o tema do celular sozinho não deixa o app escuro (claro é o padrão)", () => {
    expect(css).not.toMatch(/prefers-color-scheme:\s*dark/);
  });

  it("o navegador recebe color-scheme escuro (campos, barras de rolagem)", () => {
    expect(blockAfter(darkAt)).toMatch(/color-scheme:\s*dark/);
  });

  it("há como forçar o tema claro num trecho (impressão, QR code)", () => {
    const at = css.indexOf(".theme-light");
    expect(at).toBeGreaterThan(-1);
    const block = tokens(blockAfter(at));
    for (const t of FLIPPED) expect(block[t], `.theme-light --color-${t}`).toBe(light[t]);
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

describe("classes que quebrariam no escuro", () => {
  const files = walk(join(__dirname, "../../src"));
  // literal com fundo ink sólido (ou quase) e texto branco: no escuro o ink fica claro e o texto some
  const solidInk = /(^|\s)(?:[a-z-]+:)*bg-ink(?:\/(?:[5-9]\d|100))?(?=\s|$)/;
  const white = /(^|\s)(?:[a-z-]+:)*text-white(?=[\s/]|$)/;

  it("nenhum texto branco sobre fundo ink no mesmo conjunto de classes (use text-on-ink)", () => {
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/"([^"\n]*)"|`([^`]*)`|'([^'\n]*)'/g)) {
        const s = m[1] ?? m[2] ?? m[3] ?? "";
        if (solidInk.test(s) && white.test(s)) bad.push(`${f.split("/src/")[1]}: ${s.slice(0, 90)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("fundos de modal (scrim) ficam pretos nos dois temas", () => {
    const bad = files.filter((f) => /inset-0[^"`]*\bbg-ink\/(?:[1-4]\d)\b/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
});
