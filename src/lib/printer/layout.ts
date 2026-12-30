import type { TextSize } from "./config";
import type { Row, RowSize } from "./ticket";

/**
 * Encaixa as linhas no papel. No rolo a altura cresce; na etiqueta, sobrou espaço a letra
 * aumenta (sem quebrar mais linhas); faltou, tenta nesta ordem: diminuir um pouco a letra, tirar logo e
 * rodapé, tirar o resto do que é enfeite, diminuir até o mínimo legível e, se ainda não couber, continuar na
 * próxima etiqueta, com cada item inteiro sempre que der. Nada que a loja precise ler é cortado.
 */

export type Measure = (text: string, px: number, bold: boolean) => number;
export type Piece =
  /** `tall`: quanto a letra estica para cima */
  | { k: "text"; x: number; y: number; text: string; px: number; bold: boolean; white?: boolean; tall?: number }
  | { k: "fill"; x: number; y: number; w: number; h: number }
  | { k: "logo"; x: number; y: number; w: number; h: number }
  | { k: "dash"; y: number };
export type Page = { width: number; height: number; pieces: Piece[] };

/** letra (em pontos) no papel de 58 mm a 203 dpi; a fonte é estreita: na `sm` cabem 32 letras por linha */
const PX: Record<RowSize, number> = { xs: 20, sm: 24, md: 27, mg: 31, lg: 35, xl: 54 };
const TALL = 1.4;
const TEXT: Record<TextSize, number> = { S: 0.86, M: 1, L: 1.2 };
/** menor letra que uma térmica de 203 dpi imprime legível: 2 mm */
const MIN_MM = 2;
/** altura da linha e onde a letra se apoia nela, em relação ao tamanho da letra */
const LEAD = 1.24;
export const BASELINE = 0.97;

type Line = { h: number; pieces: Piece[]; blank?: boolean };
export type LayoutOptions = { width: number; height: number | null; mm: number; text: TextSize; /** vai no alto das etiquetas de continuação */ title: string; /** aviso que se repete junto do título, em faixa */ alert?: string; measure: Measure; /** tamanho da logo já recortada; sem ela, a linha da logo não ocupa nada */ logo?: { w: number; h: number } | null };

/** Papel mais largo ganha letra um pouco maior; mais estreito, um pouco menor */
export function baseScale(width: number, mm: number, text: TextSize) {
  const at203 = (width / mm) * 8;
  return Math.min(1.5, Math.max(0.72, (at203 / 384) ** 0.4)) * TEXT[text] * (mm / 8);
}

/** `rest`: largura da segunda linha em diante, quando é outra */
export function wrap(text: string, max: number, px: number, bold: boolean, measure: Measure, rest = max): string[] {
  const out: string[] = [];
  const room = () => (out.length ? rest : max);
  let line = "";
  for (let word of text.split(/[ \t\r\n]+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined, px, bold) <= room()) {
      line = joined;
      continue;
    }
    if (line) out.push(line);
    // palavra maior que o papel: quebra no meio (por letra inteira, para não partir emoji)
    while (measure(word, px, bold) > room()) {
      const chars = [...word];
      let n = chars.length - 1;
      while (n > 1 && measure(chars.slice(0, n).join(""), px, bold) > room()) n--;
      if (n < 1) break;
      out.push(chars.slice(0, n).join(""));
      word = chars.slice(n).join("");
    }
    line = word;
  }
  if (line) out.push(line);
  return out;
}

/** Tamanho da logo no papel: metade da largura (ou quase toda, se for um letreiro comprido), até 26 mm de altura */
export function logoBox(logo: { w: number; h: number }, width: number, mm: number) {
  const k = Math.min((width * (logo.w > logo.h * 1.8 ? 0.75 : 0.48)) / logo.w, (Math.min(26, (width / mm) * 0.42) * mm) / logo.h, (2 * mm) / 8);
  return { w: Math.max(1, Math.round(logo.w * k)), h: Math.max(1, Math.round(logo.h * k)) };
}

