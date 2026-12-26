import { isNoiseSearch } from "./search-noise";
import { STOPWORDS, SYNONYMS, stem, tokenize } from "./search-text";

/**
 * "Buscas populares" ("Em alta") aparecem para todo mundo: o texto vem de quem digitou.
 * Para ninguém conseguir pôr palavrão, ofensa ou golpe ali, um termo só vira popular quando:
 * - várias pessoas diferentes buscaram (a consulta no banco já conta visitantes distintos);
 * - não é ruído (search-noise) nem está na lista de bloqueio abaixo;
 * - TODAS as palavras existem hoje nas lojas da cidade (antes bastava uma: "pizza <ofensa>" passava);
 * - o admin não escondeu o termo (tabela HiddenSearchTerm).
 */

/** Palavrões, ofensas e termos de golpe, já sem acento. Palavra inteira. */
const BLOCKED_WORDS = new Set(
  (
    "porra caralho caralha buceta boceta xoxota xereca puta puto putas putos putaria merda bosta cu cuzao cuzona " +
    "foda foder fodase fodido fodida fdp vsf pqp tnc krl crl viado viadinho sapatao traveco arrombado arrombada " +
    "otario otaria babaca vagabundo vagabunda corno corna retardado retardada mongol nazista nazi hitler " +
    "estupro estuprador pedofilo pedofila pedofilia punheta siririca boquete cacete piroca pica " +
    "sexo porno porn xvideos nude nudes cocaina maconha crack droga golpe golpista fraude " +
    "http https www"
  ).split(" "),
);

/** Começos que só aparecem em palavrão (pega variações: "caralhoo", "arrombados") */
const BLOCKED_PREFIXES = ["caralh", "bucet", "bocet", "putari", "arromb", "fodid", "punhet", "boquet", "estupr", "pedofil", "xvideo", "pornog"];

/** Recebe o termo já normalizado (normalize de utils) */
export function isBlockedSearch(normalized: string): boolean {
  // telefone, chave pix, valor: 4 ou mais dígitos seguidos
  if (/\d{4,}/.test(normalized)) return true;
  return normalized
    .split(" ")
    .filter(Boolean)
    .some((w) => BLOCKED_WORDS.has(w) || BLOCKED_PREFIXES.some((p) => w.startsWith(p)));
}

/** Todas as palavras (menos as vazias, como "de") existem no catálogo, direto ou por sinônimo */
function allWordsKnown(normalized: string, vocab: Set<string>) {
  const words = tokenize(normalized).filter((w) => !STOPWORDS.has(w));
  if (!words.length) return false;
  return words.every((w) => {
    const s = stem(w);
    return vocab.has(s) || (SYNONYMS.get(s) ?? []).some((alt) => vocab.has(alt));
  });
}

export type PopularRow = { normalized: string; people: bigint | number };

/** Filtra as linhas da consulta (já ordenadas por pessoas, desc) e devolve as que podem aparecer */
export function pickPopular(rows: PopularRow[], vocab: Set<string>, hidden: Set<string>, minPeople: number, limit = 16) {
  return rows
    .filter(
      (r) =>
        Number(r.people) >= minPeople &&
        !hidden.has(r.normalized) &&
        !isNoiseSearch(r.normalized) &&
        !isBlockedSearch(r.normalized) &&
        allWordsKnown(r.normalized, vocab),
    )
    .slice(0, limit)
    .map((r) => ({ normalized: r.normalized, count: Number(r.people) }));
}

/** "Em alta" de várias cidades numa lista só (admin): soma as pessoas de cada termo */
export function mergePopular<T extends { normalized: string; count: number }>(lists: T[][]): T[] {
  const all = new Map<string, T>();
  for (const p of lists.flat()) {
    const same = all.get(p.normalized);
    all.set(p.normalized, same ? { ...same, count: same.count + p.count } : p);
  }
  return [...all.values()].sort((a, b) => b.count - a.count);
}

/** Robôs e prévias de link (WhatsApp, Facebook…) */
export const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse/i;

/**
 * A busca veio de uma pessoa? Página aberta no navegador ("document") ou navegação dentro do
 * app ("empty", o fetch do roteador). Imagem ou iframe em outro site apontando para
 * /buscar?q=… (truque para inflar um termo) e robôs não contam.
 */
export function isSearchFromPerson(h: { dest: string | null; ua: string | null }) {
  if (!h.ua || BOT_UA.test(h.ua)) return false;
  return !h.dest || h.dest === "document" || h.dest === "empty";
}
