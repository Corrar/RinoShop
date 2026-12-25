import type { TextSize } from "./config";
import type { Row, RowSize } from "./ticket";

/**
 * Encaixa as linhas no papel. No rolo a altura cresce; na etiqueta, sobrou espaço a letra
 * aumenta (sem quebrar mais linhas); faltou, tenta nesta ordem: diminuir um pouco a letra, tirar o que é enfeite, diminuir até o mínimo legível e, se
 * ainda não couber, continuar na próxima etiqueta. Nada que a loja precise ler é cortado.
 */

export type Measure = (text: string, px: number, bold: boolean) => number;
export type Piece =
  | { k: "text"; x: number; y: number; text: string; px: number; bold: boolean; white?: boolean }
  | { k: "fill"; x: number; y: number; w: number; h: number }
  | { k: "dash"; y: number };
export type Page = { width: number; height: number; pieces: Piece[] };

/** letra (em pontos) no papel de 58 mm a 203 dpi */
const PX: Record<RowSize, number> = { xs: 18, sm: 21, md: 25, lg: 31, xl: 46 };
const TEXT: Record<TextSize, number> = { S: 0.86, M: 1, L: 1.2 };
/** menor letra que uma térmica de 203 dpi imprime legível: 2 mm */
const MIN_MM = 2;

type Line = { h: number; pieces: Piece[]; blank?: boolean };
export type LayoutOptions = { width: number; height: number | null; mm: number; text: TextSize; title: string; measure: Measure };

/** Papel mais largo ganha letra um pouco maior; mais estreito, um pouco menor */
export function baseScale(width: number, mm: number, text: TextSize) {
  const at203 = (width / mm) * 8;
  return Math.min(1.5, Math.max(0.72, (at203 / 384) ** 0.4)) * TEXT[text] * (mm / 8);
}

export function wrap(text: string, max: number, px: number, bold: boolean, measure: Measure): string[] {
  const out: string[] = [];
  let line = "";
  for (let word of text.split(/[ \t\r\n]+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined, px, bold) <= max) {
      line = joined;
      continue;
    }
    if (line) out.push(line);
    // palavra maior que o papel: quebra no meio (por letra inteira, para não partir emoji)
    while (measure(word, px, bold) > max) {
      const chars = [...word];
      let n = chars.length - 1;
      while (n > 1 && measure(chars.slice(0, n).join(""), px, bold) > max) n--;
      if (n < 1) break;
      out.push(chars.slice(0, n).join(""));
      word = chars.slice(n).join("");
    }
    line = word;
  }
  if (line) out.push(line);
  return out;
}

