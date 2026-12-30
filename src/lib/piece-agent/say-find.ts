import { sizeNames, type PieceRow } from "@/components/painel/pieces/list";
import { normalize } from "@/lib/utils";
import { alike, isColor, isGarment, keyOf, KNOWN, LETTERS, near, single, SIZE_WORDS, tokens, type Tok } from "./say-words";

/* ==========================================================================
   Ajudante das peças, o ouvido: acha de qual peça a frase fala. Puro.
   ========================================================================== */

/** Uma peça pronta para a busca */
export type Piece = {
  row: PieceRow;
  /** palavras do nome, na ordem, com os números ("Kit 3 calcinhas") */
  words: Tok[];
  name: ReadonlySet<string>;
  /** as palavras do nome como estão escritas: "Shorts jeans" já é plural */
  raw: ReadonlySet<string>;
  /** o que a peça é: a primeira do nome vale mais que as outras ("Conjunto saia e blusa") */
  main: ReadonlySet<string>;
  heads: ReadonlySet<string>;
  colors: { id: string; keys: string[] }[];
  /** seção e etiquetas */
  extra: ReadonlySet<string>;
  /** nome do tamanho, sem acento → id */
  sizes: ReadonlyMap<string, string>;
  /** "2" na peça que tem "2 anos" e "2 meses": não diz qual */
  vague: ReadonlySet<string>;
};
export type Index = {
  pieces: Piece[];
  byId: ReadonlyMap<string, Piece>;
  /** palavra no singular → a parte que não muda */
  vocab: ReadonlyMap<string, string>;
  keys: ReadonlySet<string>;
  sizes: ReadonlySet<string>;
  /** "saia e blusa" num nome, nas duas ordens: esse "e" não separa dois pedidos */
  glued: ReadonlyMap<string, ReadonlySet<string>>;
  /** "kit 3": o número é do nome, e não quantidade */
  numbers: ReadonlySet<string>;
  names: string[];
};

const textOf = (toks: readonly Tok[]) => toks.flatMap((t) => (t.k === "w" ? [t.s] : []));
const LITTLE = new Set("a o as os de da do das dos em com e para p no na".split(" "));

function pieceOf(row: PieceRow): Piece {
  const words = tokens(row.name);
  const said = textOf(words).filter((w) => !LITTLE.has(w));
  const garments = said.filter(isGarment).map(keyOf);
  const section = textOf(tokens(row.section)).filter((w) => !LITTLE.has(w));
  const first = said.map(keyOf).find((k) => !isColor(k));
  // "Aurora midi", na seção "Vestidos": é um vestido, e também é a "Aurora"
  const main = garments.length ? [garments[0]] : [...section.filter(isGarment).map(keyOf), ...(first ? [first] : [])];
  const sizes = new Map<string, string>();
  for (const s of row.sizes) if (normalize(s.name) && !sizes.has(normalize(s.name))) sizes.set(normalize(s.name), s.id);
  // o nome inteiro de um tamanho vale mais que o jeito curto de outro
  const [full, vague] = [new Set(sizes.keys()), new Set<string>()];
  for (const s of row.sizes)
    for (const k of sizeNames(s.name)) {
      if (full.has(k)) continue;
      if (sizes.has(k) && sizes.get(k) !== s.id) vague.add(k);
      sizes.set(k, s.id);
    }
  vague.forEach((k) => sizes.delete(k));
  return {
    row, words, sizes, vague,
    name: new Set(said.map(keyOf)),
    raw: new Set(said),
    main: new Set(main),
    heads: new Set([...main, ...garments]),
    colors: row.colors.map((c) => ({ id: c.id, keys: textOf(tokens(c.name)).filter((w) => !LITTLE.has(w)).map(keyOf) })),
    extra: new Set([...section, ...textOf(tokens(row.tags)).filter((w) => !LITTLE.has(w))].map(keyOf)),
  };
}

// a mesma linha é lida a cada pausa da digitação
const made = new WeakMap<PieceRow, Piece>();
const indexed = new WeakMap<readonly PieceRow[], Index>();
const readPiece = (row: PieceRow): Piece => {
  const had = made.get(row);
  if (had) return had;
  const p = pieceOf(row);
  made.set(row, p);
  return p;
};

export function indexOf(list: readonly PieceRow[]): Index {
  const had = indexed.get(list);
  if (had) return had;
  const pieces = list.map(readPiece);
  const vocab = new Map<string, string>();
  const sizes = new Set<string>();
  const glued = new Map<string, Set<string>>();
  const numbers = new Set<string>();
  for (const p of pieces) {
    for (const text of [p.row.name, p.row.section, p.row.tags, ...p.row.colors.map((c) => c.name)]) for (const w of textOf(tokens(text))) if (!LITTLE.has(w)) vocab.set(single(w), keyOf(w));
    for (const s of [...p.sizes.keys(), ...p.vague]) sizes.add(s);
    const garments = p.words.flatMap((t) => (t.k === "w" && isGarment(t.s) ? [keyOf(t.s)] : []));
    const glue = (a: string, b: string) => {
      // "conjunto saia e blusa" também é o "conjunto blusa e saia"
      for (const pair of [`${a} ${b}`, `${b} ${a}`]) glued.set(pair, new Set([...(glued.get(pair) ?? []), ...p.main]));
    };
    garments.slice(1).forEach((a, i) => garments.slice(i + 2).forEach((b) => glue(a, b)));
    p.words.forEach((t, i) => {
      const [a, b] = [p.words[i - 1], p.words[i + 1]];
      if (t.k === "n" && a?.k === "w") numbers.add(`${keyOf(a.s)} ${t.n}`);
      if (t.k === "sep" && a?.k === "w" && b?.k === "w") glue(keyOf(a.s), keyOf(b.s));
    });
  }
  const index: Index = { pieces, byId: new Map(pieces.map((p) => [p.row.id, p])), vocab, keys: new Set(vocab.values()), sizes, glued, numbers, names: pieces.map((p) => ` ${normalize(p.row.name)} `) };
  indexed.set(list, index);
  return index;
}

