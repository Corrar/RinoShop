import type { PieceRow } from "@/components/painel/pieces/list";
import { normalize } from "@/lib/utils";
import { indexOf, isSize, readWord, type Index } from "./say-find";
import { FOR, isKnown, LITTLE, NOISE, personEnd } from "./say-people";
import { VERBS } from "./say-verbs";
import { alike, isColor, isGarment, isWord, keyOf, LETTERS, smallOf } from "./say-words";

/* ==========================================================================
   Ajudante das peças: o que sai da frase antes de ela ir para a IA. Nome,
   telefone, documento, e-mail e endereço de cliente ficam aqui. Só vai a
   palavra que a loja usa nas peças ou que é do assunto. Puro.
   ========================================================================== */

/** palavra que a loja não tem: pode ser um nome. Quem lê a resposta (fromAi) sabe que falta um pedaço */
export const HIDDEN = "desconhecida";
const PERSON = "[cliente]";
const UNKNOWN = `[${HIDDEN}]`;

/** o que se escreve para contar o que aconteceu, além dos verbos que as regras já conhecem */
const COMMON = new Set(
  "e acho que ficou ficaram fico pegou pegaram pegar peguei leva levar leve gostou quis quer queria pediu fez faz faca fazer fiz vou foi era some somem sumir sai sair tudo nada pra mais menos barato barata cara caro mesmo mesma outra outro outras outros ambos ambas dois duas par ainda ja sobre tambem preco precos valor promocao promo desconto descontos oferta liquidacao normal cheio antigo loja vitrine site app ar estoque zero zeradas dar da dei deu dando feito junto juntas juntos lancar lancei coloquei botei passei passa passar veio vieram trouxe trouxeram mandou chega chegar chegando entrar entrando novinho novinha usado usada paga pagou pago pagar embora casal conjunto kits kit look looks jogo parzinho vendida vendido vendidas vendidos falta faltou faltam reposicao baixa baixas nao nem sem so um uma tres quatro cinco seis sete oito nove dez onze doze quinze vinte trinta quarenta cinquenta sessenta setenta oitenta noventa cem cento duzentos trezentos meia duzia duzias reais real conto contos eh aumenta deixa novamente volta voltar disponivel esgotada esgotado acabando ultima ultimo unidade unidades und un pc pcs peca x xadrez".split(" "),
);
const CONTACT = [
  /\S*@\S+/g,
  /\b(?:https?:|www\.)\S+/gi,
  // telefone, com ou sem DDD; CPF e CNPJ; CEP
  /(?:\+?55[\s.-]*)?\(?\b\d{2}\)?[\s.-]*9?[\s.-]*\d{4}[\s.-]*\d{4}\b/g,
  /\b9?[\s.-]?\d{4}[\s.-]?\d{4}\b/g,
  /\b\d{2,3}\.?\d{3}\.?\d{3}(?:\/?\d{4})?-?\d{2}\b/g,
  /\b\d{5}-?\d{3}\b/g,
  /\b(?:\d[\s.-]){7,}\d\b/g,
  /\b\d{5,}\b/g,
];
const PLACE = /\b(?:rua|r\.|av\.?|avenida|travessa|alameda|rodovia|estrada|bairro|cep|endere[cç]o|quadra|ap(?:to)?\.?\s*\d|apartamento|condom[ií]nio|resid[eê]ncial)(?![\p{L}])/iu;
const TOOK = /^(levou|levaram|comprou|compraram|pegou|pegaram|devolveu|devolveram|pediu|trocou|quis|gostou|ficou|pagou)$/;
const TITLES = /^(clientes?|dona|sra?|senhora?)$/;

/** "blusinha", "pretinha": é a peça. Rosinha também é nome de gente */
const isThing = (s: string) => [s, ...alike(s)].some(isGarment) || (s !== "rosinha" && smallOf(s) !== "" && isColor(keyOf(smallOf(s))));

/** Endereço vai até o fim da frase. "Tênis de rua" é o nome de uma peça */
function cutPlace(ix: Index, text: string): string {
  const m = PLACE.exec(text);
  if (!m) return text;
  const named = ix.names.some((n) => n.includes(` ${normalize(m[0])} `)) && /\bde\s+$/i.test(text.slice(0, m.index)) && !/^\W*(d[aeo]s?\s)?\p{Lu}|\d/u.test(text.slice(m.index + m[0].length));
  return named ? text : text.slice(0, m.index).replace(/\s+(na|no|em|a|para|pra)\s*$/i, " ");
}