/** Como cada linha da comanda vira linhas no papel. `flat`: papel apertado, a letra não estica */
function liner(rows: readonly Row[], scale: number, o: LayoutOptions, flat = false): (r: Row) => Line[] {
  const { width, mm, measure } = o;
  // o rolo cresce com o pedido: sobra lugar para separar os blocos; na etiqueta cada linha conta
  const airy = o.height === null;
  const size = (s: RowSize) => Math.max(Math.round(MIN_MM * mm), Math.round(PX[s] * scale));
  const stretch = (r: { tall?: boolean }) => (r.tall && !flat ? TALL : 1);
  const lead = (px: number, tall = 1) => Math.round(px * LEAD * tall) + (airy && tall === 1 ? Math.round(2 * scale) : 0);
  const letters = (text: string, x: number, px: number, bold: boolean, tall = 1, y = 0, white = false): Piece => ({ k: "text", x, y, text, px, bold, ...(tall > 1 ? { tall } : {}), ...(white ? { white } : {}) });
  const middle = (w: number) => Math.max(0, Math.round((width - w) / 2));
  // coluna da quantidade: do tamanho da maior ("12x"), igual em todos os itens
  const qty = Math.max(0, ...rows.flatMap((r) => (r.k === "item" ? [measure(`${r.q} `, size(r.s), true)] : [])));
  const inside = (r: { in?: 1 | 2 }, px: number) => Math.round(r.in ? qty + (r.in === 2 ? measure("0", px, false) * 1.5 : 0) : 0);
  const hanging = (t: string, n: number | undefined, px: number, bold: boolean) => (n ? Math.round(measure(t.slice(0, n), px, bold)) : 0);

  /** texto à esquerda (quebra em linhas) e valor à direita, na primeira linha; as seguintes usam a largura toda */
  const pair = (l: string, r: string, x: number, px: number, bold: boolean, tall = 1, { first, inv = false, hang = 0, whole = false }: { first?: Piece; inv?: boolean; hang?: number; whole?: boolean } = {}) => {
    const lines: Line[] = [];
    const space = Math.round(12 * scale);
    const pad = inv ? Math.round(px * 0.3) : 0;
    const max = width - x - 2 * pad;
    const rw = r ? measure(r, px, bold) : 0;
    const longest = Math.max(...l.split(" ").map((w) => measure(w, px, bold)));
    // valor comprido ("a partir de 50,00") não espreme o nome, nem parte o rótulo em dois: desce para a linha de baixo
    const breaks = whole && measure(l, px, bold) <= max && measure(l, px, bold) + rw + space > max;
    const beside = !r || (!breaks && rw + space + Math.min(longest, max * 0.6) <= max && rw <= width * 0.62);
    const h = lead(px, tall);
    wrap(l, r && beside ? max - rw - space : max, px, bold, measure, max - hang).forEach((t, i) => {
      const at = x + (i ? hang : 0);
      lines.push({
        h,
        pieces: [
          ...(first && i === 0 ? [first] : []),
          ...(inv ? [{ k: "fill", x: at, y: 0, w: Math.min(width - at, Math.round(measure(t, px, bold)) + 2 * pad), h } satisfies Piece] : []),
          letters(t, at + pad, px, bold, tall, 0, inv),
          ...(r && beside && i === 0 ? [letters(r, Math.round(width - rw), px, bold, tall)] : []),
        ],
      });
    });
    if (!beside) for (const t of wrap(r, width, px, bold, measure)) lines.push({ h, pieces: [letters(t, Math.max(0, Math.round(width - measure(t, px, bold))), px, bold, tall)] });
    return lines;
  };

  return (r) => {
    if (r.k === "gap" || (r.k === "rule" && r.soft && flat)) return [{ h: Math.round((r.k === "gap" && r.air ? 14 : airy ? 26 : 13) * scale), pieces: [], blank: true }];
    if (r.k === "rule") {
      const h = Math.round((airy ? 42 : 18) * scale);
      return [{ h, pieces: [{ k: "dash", y: Math.round(h / 2) }], blank: true }];
    }
    if (r.k === "logo") {
      if (!o.logo) return [];
      const box = logoBox(o.logo, width, mm);
      return [{ h: box.h + Math.round((airy ? 26 : 14) * scale), pieces: [{ k: "logo", x: middle(box.w), y: 0, ...box }] }];
    }
    const px = size(r.s);
    if (r.k === "text") {
      const [x, tall, bold] = [inside(r, px), stretch(r), Boolean(r.b)];
      const hang = hanging(r.t, r.hang, px, bold);
      return wrap(r.t, width - x, px, bold, measure, width - x - hang).map((t, i) => ({ h: lead(px, tall), pieces: [letters(t, r.center ? middle(measure(t, px, bold)) : x + (i ? hang : 0), px, bold, tall)] }));
    }
    if (r.k === "note") {
      const pad = Math.round(4 * scale);
      const x = Math.max(pad, Math.round(qty));
      // a faixa preta não encosta no que vem antes
      return [...(airy ? [{ h: Math.round(6 * scale), pieces: [] }] : []), ...wrap(r.t, width - x - pad, px, true, measure).map((t, i, parts): Line => {
        const h = lead(px) + 1;
        return { h: h + (i === parts.length - 1 ? Math.round(3 * scale) : 0), pieces: [{ k: "fill", x: x - pad, y: 0, w: Math.min(width - x + pad, Math.round(measure(t, px, true)) + 2 * pad), h }, letters(t, x, px, true, 1, 0, true)] };
      })];
    }
    if (r.k === "band") {
      const tall = stretch(r);
      const pad = Math.round(4 * scale);
      const side = r.fit ? Math.round(px * 0.45) : 2 * pad;
      const parts = wrap(r.t.toLocaleUpperCase("pt-BR"), width - 2 * side, px, true, measure);
      const h = lead(px, tall) * parts.length + (r.fit ? 0 : 2 * pad);
      const w = r.fit ? Math.min(width, Math.round(Math.max(...parts.map((t) => measure(t, px, true)))) + 2 * side) : width;
      const gap = Math.round(3 * scale);
      return [
        {
          h: h + 2 * gap,
          pieces: [{ k: "fill", x: middle(w), y: gap, w, h }, ...parts.map((t, i) => letters(t, middle(measure(t, px, true)), px, true, tall, gap + (r.fit ? 0 : pad) + i * lead(px, tall), true))],
        },
      ];
    }
    if (r.k === "item") return pair(r.t, r.r ?? "", Math.round(qty), px, true, 1, { first: letters(r.q, 0, px, true) });
    return pair(r.l, r.r, inside(r, px), px, Boolean(r.b), stretch(r), { inv: r.inv, hang: hanging(r.l, r.hang, px, Boolean(r.b)), whole: !r.in && !r.inv });
  };
}

