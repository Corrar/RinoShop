/** O conferente e a loja de roupa: peça com tamanho ou cor marcados não recebe aviso nem vai para a IA. */
import { describe, expect, it } from "vitest";
import { catalogExamples } from "@/lib/catalog-examples";
import { checkRules } from "@/lib/item-check/rules";
import { draftOf } from "@/lib/item-check/types";
import { axisGroup, presetSizes } from "@/lib/variants";
import { notePlaceholder } from "@/lib/verticals";

const SIZE = axisGroup("size", presetSizes[0].sizes.slice(1, 4));
const COLOR = axisGroup("color", [{ id: "az", name: "Azul" }, { id: "pr", name: "Preto" }]);
const check = (name: string, description: string, options: unknown[] = []) =>
  checkRules(draftOf({ name, description, price: 8000, priceType: "FIXED", measure: null, options, questions: [] } as unknown as Parameters<typeof draftOf>[0], "fashion"));
const FINE = { verdict: { ok: true }, doubtful: false };

describe("peça com variação", () => {
  it.each([
    ["Vestido floral", "Nas cores azul, preto e verde"],
    ["Vestido floral", "P R$ 80 / M R$ 90 / G R$ 100"],
    ["Blusa", "Modelos sortidos: lisa, listrada ou floral"],
    ["Vestido de festa", "Valor a combinar, estampas variadas"],
    ["Calça jeans", "Tamanhos do 36 ao 46"],
    ["Conjunto blusa e calça", "Tamanhos P, M e G, várias cores"],
  ])("%s (%s) está certa como está", (name, description) => {
    for (const options of [[SIZE], [COLOR], [SIZE, COLOR]]) expect(check(name, description, options)).toEqual(FINE);
  });
  it("sem o eixo, a conferência continua valendo", () => {
    expect(check("Blusa", "Modelos sortidos: lisa, listrada ou floral").verdict.ok).toBe(false);
  });
});

describe("peça de um tamanho só", () => {
  it.each(["Tamanho M", "Tamanho M. Peça única", "Tamanho 38, veste bem", "Tamanho único"])("“%s” não é lista de escolha", (d) => expect(check("Vestido floral", d)).toEqual(FINE));
  it.each(["Tamanho P, M e G", "Tamanho P ao G", "Tamanho P/M"])("“%s” ainda merece ser olhada", (d) => {
    const r = check("Vestido floral", d);
    expect(!r.verdict.ok || r.doubtful).toBe(true);
  });
});

describe("exemplos da loja de roupa", () => {
  it("o combo de exemplo só tem o que pode entrar em combo, e a observação não pede o tamanho de novo", () => {
    for (const slug of ["moda", "calcados"]) expect(catalogExamples({ kind: "fashion", categorySlug: slug }).combo).not.toMatch(/camiseta|bermuda|calça|vestido|tênis|sandália/i);
    for (const short of [true, false]) expect(notePlaceholder("fashion", short)).not.toMatch(/tamanho|cor\b/i);
  });
});
