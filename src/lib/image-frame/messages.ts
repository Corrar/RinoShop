import type { CropKind } from "@/lib/image-crop";

/** frase da prévia: analisando, com a sugestão da IA ou com a imagem inteira (sem IA) */
export function previewMessage(kind: CropKind, phase: "analyzing" | "suggested" | "whole"): string {
  if (phase === "analyzing") return "Ajustando sua imagem para caber no app…";
  if (phase === "suggested") return "Ajustamos para aparecer bem em todas as telas. Confira como fica.";
  // a logo inteira cabe no círculo; capa e banner aparecem em caixas de formatos diferentes
  return kind === "square"
    ? "Mostramos a logo inteira, sem cortar nada. Confira como fica."
    : "Usamos a imagem inteira; em algumas telas as bordas podem ficar de fora. Confira como fica.";
}

/**
 * Fundo para mandar uma logo transparente à IA: o vazio vira uma cor que contrasta com o desenho
 * (logo clara some no branco). Mede só os pixels visíveis.
 */
export function matteFor(data: Uint8ClampedArray): "#ffffff" | "#2b2b2b" {
  let sum = 0;
  let n = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    n++;
  }
  return n > 0 && sum / n > 186 ? "#2b2b2b" : "#ffffff";
}