const toLines = (rows: readonly Row[], scale: number, o: LayoutOptions, flat = false) => rows.flatMap(liner(rows, scale, o, flat));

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

export function layoutTicket(all: readonly Row[], o: LayoutOptions): Page[] {
  // o respiro é só do rolo: na etiqueta não ocupa lugar nem deixa o TOTAL ir para outra, longe das contas
  const rows = o.height === null ? all : all.filter((r) => !(r.k === "gap" && r.air));
  const base = baseScale(o.width, o.mm, o.text);
  if (o.height === null) return [place(toLines(rows, base, o), o.width, null)];

  const max = o.height;
  // o que sai primeiro: logo, CNPJ e rodapé; depois, o resto do que é enfeite
  const less = rows.filter((r) => r.extra !== "first");
  const slim = rows.filter((r) => !r.extra);
  const tries: [readonly Row[], number][] = [
    ...[1, 0.92].map((f): [readonly Row[], number] => [rows, f]),
    // etiqueta grande: antes de tirar o resto, a letra pode diminuir até 2,6 mm
    ...[1, 0.92, 0.85, 0.77, 0.7].filter((f) => f > 0.8 || PX.sm * base * f >= 2.6 * o.mm).map((f): [readonly Row[], number] => [less, f]),
    ...[1, 0.92, 0.85, 0.77, 0.7, 0.62].map((f): [readonly Row[], number] => [slim, f]),
  ];
  for (const [list, f] of tries) {
    const flat = list === slim;
    const lines = toLines(list, base * f, o, flat);
    if (sum(lines) > max) continue;
    if (f === 1)
      for (const more of [1.6, 1.45, 1.3, 1.15]) {
        const bigger = toLines(list, base * more, o, flat);
        if (bigger.length === lines.length && sum(bigger) <= max) return [place(bigger, o.width, max)];
      }
    return [place(lines, o.width, max)];
  }

  return paginate(slim, base, o, max).map((lines) => place(lines, o.width, max));
}

/** "Obs." que continua na etiqueta seguinte */
const NOTE = "Obs. (cont.): ";
const isBlank = (r: Row) => r.k === "gap" || r.k === "rule";

/**
 * Não coube em uma: continua nas próximas, cada uma com o número do pedido e "parte 2/3". Cada bloco (item com
 * as escolhas, cobrança, endereço) vai inteiro para uma etiqueta; o que é maior que ela repete o nome do item
 * na continuação. Dividir um item também vale se poupar uma etiqueta. Última quase vazia: tenta letra menor.
 */
function paginate(rows: readonly Row[], base: number, o: LayoutOptions, max: number): Line[][] {
  const text = (l: Line) => !l.blank && l.pieces.length > 0;
  let best: Line[][] | null = null;
  for (const f of [0.77, 0.7, 0.62]) {
    for (const tight of [false, true]) {
      const pages = split(rows, base * f, o, max, tight);
      if (!best || pages.length < best.length) best = pages;
    }
    if (!best) continue;
    if (best[best.length - 1].filter(text).length > 3) break;
  }
  return best!;
}

