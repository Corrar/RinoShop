import type { PaperDots, PrinterConfig } from "./config";

/**
 * Transforma a imagem da comanda nos comandos da impressora. Vai como imagem (e não como texto)
 * porque cada marca trata acento de um jeito: assim "Pão de açúcar" sai igual em todas.
 */

/** 1 bit por ponto, 8 pontos por byte, 1 = preto */
export type Bitmap = { bytesPerRow: number; height: number; data: Uint8Array };

/** Folhas para a impressão do sistema (Windows): quem fala com a impressora é o driver dela */
export type Sheets = { pages: readonly Bitmap[]; mm: number; /** branco antes da imagem, em pontos (etiqueta) */ top: number };

/**
 * Pedaços da folha, em linhas [de, até): cortados no branco entre um item e outro. O papel do driver pode ser mais curto
 * que o pedido, e sem isso a quebra passaria no meio de uma letra.
 */
export function strips(b: Bitmap, gap = 8): [number, number][] {
  const blank = (y: number) => b.data.subarray(y * b.bytesPerRow, (y + 1) * b.bytesPerRow).every((v) => v === 0);
  const out: [number, number][] = [];
  let from = 0;
  let empty = 0;
  for (let y = 0; y < b.height; y++) {
    if (blank(y)) empty++;
    else {
      if (empty >= gap && y - empty > from) {
        const cut = y - (empty >> 1);
        out.push([from, cut]);
        from = cut;
      }
      empty = 0;
    }
  }
  return b.height > from ? [...out, [from, b.height]] : out;
}

/** RGBA (canvas) → preto e branco. Transparente conta como papel. */
export function toBitmap(rgba: ArrayLike<number>, width: number, height: number): Bitmap {
  const bytesPerRow = Math.ceil(width / 8);
  const data = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const light = (rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114) * (rgba[i + 3] / 255) + (255 - rgba[i + 3]);
      if (light < 150) data[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
    }
  return { bytesPerRow, height, data };
}

export function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const ESC = 0x1b;
const GS = 0x1d;
/** impressora barata tem memória pequena: a imagem vai em faixas */
const BAND = 128;

/** trecho em branco a partir daqui vai numa imagem estreita, sem tinta: menos dados (o Bluetooth é lento) e o mesmo espaço */
const BLANK_MIN = 8;
const BLANK_BYTES = 8;

/** imagem em faixas (GS v 0) */
function raster(data: Uint8Array, bytesPerRow: number): Uint8Array[] {
  const out: Uint8Array[] = [];
  const height = data.length / bytesPerRow;
  for (let y = 0; y < height; y += BAND) {
    const h = Math.min(BAND, height - y);
    out.push(Uint8Array.of(GS, 0x76, 0x30, 0, bytesPerRow & 255, bytesPerRow >> 8, h & 255, h >> 8), data.subarray(y * bytesPerRow, (y + h) * bytesPerRow));
  }
  return out;
}

/** n linhas de papel em branco. Estreita como uma logo pequena, que toda impressora aceita */
const blank = (dots: number, bytesPerRow: number) => {
  const w = Math.min(BLANK_BYTES, bytesPerRow);
  return raster(new Uint8Array(Math.round(dots) * w), w);
};

/**
 * O branco vai desenhado, dentro da imagem e no fim da folha. "Avançar o papel" (ESC J) seria mais curto, mas há
 * impressora portátil que ignora o comando: as linhas saem coladas e o fim do pedido fica preso dentro dela.
 */
export function escpos(pages: readonly Bitmap[], c: Pick<PrinterConfig, "kind" | "cut" | "feed" | "gap">, p: Pick<PaperDots, "mm" | "top">): Uint8Array {
  const parts: Uint8Array[] = [Uint8Array.of(ESC, 0x40, ESC, 0x61, 0x01)];
  for (const b of pages) {
    const w = b.bytesPerRow;
    const blanks = (y: number) => {
      let n = 0;
      while (y + n < b.height && b.data.subarray((y + n) * w, (y + n + 1) * w).every((v) => v === 0)) n++;
      return n;
    };
    if (c.kind === "label") parts.push(...blank(p.top, w));
    for (let y = 0; y < b.height; ) {
      const skip = blanks(y);
      if (skip >= BLANK_MIN) {
        parts.push(...blank(skip, w));
        y += skip;
        continue;
      }
      let end = y;
      for (let n = skip; end < b.height && n < BLANK_MIN; n = blanks(end)) end = Math.min(b.height, end + n + 1);
      parts.push(...raster(b.data.subarray(y * w, end * w), w));
      y = end;
    }
    parts.push(...blank(c.kind === "label" ? p.top + c.gap * p.mm : c.feed * p.mm, w));
    if (c.cut && c.kind === "roll") parts.push(Uint8Array.of(GS, 0x56, 0x42, 0));
  }
  return concat(parts);
}

const ascii = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0));

export function tspl(pages: readonly Bitmap[], c: Pick<PrinterConfig, "kind" | "width" | "height" | "gap" | "feed" | "cut">, p: Pick<PaperDots, "mm" | "left" | "top">): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const b of pages) {
    // rolo contínuo em impressora TSPL: a "etiqueta" tem a altura do pedido e não há espaço entre elas
    const height = c.kind === "label" ? c.height : Math.ceil(b.height / p.mm + c.feed);
    const gap = c.kind === "label" ? c.gap : 0;
    parts.push(
      ascii(`SIZE ${c.width} mm,${height} mm\r\nGAP ${gap} mm,0 mm\r\nDIRECTION 1\r\nCLS\r\nBITMAP ${p.left},${p.top},${b.bytesPerRow},${b.height},0,`),
      // na TSPL o bit 0 é que imprime
      b.data.map((v) => ~v & 255),
      ascii("\r\nPRINT 1,1\r\n"),
    );
  }
  return concat(parts);
}

export const encodePages = (pages: readonly Bitmap[], c: PrinterConfig, p: PaperDots) => (c.lang === "tspl" ? tspl(pages, c, p) : escpos(pages, c, p));
