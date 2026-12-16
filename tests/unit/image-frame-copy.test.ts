import { describe, expect, it } from "vitest";
import { matteFor, previewMessage } from "@/lib/image-frame/messages";

describe("texto da prévia", () => {
  it("analisando, sugerido e plano B", () => {
    expect(previewMessage("wide", "analyzing")).toMatch(/Ajustando/);
    expect(previewMessage("banner", "suggested")).toBe("Ajustamos para aparecer bem em todas as telas. Confira como fica.");
    // logo inteira no círculo: aí sim, nada cortado
    expect(previewMessage("square", "whole")).toMatch(/inteira, sem cortar nada/);
  });

  it("plano B de capa e banner não promete que nada é cortado", () => {
    for (const kind of ["wide", "banner"] as const) {
      const msg = previewMessage(kind, "whole");
      expect(msg).not.toMatch(/sem cortar/);
      expect(msg).toMatch(/bordas/);
    }
  });
});

describe("fundo para a IA enxergar logo transparente", () => {
  const px = (rgba: [number, number, number, number], n = 10) => {
    const d = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) d.set(rgba, i * 4);
    return d;
  };

  it("logo escura vai sobre branco; logo clara, sobre cinza escuro", () => {
    expect(matteFor(px([20, 20, 20, 255]))).toBe("#ffffff");
    expect(matteFor(px([250, 250, 250, 255]))).toBe("#2b2b2b");
  });

  it("logo de duas cores (parte clara e parte escura): cinza médio, as duas aparecem", () => {
    const d = new Uint8ClampedArray(20 * 4);
    for (let i = 0; i < 20; i++) d.set(i < 8 ? [255, 255, 255, 255] : [15, 15, 15, 255], i * 4);
    expect(matteFor(d)).toBe("#808080");
  });

  it("letra branca sobre ícone colorido (média escura): fundo escuro, a letra não some", () => {
    const d = new Uint8ClampedArray(20 * 4);
    for (let i = 0; i < 20; i++) d.set(i < 5 ? [255, 255, 255, 255] : [200, 40, 40, 255], i * 4);
    expect(matteFor(d)).toBe("#2b2b2b");
  });

  it("ignora o vazio transparente ao medir; tudo vazio fica branco", () => {
    const d = new Uint8ClampedArray(20 * 4);
    for (let i = 0; i < 20; i++) d.set(i < 15 ? [0, 0, 0, 0] : [255, 255, 255, 255], i * 4);
    expect(matteFor(d)).toBe("#2b2b2b");
    expect(matteFor(px([255, 255, 255, 0]))).toBe("#ffffff");
  });
});