function split(rows: readonly Row[], scale: number, o: LayoutOptions, max: number, tight: boolean): Line[][] {
  const line = liner(rows, scale, o, true);
  /** uma linha só: o que não couber sai com reticências */
  const short = (t: string, px: number, room: number) => {
    if (o.measure(t, px, true) <= room) return t;
    const chars = [...t];
    while (chars.length > 1 && o.measure(`${chars.join("")}…`, px, true) > room) chars.pop();
    return `${chars.join("").trimEnd()}…`;
  };
  const headLine = liner([], scale, o, true);
  const xs = Math.max(Math.round(MIN_MM * o.mm), Math.round(PX.xs * scale));
  const head = (l: string, part: string, inv = false) =>
    headLine({ k: "pair", l: short(l, xs, o.width - o.measure(part, xs, true) - Math.round(12 * scale) - (inv ? 2 * Math.round(xs * 0.3) : 0) - 1), r: part, s: "xs", b: true, inv });
  const room = Math.max(1, max - sum(head(o.title, "parte 9/9")));

  const pages: Line[][] = [[]];
  let used = 0;
  const add = (lines: readonly Line[]) => {
    pages[pages.length - 1].push(...lines);
    used += sum(lines);
  };
  const turn = () => {
    pages.push([]);
    used = 0;
  };

  for (let at = 0; at < rows.length; ) {
    const gaps: Row[] = [];
    while (at < rows.length && isBlank(rows[at])) gaps.push(rows[at++]);
    const block: Row[] = [];
    while (at < rows.length && !isBlank(rows[at])) block.push(rows[at++]);
    if (!block.length) break;
    const parts = block.map(line);
    const space = used ? gaps.flatMap(line) : [];
    const height = sum(parts.flat());
    const item = block.find((r) => r.k === "item");
    if (height <= room && !(tight && item && used + sum(space) + height > room)) {
      if (used + sum(space) + height > room) turn();
      else add(space);
      add(parts.flat());
      continue;
    }

    // maior que a etiqueta (ou que o resto dela): começa nesta se couber o nome com o começo do primeiro detalhe
    if (used) {
      if (used + sum(space) + sum(parts[0]) + sum((parts[1] ?? []).slice(0, 2)) > room) turn();
      else add(space);
    }
    let fresh = !used;
    const again = (i: number) => {
      turn();
      const px = Math.max(Math.round(MIN_MM * o.mm), Math.round(PX.sm * scale));
      if (item && i > 0) add(line({ k: "text", t: short(`${item.q} ${item.t}`, px, o.width - o.measure(" (cont.)", px, true) - 1) + "\u00a0(cont.)", s: "sm", b: true }));
      // e de qual unidade são as escolhas que continuam, se ainda sobrar lugar para elas
      const top = block[i]?.unit ? block.slice(0, i).findLast((r) => r.head) : undefined;
      if (top) {
        const name = line(top.k === "pair" ? { ...top, l: `${top.l}\u00a0(cont.)` } : "t" in top ? { ...top, t: `${top.t}\u00a0(cont.)` } : top);
        if (used + sum(name) + sum(parts[i].slice(0, 1)) <= room) add(name);
      }
      fresh = true;
    };
    block.forEach((r, i) => {
      let lines = parts[i];
      // o nome da unidade vai junto com a primeira escolha dela
      if (r.head && !fresh && used + sum(lines) + sum((parts[i + 1] ?? []).slice(0, 1)) > room) again(i);
      let left = "t" in r ? r.t.replace(/[ \t\r\n]+/g, " ").trim() : "";
      while (used + sum(lines) > room) {
        let n = 0;
        while (n < lines.length && used + sum(lines.slice(0, n + 1)) <= room) n++;
        // texto comprido se divide com pelo menos duas linhas de cada lado
        if (n > 2 && lines.length - n < 2) n--;
        if (!fresh && (n < 2 || lines.length - n < 2)) {
          again(i);
          continue;
        }
        n = Math.max(1, n);
        const now = lines.slice(0, n);
        add(now);
        lines = lines.slice(n);
        if (!lines.length) break;
        if (r.k === "note") {
          for (const l of now) for (const p of l.pieces) if (p.k === "text") left = left.slice(p.text.length).trimStart();
          again(i || 1);
          // etiqueta minúscula: o aviso tomaria a linha toda e o texto não andaria
          const h = lines[0].h;
          if (used + 3 * h <= room && o.measure(NOTE, h, true) < o.width) left = `${NOTE}${left}`;
          lines = line({ ...r, t: left });
        } else again(i || 1);
      }
      if (lines.length) {
        add(lines);
        fresh = false;
      }
    });
  }
  return pages.map((p, i) => [...(i ? head([o.alert, o.title].filter(Boolean).join(" · "), `parte ${i + 1}/${pages.length}`, Boolean(o.alert)) : head("Continua", `parte 1/${pages.length}`)), ...p]);
}
