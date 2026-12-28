/** Cor de cada profissional e de cada loja na agenda: estável, sem repetir à toa e legível nos dois temas. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AGENDA_TONES, initialOf, proTones, storeTone, storeTones } from "@/lib/agenda-colors";

const pro = (id: string, name = id) => ({ id, name });

describe("profissionais", () => {
  it("a mesma pessoa fica sempre com a mesma cor, mesmo entrando gente nova", () => {
    const two = proTones([pro("ana"), pro("bia")]);
    const three = proTones([pro("ana"), pro("bia"), pro("caio")]);
    expect(three.ana).toBe(two.ana);
    expect(three.bia).toBe(two.bia);
  });
  it("até 7 pessoas, nenhuma cor repete", () => {
    for (const seed of ["a", "xy", "k9"]) {
      const list = Array.from({ length: 7 }, (_, i) => pro(`${seed}${i}`));
      expect(new Set(Object.values(proTones(list))).size).toBe(7);
    }
  });
  it("10 pessoas (o limite) continuam com cor válida", () => {
    const tones = Object.values(proTones(Array.from({ length: 10 }, (_, i) => pro(`p${i}`))));
    expect(tones).toHaveLength(10);
    expect(tones.every((t) => AGENDA_TONES.includes(t))).toBe(true);
  });
});

describe("lojas", () => {
  it("segue a cor da marca; cinza, preto ou cor inválida viram grafite", () => {
    expect(storeTone("#EE5641")).toBe(1);
    expect(storeTone("#2F80ED")).toBe(5);
    expect(storeTone("#5b1a78")).toBe(6);
    expect(storeTone("#111111")).toBe(8);
    expect(storeTone("azul")).toBe(8);
  });
  it("duas lojas com a mesma cor de marca não se confundem, em qualquer ordem da lista", () => {
    const list = [{ id: "s1", brandColor: "#EE5641" }, { id: "s2", brandColor: "#EE5641" }, { id: "s3", brandColor: "#2F80ED" }];
    const a = storeTones(list);
    expect(new Set(Object.values(a)).size).toBe(3);
    expect(a.s1).toBe(1);
    expect(a.s3).toBe(5);
    expect(storeTones([...list].reverse())).toEqual(a);
  });
});

it("inicial do avatar", () => {
  expect(initialOf("  ana paula")).toBe("A");
  expect(initialOf("Érica")).toBe("É");
  expect(initialOf("")).toBe("?");
});

describe("contraste das cores", () => {
  const css = readFileSync(join(__dirname, "../../src/app/globals.css"), "utf8");
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const read = (selector: string) => {
    const at = css.indexOf(`\n${selector} {`);
    expect(at, selector).toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf("}", at));
    return Object.fromEntries([...block.matchAll(/--ag(-soft|-ink)?:\s*(#[0-9a-f]{6})/g)].map((m) => [m[1]?.slice(1) ?? "base", m[2]])) as { base: string; soft: string; ink: string };
  };
  it.each([
    ["claro", "", "#fbfbfa"],
    ["escuro", ':root[data-theme="dark"] ', "#20201e"],
  ])("tema %s: texto 4,5:1 no bloco e no cartão; barra e ponto 3:1", (_name, prefix, card) => {
    for (const t of AGENDA_TONES) {
      const c = read(`${prefix}[data-agenda="${t}"]`);
      expect(ratio(c.ink, c.soft), `texto ${t}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c.ink, card), `texto ${t} no cartão`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c.base, card), `ponto ${t}`).toBeGreaterThanOrEqual(3);
      expect(ratio(c.base, c.soft), `barra ${t}`).toBeGreaterThanOrEqual(3);
    }
  });
});
