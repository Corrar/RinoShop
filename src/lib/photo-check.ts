/**
 * Conferência da foto no próprio aparelho, antes de enviar: escura, estourada, pequena ou tremida. É só um aviso, a
 * pessoa decide. A conta usa os pontos da imagem, não olha o que está nela, e nada sai do aparelho.
 */
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };
export type PhotoProblem = "SMALL" | "DARK" | "BRIGHT" | "BLUR";

export const PHOTO_TEXT: Record<PhotoProblem, string> = {
  SMALL: "A foto parece pequena. Pode não dar para ler.",
  DARK: "A foto parece escura. Tente num lugar com mais luz.",
  BRIGHT: "A foto parece clara demais. Tire de perto do reflexo ou do flash.",
  BLUR: "A foto parece tremida ou fora de foco.",
};

/** lado maior da cópia usada na conta: menor que isso, o tremido some junto com o detalhe */
export const CHECK_SIDE = 800;
/** lado maior da foto original que ainda dá para ler */
const MIN_SIDE = 640;
const TILE = 32;
/** quadradinho com menos variação que isto é fundo liso: não diz nada sobre o foco */
const TEXTURE = 100;
/** nítida fica acima de 0,3 e desfocada de não dar para ler abaixo de 0,03 (medido em imagens geradas e do próprio site) */
const SHARP = 0.04;

const at = (sorted: number[], part: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))] ?? 0;
const sort = (list: number[]) => list.sort((a, b) => a - b);

/**
 * Quanto de detalhe fino existe nas partes mais nítidas, numa direção. Dividir pela variação do pedaço tira o peso do
 * contraste; descontar o trecho mais liso tira o grão da câmera.
 */
function detail(gray: Float32Array, w: number, h: number, step: number): number {
  const tiles: { fine: number; spread: number }[] = [];
  for (let ty = 1; ty + TILE < h; ty += TILE)
    for (let tx = 1; tx + TILE < w; tx += TILE) {
      let sum = 0;
      let squares = 0;
      let fine = 0;
      for (let y = ty; y < ty + TILE; y++)
        for (let x = tx; x < tx + TILE; x++) {
          const i = y * w + x;
          const v = gray[i];
          const bend = 2 * v - gray[i - step] - gray[i + step];
          sum += v;
          squares += v * v;
          fine += bend * bend;
        }
      const n = TILE * TILE;
      tiles.push({ fine: fine / n, spread: squares / n - (sum / n) ** 2 });
    }
  const grain = at(sort(tiles.map((t) => t.fine)), 0.1);
  return at(sort(tiles.filter((t) => t.spread > TEXTURE).map((t) => Math.max(0, t.fine - grain) / t.spread)), 0.9);
}

/** O primeiro problema que vale avisar, ou null. `original`: o tamanho da foto antes da cópia menor */
export function photoProblem({ data, width: w, height: h }: Pixels, original: { width: number; height: number }): PhotoProblem | null {
  if (Math.max(original.width, original.height) < MIN_SIDE) return "SMALL";
  const n = w * h;
  const gray = new Float32Array(n);
  let sum = 0;
  let lit = 0;
  let ink = 0;
  for (let i = 0; i < n; i++) {
    const v = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    gray[i] = v;
    sum += v;
    if (v > 120) lit++;
    if (v < 120) ink++;
  }
  // a média sozinha erra: papel iluminado numa mesa preta, e papel branco com letra preta, são fotos boas
  if (sum / n < 50 && lit / n < 0.05) return "DARK";
  if (sum / n > 225 && ink / n < 0.01) return "BRIGHT";
  // na mão que treme só uma direção perde o detalhe: vale a pior das duas
  return Math.min(detail(gray, w, h, 1), detail(gray, w, h, w)) < SHARP ? "BLUR" : null;
}

/** Abre a foto numa cópia pequena e confere. Se o aparelho não conseguir, segue sem aviso: o servidor confere depois */
export async function checkPhoto(file: Blob): Promise<PhotoProblem | null> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      const original = { width: bmp.width, height: bmp.height };
      const s = Math.min(1, CHECK_SIDE / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bmp.width * s));
      canvas.height = Math.max(1, Math.round(bmp.height * s));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      return photoProblem(ctx.getImageData(0, 0, canvas.width, canvas.height), original);
    } finally {
      bmp.close();
    }
  } catch {
    return null;
  }
}
