import "server-only";
import { inflateSync } from "node:zlib";

/**
 * Quantas páginas tem um PDF, sem biblioteca: só para recusar arquivo grande antes de pagar a leitura. Segue a lista de
 * páginas do começo ao fim; na dúvida (senha, pedaço que não abre, lista que não fecha) recusa, e se o arquivo se
 * contradiz vale o maior número. O trabalho tem teto: tudo é lido uma vez só.
 */

export type PdfPages = { ok: true; pages: number } | { ok: false; why: "locked" | "broken" };

/** quanto pode sair, ao todo, dos pedaços comprimidos */
const MAX_INFLATED = 10_000_000;
const MAX_PACKS = 2000;
const MAX_OBJECTS = 100_000;
/** comentários, textos e nomes com código que vale a pena trocar */
const MAX_SWAPS = 500_000;
const MAX_DEPTH = 64;

class Broken extends Error {}

/** o que interessa de cada objeto. `kids` = lista de páginas; `list` = lista solta, que outro objeto pode citar */
type Obj = { page: boolean; node: boolean; kids?: string; list?: string };

const LOCKED = /\/Encrypt\s*(?:\d{1,10}\s+\d{1,5}\s+R|<<)/;
const REF = /(\d{1,10})\s+\d{1,5}\s+R(?![A-Za-z])/g;
/** abre e fecha uma vez, inteiro: objeto cortado no meio não vale */
function whole(dict: string): boolean {
  let deep = 0;
  let closed = false;
  for (const [t] of dict.matchAll(/<<|>>|<[0-9A-Fa-f\s]*>/g)) {
    if (t !== "<<" && t !== ">>") continue;
    if (closed) return false;
    deep += t === "<<" ? 1 : -1;
    if (deep < 0) return false;
    closed = deep === 0;
  }
  return closed;
}

export function pdfPages(file: Buffer): PdfPages {
  if (file.subarray(0, 5).toString("latin1") !== "%PDF-") return { ok: false, why: "broken" };
  const text = file.toString("latin1");
  try {
    const pages = count(file, text);
    if (LOCKED.test(text)) return { ok: false, why: "locked" };
    return pages ? { ok: true, pages } : { ok: false, why: "broken" };
  } catch (e) {
    if (!(e instanceof Broken)) throw e;
    // com senha, os pedaços também não abrem
    return { ok: false, why: LOCKED.test(text) ? "locked" : "broken" };
  }
}

