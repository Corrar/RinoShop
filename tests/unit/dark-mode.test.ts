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
const FLIPPED = [
  "bg", "side", "card", "sunken", "raised", "hover", "line", "line-2", "fg", "fg-2", "fg-3", "muted", "ink", "on-ink",
  "coral", "coral-soft", "coral-deep", "mint", "mint-soft", "mint-deep", "bone", "danger", "danger-deep",
  "amber-soft", "amber-deep", "ember-soft", "ember-deep", "lavender", "lavender-soft", "lavender-deep", "sky-deep", "pink-deep", "rating",
];
/** cor do botão cheio (texto branco em cima): --background-color-*, separada da cor do texto */
function fills(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--background-color-([a-z0-9-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
/** cor `fg` com opacidade `a` sobre `bg` */
function mix(fg: string, bg: string, a: number): string {
  const ch = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [f, b] = [ch(fg), ch(bg)];
  return `#${f.map((v, i) => Math.round(v * a + b[i] * (1 - a)).toString(16).padStart(2, "0")).join("")}`;
}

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

  it("dicas e textos de apoio passam no AA também no claro, nas três superfícies", () => {
    for (const fg of ["fg", "fg-2", "fg-3", "muted", "ink"])
      for (const bg of ["bg", "card", "sunken"]) expect(contrast(light[fg], light[bg]), `${fg} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it("botões pretos viram claros com texto escuro legível", () => {
    expect(contrast(dark["on-ink"], dark.ink)).toBeGreaterThanOrEqual(7);
    expect(contrast(light["on-ink"], light.ink)).toBeGreaterThanOrEqual(7);
  });

  it("botão coral e verde com texto branco passa no AA nos dois temas (o fundo do botão tem cor própria)", () => {
    const [l, d, at] = [fills(blockAfter(css.indexOf("@theme {"))), fills(blockAfter(darkAt)), fills(blockAfter(css.indexOf(".theme-light")))];
    for (const c of ["coral", "mint"]) {
      for (const [name, set] of [["claro", l], ["escuro", d]] as const) expect(contrast("#ffffff", set[c]), `branco sobre ${c} (${name})`).toBeGreaterThanOrEqual(4.5);
      // o botão ainda se destaca do cartão escuro (3:1, regra de componente)
      expect(contrast(d[c], dark.card), `${c} sobre o cartão escuro`).toBeGreaterThanOrEqual(3);
      expect(at[c], `.theme-light --background-color-${c}`).toBe(l[c]);
    }
  });

  it("avisos coloridos: o texto passa no AA sobre o próprio fundo suave, no claro e no escuro", () => {
    for (const [name, t] of [["claro", light], ["escuro", dark]] as const) {
      const ok = (fg: string, bg: string, what: string) => expect(contrast(fg, bg), `${what} (${name})`).toBeGreaterThanOrEqual(4.5);
      for (const c of ["coral", "mint", "amber", "lavender", "ember"]) {
        ok(t.fg, t[`${c}-soft`], `fg sobre ${c}-soft`);
        ok(t.ink, t[`${c}-soft`], `ink sobre ${c}-soft`);
        ok(t[`${c}-deep`], t[`${c}-soft`], `${c}-deep sobre ${c}-soft`);
      }
      for (const c of ["coral", "mint", "lavender"]) ok(t[c], t[`${c}-soft`], `${c} sobre ${c}-soft`);
      for (const c of ["coral-deep", "mint-deep", "amber-deep", "lavender-deep", "danger-deep", "sky-deep", "pink-deep"])
        for (const bg of ["bg", "card", "sunken"]) ok(t[c], t[bg], `${c} sobre ${bg}`);
      ok(t["danger-deep"], mix(t.danger, t.card, 0.15), "danger-deep sobre danger/15");
      ok(t["danger-deep"], mix(t.danger, t.bg, 0.15), "danger-deep sobre danger/15 no fundo da página");
      // etiquetas (Badge) com 15% da cor
      const base = { ...light, ...t };
      ok(t["lavender-deep"], mix(base.lavender, t.card, 0.15), "lavender-deep sobre lavender/15");
      ok(t["sky-deep"], mix(base.sky, t.card, 0.15), "sky-deep sobre sky/15");
      ok(t["pink-deep"], mix(base.pink, t.card, 0.15), "pink-deep sobre pink/15");
    }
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

  /** telas e desenhos que não trocam com o tema (login sempre claro, mapa, conversa de exemplo do WhatsApp...) */
  const FIXED = ["/app/(auth)/", "/components/intro/", "/components/site/store/store-map.tsx", "/components/painel/whatsapp-settings-form.tsx"];
  const swaps = files.filter((f) => !FIXED.some((x) => f.includes(x)));

  it("nenhum fundo claro fixo em aviso ou etiqueta (use amber-soft, lavender-soft, mint-soft, coral-soft)", () => {
    const bad: string[] = [];
    for (const f of swaps)
      for (const m of readFileSync(f, "utf8").matchAll(/(?:^|[\s"'`:])bg-\[(#[0-9a-fA-F]{6})\]/g))
        if (lum(m[1]) > 0.55) bad.push(`${f.split("/src/")[1]}: ${m[0].trim()}`);
    expect(bad).toEqual([]);
  });

  it("nenhum texto com cor escura fixa sobre fundo que troca (use os tons -deep, mint, coral...)", () => {
    // fundos que ficam iguais nos dois temas: âmbar cheio, WhatsApp e afins
    const fixedBg = /bg-(?:amber|white|\[#)/;
    const bad: string[] = [];
    for (const f of swaps)
      for (const m of readFileSync(f, "utf8").matchAll(/"([^"\n]*)"|`([^`]*)`/g)) {
        const s = m[1] ?? m[2] ?? "";
        const c = s.match(/(?:^|\s)text-\[(#[0-9a-fA-F]{6})\]/)?.[1];
        if (c && contrast(c, dark.card) < 4.5 && !fixedBg.test(s)) bad.push(`${f.split("/src/")[1]}: ${c}`);
      }
    expect(bad).toEqual([]);
  });

  it("botão cheio não vai para o preto com o mouse em cima: no escuro o texto dele também é escuro (use hover:bg-ink/90)", () => {
    const bad: string[] = [];
    for (const f of swaps)
      for (const m of readFileSync(f, "utf8").matchAll(/"([^"\n]*)"|`([^`]*)`/g)) {
        const s = m[1] ?? m[2] ?? "";
        if (/\btext-on-ink\b/.test(s) && /hover:bg-black(?![\w/])/.test(s)) bad.push(f.split("/src/")[1]);
      }
    expect(bad).toEqual([]);
  });

  it("degradê claro fixo leva .theme-light junto: o texto por cima não pode clarear com o tema", () => {
    const bad: string[] = [];
    for (const f of swaps)
      for (const m of readFileSync(f, "utf8").matchAll(/"([^"\n]*)"|`([^`]*)`/g)) {
        const s = m[1] ?? m[2] ?? "";
        const stops = s.match(/bg-\[(?:linear|radial)-gradient\(([^\]]*)\)\]/)?.[1].match(/#[0-9a-fA-F]{6}\b/g) ?? [];
        if (stops.length > 0 && stops.every((c) => lum(c) > 0.55) && !/\btheme-light\b/.test(s)) bad.push(`${f.split("/src/")[1]}: ${stops.join(" ")}`);
      }
    expect(bad).toEqual([]);
  });

  it("fundos de modal (scrim) ficam pretos nos dois temas", () => {
    const bad = files.filter((f) => /inset-0[^"`]*\bbg-ink\/(?:[1-4]\d)\b/.test(readFileSync(f, "utf8")));
    expect(bad).toEqual([]);
  });
});
