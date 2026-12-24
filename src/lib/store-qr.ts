import "server-only";
import QRCode from "qrcode";
import sharp from "sharp";
import { INK } from "./og";

/**
 * QR code com a cara da loja: módulos arredondados que se juntam, na cor tirada da logo, com a logo
 * no centro. Correção de erro alta (H): o centro pode ficar coberto sem atrapalhar a leitura
 * (tests/unit/store-qr.test.ts lê o cartaz pronto).
 */

type Rgb = [number, number, number];
const toLin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const toHex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const fromHex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;

/** contraste com o papel branco (1 a 21) */
export function contrastOnWhite(hex: string): number {
  const [r, g, b] = fromHex(hex).map(toLin);
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/**
 * Leva a cor da loja a um tom que imprime bem no branco e a câmera lê com folga. Só escurecer deixa o
 * rosa apagado e o amarelo esverdeado: aqui o tom claro ganha cor e o amarelo caminha para o laranja.
 */
export function deepen(hex: string, min = 5.5): string {
  if (contrastOnWhite(hex) >= min) return hex;
  const c = fromHex(hex);
  const { hue, chroma } = hueChroma(c);
  // cinza claro não tem tom para realçar: vira preto
  if (chroma < 0.1) return INK;
  const h = hue > 24 && hue < 75 ? 24 : hue;
  for (let l = 0.6; l > 0.1; l -= 0.01) {
    const out = fromHsl(h, 0.78, l);
    if (contrastOnWhite(out) >= min) return out;
  }
  return INK;
}

function fromHsl(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const f = (n: number) => l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return toHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

function hueChroma([r, g, b]: Rgb): { hue: number; chroma: number } {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return { hue: 0, chroma: 0 };
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { hue: h * 60, chroma: d / 255 };
}

const BINS = 18;
const SIDE = 72;

/**
 * Cor da peça e fundo da logo. A cor sai da própria logo (a cadastrada muitas vezes não combina com
 * ela): o tom que mais aparece, com preferência pelos que já são escuros o bastante para imprimir.
 * Logo preta ou sem cor fica em preto; sem logo ou sem leitura, vale a cor da loja.
 */
export async function storeMark(image: Buffer | null, brandColor: string): Promise<{ color: string; background: string }> {
  const own = deepen(brandColor);
  if (!image) return { color: own, background: own };
  try {
    const { data, info } = await sharp(image).resize(SIDE, SIDE, { fit: "cover" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const bins = Array.from({ length: BINS }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
    let area = 0, seen = 0, dark = 0, white = 0, vivid = 0;
    for (let p = 0; p < SIDE * SIDE; p++) {
      const x = (p % SIDE) - SIDE / 2 + 0.5, y = Math.floor(p / SIDE) - SIDE / 2 + 0.5;
      // a logo aparece redonda: o canto não conta
      if (x * x + y * y > (SIDE / 2) ** 2) continue;
      area++;
      const i = p * info.channels;
      if (data[i + 3] < 128) continue;
      seen++;
      const c: Rgb = [data[i], data[i + 1], data[i + 2]];
      const { hue, chroma } = hueChroma(c);
      if (chroma < 0.16) {
        if (Math.max(...c) < 70) dark++;
        if (Math.min(...c) > 215) white++;
        continue;
      }
      vivid++;
      // amarelo e pastel costumam ser fundo; o tom escuro da logo é o que imprime bem
      const contrast = contrastOnWhite(toHex(c));
      const w = chroma * (contrast >= 4.5 ? 4 : contrast >= 2.5 ? 1 : 0.4);
      const bin = bins[Math.floor(hue / (360 / BINS)) % BINS];
      bin.w += w;
      bin.r += c[0] * w;
      bin.g += c[1] * w;
      bin.b += c[2] * w;
    }
    // desenho branco com fundo transparente: some no branco, então ganha a cor da loja atrás
    if (seen < area * 0.8 && white > seen * 0.85) return { color: own, background: own };
    if (dark > seen * 0.45 || vivid < seen * 0.03) return { color: INK, background: "#FFFFFF" };
    const best = bins.reduce((a, b) => (b.w > a.w ? b : a));
    return { color: deepen(toHex([best.r / best.w, best.g / best.w, best.b / best.w])), background: "#FFFFFF" };
  } catch {
    return { color: own, background: own };
  }
}

/** canto arredondado só onde não há vizinho: módulos encostados viram uma forma contínua */
function modulePath(x: number, y: number, n: { t: boolean; r: boolean; b: boolean; l: boolean }): string {
  const R = 0.5;
  const tl = n.t || n.l ? 0 : R, tr = n.t || n.r ? 0 : R, br = n.b || n.r ? 0 : R, bl = n.b || n.l ? 0 : R;
  const arc = (r: number, ex: number, ey: number) => (r ? `A${r} ${r} 0 0 1 ${ex} ${ey}` : "");
  return `M${x + tl} ${y}H${x + 1 - tr}${arc(tr, x + 1, y + tr)}V${y + 1 - br}${arc(br, x + 1 - br, y + 1)}H${x + bl}${arc(bl, x, y + 1 - bl)}V${y + tl}${arc(tl, x + tl, y)}Z`;
}

/** lado da logo no centro, em fração do lado do código */
export const QR_HOLE = 0.25;

/** SVG do código, sem margem (quem usa deixa 4 módulos de branco em volta). `hole` = fração do lado que a logo ocupa no centro */
export function qrSvg(url: string, color: string, hole = QR_HOLE): string {
  const { data, size } = QRCode.create(url, { errorCorrectionLevel: "H" }).modules;
  const c = size / 2;
  const clear = (size * hole) / 2 + 0.9;
  const eye = (x: number, y: number) => (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);
  const on = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < size && y < size && !eye(x, y) && Math.hypot(x + 0.5 - c, y + 0.5 - c) > clear && Boolean(data[y * size + x]);
  let d = "";
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) if (on(x, y)) d += modulePath(x, y, { t: on(x, y - 1), r: on(x + 1, y), b: on(x, y + 1), l: on(x - 1, y) });
  const eyes = [[0, 0], [size - 7, 0], [0, size - 7]]
    .map(([x, y]) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.9" fill="none" stroke="${color}"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="1.05" fill="${color}"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><path d="${d}" fill="${color}"/>${eyes}</svg>`;
}