/** É um tamanho, e não uma palavra do nome */
export const isSize = (ix: Index, w: string) => LETTERS.has(w) || (ix.sizes.has(w) && !ix.vocab.has(single(w)));

/* ------------------------------ a palavra da frase ------------------------------ */

export type Word = {
  s: string;
  keys: string[];
  /** outros jeitos de dizer: valem menos que a palavra igual */
  also: string[];
  garment: boolean;
  /** errada, e pode ser mais de uma palavra: não dá para decidir sozinho */
  unsure: boolean;
};

export function readWord(ix: Index, s: string): Word {
  const one = single(s);
  const word = (keys: string[], unsure = false): Word => ({ s, keys, also: alike(s), garment: isGarment(s), unsure });
  const known = s in SIZE_WORDS || KNOWN.has(one) || ix.keys.has(keyOf(s)) || alike(s).some((k) => ix.keys.has(k) || isGarment(k));
  if (known || s.length < 4) return word([keyOf(s)]);
  const max = s.length >= 8 ? 2 : 1;
  let best = max + 1;
  let hits = new Map<string, string>();
  for (const list of [ix.vocab, KNOWN])
    for (const [form, key] of list) {
      if (form.length < 4 || (form[0] !== one[0] && one.length < 6)) continue;
      // "jaens" não é o plural de "jaem"
      const d = Math.min(near(one, form, Math.min(max, best)), s === one ? max + 1 : near(s, form, Math.min(max, best)));
      if (d > max || d > best) continue;
      if (d < best) hits = new Map();
      best = d;
      hits.set(key, form);
    }
  if (!hits.size) return word([keyOf(s)]);
  const forms = [...hits.values()];
  // as duas estão na loja: as outras palavras da frase decidem. Uma que a loja não tem podia ser a certa
  return { s, keys: [...hits.keys()], also: [], garment: forms.some(isGarment), unsure: hits.size > 1 && [...hits.keys()].some((k) => !ix.keys.has(k)) };
}

/** 0 = é a palavra do nome ou uma cor da peça; 1 = parecida, da seção ou das etiquetas; null = não tem a ver */
function fit(p: Piece, w: Word): number | null {
  if (w.garment || w.also.some((k) => isGarment(k))) {
    const at = (keys: string[]) => (keys.some((k) => p.main.has(k)) ? 0 : keys.some((k) => p.heads.has(k)) ? 1 : null);
    const [same, like] = [at(w.keys), at(w.also)];
    return same ?? (like === null ? null : like + 1);
  }
  const at = (keys: string[]) => (keys.some((k) => p.name.has(k) || p.colors.some((c) => c.keys.includes(k))) ? 0 : keys.some((k) => p.extra.has(k)) ? 1 : null);
  const [same, like] = [at(w.keys), at(w.also)];
  if (same !== null || like !== null) return same ?? like! + 1;
  return p.sizes.has(SIZE_WORDS[w.s] ?? "") ? 0 : null;
}

/** Tem a palavra que diz o que é a peça */
export const hasHead = (ix: Index, words: readonly Word[]): boolean =>
  words.some((w) => w.garment || w.also.some((k) => isGarment(k)) || (!w.keys.some(isColor) && ix.pieces.some((p) => w.keys.some((k) => p.main.has(k)))));

/** As peças que têm todas as palavras; das que têm, só as que casam melhor */
export function findPieces(ix: Index, words: readonly Word[], soft: readonly Word[] = []): Piece[] {
  if (!words.length) return [];
  let best = Infinity;
  let found: Piece[] = [];
  for (const p of ix.pieces) {
    let score = 0;
    for (const w of words) {
      const n = fit(p, w);
      if (n === null) {
        score = Infinity;
        break;
      }
      score += n;
    }
    if (score > best || score === Infinity) continue;
    if (score < best) found = [];
    best = score;
    found.push(p);
  }
  // palavra comum que também está num nome ("Vestido noite") ajuda, mas não elimina todas
  const more = found.filter((p) => soft.every((w) => w.keys.some((k) => p.name.has(k))));
  return soft.length && more.length ? more : found;
}

/** As cores da peça que a frase disse; a que casa inteira vale mais ("azul" é "Azul", e não "Azul marinho") */
export function colorsOf(p: Piece, words: readonly Word[]): string[] {
  const has = (k: string) => words.some((w) => w.keys.includes(k) || w.also.includes(k));
  const full = p.colors.filter((c) => c.keys.length && c.keys.every(has));
  if (full.length) {
    const most = Math.max(...full.map((c) => c.keys.length));
    return full.filter((c) => c.keys.length === most).map((c) => c.id);
  }
  const some = p.colors.filter((c) => c.keys.some(has));
  // "azul claro" não é o "Azul escuro": toda palavra de cor dita precisa caber
  const all = some.filter((c) => words.filter((w) => p.colors.some((x) => x.keys.some((k) => w.keys.includes(k)))).every((w) => w.keys.some((k) => c.keys.includes(k))));
  return (all.length ? all : some).map((c) => c.id);
}