function toLines(rows: readonly Row[], scale: number, o: LayoutOptions): Line[] {
  const { width, mm, measure } = o;
  const size = (s: RowSize) => Math.max(Math.round(MIN_MM * mm), Math.round(PX[s] * scale));
  const lead = (px: number) => Math.round(px * 1.24);
  const lines: Line[] = [];
  const text = (t: string, px: number, bold: boolean, x = 0, center = false) => {
    for (const part of wrap(t, width - x, px, bold, measure))
      lines.push({ h: lead(px), pieces: [{ k: "text", x: center ? Math.max(0, Math.round((width - measure(part, px, bold)) / 2)) : x, y: 0, text: part, px, bold }] });
  };
  for (const r of rows) {
    if (r.k === "gap") lines.push({ h: Math.round(7 * scale), pieces: [], blank: true });
    else if (r.k === "rule") {
      const h = Math.round(17 * scale);
      lines.push({ h, pieces: [{ k: "dash", y: Math.round(h / 2) }], blank: true });
    } else if (r.k === "text") text(r.t, size(r.s), Boolean(r.b), r.indent ? Math.round(16 * scale) : 0, r.center);
    else if (r.k === "band") {
      const px = size(r.s);
      const pad = Math.round(5 * scale);
      const parts = wrap(r.t.toUpperCase(), width - 4 * pad, px, true, measure);
      const h = lead(px) * parts.length + 2 * pad;
      const gap = Math.round(3 * scale);
      lines.push({
        h: h + 2 * gap,
        pieces: [
          { k: "fill", x: 0, y: gap, w: width, h },
          ...parts.map((t, i): Piece => ({ k: "text", x: Math.max(0, Math.round((width - measure(t, px, true)) / 2)), y: gap + pad + i * lead(px), text: t, px, bold: true, white: true })),
        ],
      });
    } else {
      const px = size(r.s);
      const bold = Boolean(r.b);
      const space = Math.round(12 * scale);
      const rw = measure(r.r, px, bold);
      const longest = Math.max(...r.l.split(" ").map((w) => measure(w, px, bold)));
      // valor comprido ("a partir de R$ 50,00") não espreme o nome: desce para a linha de baixo
      const beside = rw + space + Math.min(longest, width * 0.6) <= width && rw <= width * 0.6;
      const left = wrap(r.l, beside ? width - rw - space : width, px, bold, measure);
      left.forEach((t, i) =>
        lines.push({
          h: lead(px),
          pieces: [{ k: "text", x: 0, y: 0, text: t, px, bold }, ...(beside && i === 0 ? [{ k: "text", x: Math.round(width - rw), y: 0, text: r.r, px, bold } satisfies Piece] : [])],
        }),
      );
      if (!beside)
        for (const t of wrap(r.r, width, px, bold, measure))
          lines.push({ h: lead(px), pieces: [{ k: "text", x: Math.max(0, Math.round(width - measure(t, px, bold))), y: 0, text: t, px, bold }] });
    }
  }
  return lines;
}

const sum = (lines: readonly Line[]) => lines.reduce((n, l) => n + l.h, 0);

function place(lines: readonly Line[], width: number, height: number | null): Page {
  let y = 0;
  const pieces: Piece[] = [];
  for (const l of lines) {
    for (const p of l.pieces) pieces.push({ ...p, y: p.y + y });
    y += l.h;
  }
  return { width, height: height ?? Math.max(8, y), pieces };
}

export function layoutTicket(rows: readonly Row[], o: LayoutOptions): Page[] {
  const base = baseScale(o.width, o.mm, o.text);
  if (o.height === null) return [place(toLines(rows, base, o), o.width, null)];

  const max = o.height;
  const slim = rows.filter((r) => !r.extra);
  const tries: [readonly Row[], number][] = [
    ...[1, 0.92, 0.85].map((f): [readonly Row[], number] => [rows, f]),
    ...[1, 0.92, 0.85, 0.77, 0.7, 0.62].map((f): [readonly Row[], number] => [slim, f]),
  ];
  for (const [list, f] of tries) {
    const lines = toLines(list, base * f, o);
    if (sum(lines) > max) continue;
    if (f === 1)
      for (const more of [1.6, 1.45, 1.3, 1.15]) {
        const bigger = toLines(list, base * more, o);
        if (bigger.length === lines.length && sum(bigger) <= max) return [place(bigger, o.width, max)];
      }
    return [place(lines, o.width, max)];
  }

  // não coube em uma: continua nas próximas, cada uma com o número do pedido e "2/3"
  const lines = toLines(slim, base * 0.77, o);
  const head = (l: string, page: string) => toLines([{ k: "pair", l, r: page, s: "xs", b: true }], base * 0.77, o);
  const room = Math.max(1, max - sum(head(o.title, "9/9")));
  const pages: Line[][] = [[]];
  let used = 0;
  for (const l of lines) {
    const page = pages[pages.length - 1];
    if (page.length && used + l.h > room) {
      if (l.blank) continue;
      pages.push([l]);
      used = l.h;
    } else if (page.length || !l.blank) {
      page.push(l);
      used += l.h;
    }
  }
  return pages.map((p, i) => place([...head(i ? o.title : "Continua", `${i + 1}/${pages.length}`), ...p], o.width, max));
}