function count(file: Buffer, text: string): number {
  /** por número: a página gravada de novo numa atualização do arquivo é a mesma */
  const pages = new Set<number>();
  /** todas as versões de cada objeto: qual delas vale depende do leitor */
  const objs = new Map<number, Obj[]>();
  const roots = new Set<number>();
  let most = 0;
  let [seen, swaps, packs, room] = [0, 0, 0, MAX_INFLATED];

  /** o objeto sem comentários nem textos e com os nomes por extenso ("/P#61ge"); `stream` = onde começam os dados, ou -1 */
  const tidy = (s: string, from: number, to: number): { dict: string; stream: number } => {
    let dict = "";
    let [start, i] = [from, from];
    const swap = (put: string, next: number) => {
      if (++swaps > MAX_SWAPS) throw new Broken();
      dict += s.slice(start, i) + put;
      start = i = next;
    };
    while (i < to) {
      const c = s.charCodeAt(i);
      if (c === 0x25) {
        let e = i + 1;
        while (e < to && s.charCodeAt(e) !== 0x0a && s.charCodeAt(e) !== 0x0d) e++;
        swap(" ", e);
      } else if (c === 0x28) {
        let [e, deep] = [i + 1, 1];
        for (; e < to && deep; e++) {
          const x = s.charCodeAt(e);
          if (x === 0x5c) e++;
          else if (x === 0x28) deep++;
          else if (x === 0x29) deep--;
        }
        swap("()", Math.min(e, to));
      } else if (c === 0x23) {
        const letter = String.fromCharCode(parseInt(s.slice(i + 1, i + 3), 16) || 0);
        if (/[A-Za-z]/.test(letter)) swap(letter, i + 3);
        else i++;
      } else if (c === 0x73 && s.startsWith("stream", i) && /\s/.test(s[i + 6] ?? "") && !/[A-Za-z0-9/_]/.test(s[i - 1] ?? "")) return { dict: dict + s.slice(start, i), stream: i };
      else i++;
    }
    return { dict: dict + s.slice(start, to), stream: -1 };
  };

  const see = (n: number, dict: string) => {
    if (++seen > MAX_OBJECTS) throw new Broken();
    const page = /\/Type\s*\/Page(?![A-Za-z])/.test(dict);
    const at = dict.search(/\/Kids(?![A-Za-z])/);
    const node = /\/Type\s*\/Pages(?![A-Za-z])/.test(dict) || (at >= 0 && /\/Count(?![A-Za-z])/.test(dict));
    if (page) pages.add(n);
    if (node) for (const [, v] of dict.matchAll(/\/Count\s+(\d{1,9})/g)) most = Math.max(most, Number(v));
    const from = [...dict.matchAll(/\/Pages\s+(\d{1,10})\s+\d{1,5}\s+R/g)].map(([, v]) => Number(v));
    // uma vez por objeto: um arquivo malicioso repete a citação milhares de vezes
    const ok = (page || at >= 0 || node || from.length > 0) && whole(dict);
    if (from.length && !ok) throw new Broken();
    for (const v of from) roots.add(v);
    const obj: Obj = { page, node };
    if (page || node || at >= 0) {
      if (!ok) obj.page = obj.node = false;
      if (at >= 0) {
        const rest = dict.slice(at + 5).trimStart();
        const end = rest[0] === "[" ? rest.indexOf("]") + 1 : (/^\d{1,10}\s+\d{1,5}\s+R/.exec(rest)?.[0].length ?? 0);
        // sem fim, cortada ou duas listas: não dá para seguir
        obj.kids = ok && end && !/\/Kids(?![A-Za-z])/.test(rest.slice(end)) ? rest.slice(0, end) : "?";
      }
    } else if (/^\s*\[/.test(dict)) obj.list = dict;
    const all = objs.get(n);
    if (all) all.push(obj);
    else objs.set(n, [obj]);
  };

  // "12 0 obj … endobj": uma passada só, de "obj" em "obj"
  let open: { n: number; from: number } | null = null;
  const close = (to: number) => {
    if (!open) return;
    const { n, from } = open;
    open = null;
    const { dict, stream } = tidy(text, from, to);
    see(n, dict);
    if (stream < 0 || !(/\/Type\s*\/ObjStm(?![A-Za-z])/.test(dict) || (/\/First\s/.test(dict) && /\/N\s/.test(dict)))) return;
    // objetos dentro de um pedaço comprimido (PDF 1.5 em diante)
    if (++packs > MAX_PACKS) throw new Broken();
    let start = stream + 6;
    if (file[start] === 0x0d) start++;
    if (file[start] === 0x0a) start++;
    const stop = text.slice(stream, to).lastIndexOf("endstream");
    const raw = file.subarray(start, stop > 0 ? stream + stop : to);
    let body: string;
    try {
      const out = /\/Filter/.test(dict) ? inflateSync(raw, { maxOutputLength: Math.max(1, room) }) : raw;
      room -= out.length;
      body = out.toString("latin1");
    } catch {
      throw new Broken();
    }
    if (room <= 0) throw new Broken();
    const first = [...dict.matchAll(/\/First\s+(\d{1,9})(?!\d|\s+\d+\s+R)/g)];
    const size = first.length === 1 ? Number(first[0][1]) : NaN;
    // "número posição" de cada objeto: umas 20 letras por par
    if (!(size <= body.length && size <= MAX_OBJECTS * 20)) throw new Broken();
    const head = body.slice(0, size).trim().split(/\s+/).map(Number);
    if (head.length % 2 || seen + head.length / 2 > MAX_OBJECTS || head.some((x) => !Number.isInteger(x) || x < 0)) throw new Broken();
    const parts = Array.from({ length: head.length / 2 }, (_, i) => ({ n: head[i * 2], at: size + head[i * 2 + 1] })).sort((a, b) => a.at - b.at);
    // cada pedaço vai até o próximo: ninguém é lido duas vezes
    parts.forEach((p, i) => see(p.n, tidy(body, Math.min(p.at, body.length), parts[i + 1]?.at ?? body.length).dict));
  };
  for (let at = text.indexOf("obj"); at >= 0; at = text.indexOf("obj", at + 3)) {
    const before = text.slice(Math.max(0, at - 24), at);
    const head = /(?:^|[^\d])(\d{1,10})\s+\d{1,5}\s*$/.exec(before);
    if (!head && !before.endsWith("end")) {
      // começo de objeto sem o número do lado
      if (/(?:^|[\r\n])\s*$/.test(before) && /[\s<%[(/]/.test(text[at + 3] ?? "")) throw new Broken();
      continue;
    }
    close(head ? at : at - 3);
    if (head) open = { n: Number(head[1]), from: at + 3 };
  }
  close(text.length);

  /** quantas páginas há daqui para baixo; "open" = está sendo contado agora (a lista deu a volta) */
  const done = new Map<number, number | "open">();
  let walked = 0;
  const below = (n: number, depth: number): number => {
    const known = done.get(n);
    if (known === "open" || depth > MAX_DEPTH) throw new Broken();
    if (known != null) return known;
    done.set(n, "open");
    let total = 0;
    const all = objs.get(n);
    if (!all) throw new Broken();
    for (const o of all) {
      if (o.kids == null && !o.page && !o.node) throw new Broken();
      total = Math.max(total, o.kids != null ? sum(o.kids, depth) : o.page ? 1 : 0);
    }
    done.set(n, total);
    return total;
  };
  const sum = (list: string, depth: number): number => {
    if (list[0] !== "[") {
      const lists = objs.get(Number(/^\d+/.exec(list)?.[0] ?? NaN));
      if (!lists || (walked += lists.length) > MAX_INFLATED) throw new Broken();
      return lists.reduce((top, o) => Math.max(top, sum(o.list?.trim() || "?", depth)), 0);
    }
    // a mesma lista citada por muitos também cansa
    if ((walked += list.length) > MAX_INFLATED || !list.endsWith("]") || list.slice(1, -1).replace(REF, "").trim()) throw new Broken();
    let total = 0;
    for (const [, n] of list.matchAll(REF)) total += below(Number(n), depth + 1);
    return total;
  };
  if (!roots.size) throw new Broken();
  for (const n of roots) most = Math.max(most, below(n, 0));
  return Math.max(pages.size, most);
}