/** A frase como ela pode sair do servidor; null = sem os cortes não sobra uma peça, e não adianta perguntar */
export function forAi(text: string, list: readonly PieceRow[]): string | null {
  const ix = indexOf(list);
  const clean = CONTACT.reduce((s, re) => s.replace(re, " "), cutPlace(ix, text));
  const parts = [...clean.matchAll(/[\p{L}\p{M}\d]+|[^\p{L}\p{M}\d]+/gu)].map((m) => ({ raw: m[0], word: /[\p{L}\d]/u.test(m[0]) }));
  const at = parts.flatMap((p, i) => (p.word ? [i] : []));
  const norm = at.map((i) => normalize(parts[i].raw));
  // a vírgula e o verbo separam: "pra Joana, vendi". `n` = de qual palavra é, -1 = pontuação
  const seq: { s: string; n: number }[] = [];
  norm.forEach((s, n) => {
    const gap = n ? parts.slice(at[n - 1] + 1, at[n]).map((p) => p.raw).join("") : "";
    // "59,90" é um número só
    if (/[,;:.!\n]/.test(gap) && !(/^\d+$/.test(s) && /^\d+$/.test(norm[n - 1]))) seq.push({ s: ",", n: -1 });
    seq.push({ s: /^\d/.test(s) ? "#" : VERBS.has(s) || TOOK.test(s) ? "," : s, n });
  });
  const w = seq.map((x) => x.s);
  const person = new Set<number>();
  const mark = (from: number, to: number) => seq.slice(from, to).forEach((x) => x.n >= 0 && person.add(x.n));
  seq.forEach(({ s, n }, i) => {
    if (FOR.test(s) || TITLES.test(s) || (s === "p" && w[i + 1] && !/^[#,]$/.test(w[i + 1]) && !COMMON.has(w[i + 1]) && !isKnown(ix, w[i + 1]))) mark(i + 1, personEnd(ix, w, i + 1));
    // "a Rosa levou": quem vem logo antes. "a pretinha e pagou" fala da mesma pessoa, e "a pretinha ficou com" é a peça
    if (n >= 0 && TOOK.test(norm[n]) && w[i - 1] !== "e") for (let j = i - 1; j >= 0 && !/^[#,]$/.test(w[j]) && !LITTLE.has(w[j]) && !isSize(ix, w[j]) && !isThing(w[j]); j--) if (w[j] !== "e" && !NOISE.has(w[j]) && (!isWord(w[j]) || isColor(keyOf(w[j])))) mark(j, j + 1);
  });
  /** a palavra diz algo de uma peça da loja */
  const ofShop = (s: string) => {
    const r = readWord(ix, s);
    return !LETTERS.has(s) && (r.garment || alike(s).some(isGarment) || r.keys.some((k) => ix.keys.has(k)) || (isKnown(ix, s) && alike(s).some((k) => ix.keys.has(k))) || ix.keys.has(smallOf(s)) || (smallOf(s) !== "" && isColor(keyOf(smallOf(s)))));
  };
  let found = false;
  const out = parts.map((p) => p.raw);
  norm.forEach((s, n) => {
    const i = at[n];
    if (person.has(n)) {
      if (!LITTLE.has(s) && !NOISE.has(s)) out[i] = PERSON;
      return;
    }
    const shop = !NOISE.has(s) && !LITTLE.has(s) && ofShop(s);
    found ||= shop;
    if (/^\d{1,4}$/.test(s) || /^(x\d{1,3}|\d{1,3}[a-z]{1,3})$/.test(s) || VERBS.has(s) || COMMON.has(s)) return;
    if (!isKnown(ix, s) && !shop) out[i] = UNKNOWN;
    else if (shop && !isKnown(ix, s) && !smallOf(s)) out[i] = fixed(ix, s);
  });
  if (!found) return null;
  return out.join("").replace(/\[cliente\](?:[\s,]+(?:d[aeo]s?\s+)?\[(?:cliente|desconhecida)\])+/g, PERSON).replace(/\s+/g, " ").trim();
}
/** Palavra da loja escrita errado: vai a certa, e não o que a pessoa digitou */
const fixed = (ix: Index, s: string): string => {
  const [key] = readWord(ix, s).keys;
  return [...ix.vocab].find(([, k]) => k === key)?.[0] ?? UNKNOWN;
};
