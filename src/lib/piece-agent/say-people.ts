import { isSize, readWord, type Index } from "./say-find";
import { VERBS, type Item } from "./say-verbs";
import { AGES, alike, isColor, isGarment, isWord, keyOf, LETTERS, single, SIZE_WORDS, type Tok } from "./say-words";

/* ==========================================================================
   Ajudante das peças, o ouvido: quem comprou. "pra Rosa" é a cliente, e não
   a cor; "m p minha cliente" é "para", e não o tamanho P. Puro.
   ========================================================================== */

/** Não dizem nada da peça */
export const LITTLE = new Set("a o as os da de do das dos no na nos nas em com para pra pro que se ao aos cada tudo toda todo todas todos tamanho tam numero num n ate por tambem tbm uns umas".split(" "));
/** Comum na frase e que não diz qual é a peça. Se está no nome de uma peça, ajuda a escolher */
export const NOISE = new Set(
  "ja hoje ontem anteontem agora cedo dia aqui ai la entao so apenas cor cores modelo tipo peca pecas produto roupa item cliente clientes moca eu ela ele me meu minha meus minhas nosso nossa essa esse aquela aquele esta este isso favor obrigado obrigada ultima ultimas ultimo ultimos pix cartao dinheiro credito debito fiado crediario boleto juros vista parcelado parcelada parcelei parcelou estoque balcao fornecedor whatsapp zap insta instagram manha tarde noite oi ola bom boa ok ne pfv pf vai ficar passar foi foram sendo ser unidade unidades restante restantes ano anos mes meses centavos linda lindo nova novas novo novos off valor vezes parcelas aquelas aqueles".split(" "),
);
const PEOPLE = new Set("cliente clientes moca moco mulher homem senhora senhor dona seu sra sr ela ele elas eles mim voce vizinha vizinho amiga amigo mae pai irma irmao tia tio prima primo filha filho avo sogra nora cunhada colega menina rapaz patroa professora minha meu".split(" "));
/** o que vem antes do nome: "pra minha cliente Rosa" */
const TITLE = /^(a|o|as|os|uma?|minha|meu|cliente|dona|seu|sra?|senhora?|moca|amiga|vizinha)$/;
export const FOR = /^(para|pra|pro)$/;
const MAX_NAME = 5;

/** A palavra é da loja ou do assunto: não pode ser só um nome de gente */
export const isKnown = (ix: Index, w: string) => ix.vocab.has(single(w)) || isWord(w) || isSize(ix, w) || w in SIZE_WORDS || LITTLE.has(w) || NOISE.has(w) || AGES.has(w);

/**
 * Onde termina a pessoa que começa em `i`; `i` = não é uma pessoa. Cada item é a palavra, "#" (número), "e" ou "," (separa).
 * O nome vale mesmo quando é uma cor ou o nome de uma peça da loja: na dúvida, a cor é perguntada
 */
export function personEnd(ix: Index, w: readonly string[], i: number): number {
  const stop = (s: string | undefined) => !s || /^(#|,|e)$/.test(s) || isGarment(s) || isSize(ix, s);
  let j = i;
  while (TITLE.test(w[j] ?? "") && !(isColor(keyOf(w[j])) || ix.vocab.has(single(w[j])))) j++;
  // "para a cliente a blusa": o artigo é da blusa
  const article = (at: number) => at > i && /^(a|o|as|os|uma?)$/.test(w[at - 1]);
  if (stop(w[j])) return article(j) ? j - 1 : j;
  // "vestido para festa" diz qual é a peça
  if (j === i && ix.vocab.has(single(w[j])) && isWord(w[j]) && !isColor(keyOf(w[j]))) return i;
  if (LITTLE.has(w[j])) return j;
  j++;
  for (; j < i + MAX_NAME + 3; j++) {
    const s = w[j];
    if (s === "e" || /^d[aeo]s?$/.test(s ?? "")) {
      // "pra Ana e Bia", "pra Joana da Silva"; uma cor só, no fim, ainda é o nome. "pra Ana e uma branca": outra peça
      const next = w[j + 1];
      if (stop(next) || /^uma?$/.test(next) || (isKnown(ix, next) && !(s === "e" && isColor(keyOf(next)) && /^(|,|para|pra|por|no|na)$/.test(w[j + 2] ?? "")))) return j;
      j++;
    } else if (stop(s) || LITTLE.has(s) || NOISE.has(s) || /^uma?$/.test(s)) return j;
  }
  return j;
}

/** "vendi a blusa M p minha cliente": esse "p" é "para" */
export function forWho(ix: Index, toks: readonly Tok[]): Tok[] {
  const at = (i: number) => {
    const t = toks[i];
    return t?.k === "w" ? t.s : "";
  };
  if (!toks.some((t) => t.k === "w" && (/^(sell|went|down)$/.test(VERBS.get(t.s) ?? "") || /^(baixa|vender|vendid[oa]s?)$/.test(t.s)))) return [...toks];
  const person = (s: string) => PEOPLE.has(s) && (/^(ela|ele|minha|meu|cliente)$/.test(s) || !ix.vocab.has(single(s)));
  // "p listrada" é o tamanho; "p joana" é uma palavra que a loja não tem
  const stranger = (s: string) => s.length > 2 && !isKnown(ix, s) && !VERBS.has(s) && !/^vendid[oa]s?$/.test(s) && !ix.keys.has(readWord(ix, s).keys[0]);
  return toks.map((t, i) => {
    if (t.k !== "w" || t.s !== "p") return t;
    const next = toks[i + 1];
    const one = (next?.k === "n" && next.one) || /^(a|o)$/.test(at(i + 1));
    const who = one ? at(i + 2) : at(i + 1);
    return person(who) || (who && stranger(who)) ? { k: "w", s: "para" } : t;
  });
}

/** levou só para provar: ainda não é venda */
const TRY = /^(provar|experimentar|ver|olhar|mostrar)$/;
const UNIT = /^(sell|went|drop|down|gone|add|back)$/;
/** Tira da frase para quem foi: só quando ela fala de unidades ("muda a bolsa para 80" não tem pessoa) */
export function dropBuyer(ix: Index, items: readonly Item[]): Item[] {
  if (!items.some((t) => t.k === "mark" && UNIT.test(t.m))) return [...items];
  const w = items.map((t) => (t.k === "w" ? t.s : t.k === "n" ? (t.one ? "uma" : "#") : t.k === "sep" && t.s === "e" ? "e" : ","));
  const out: Item[] = [];
  const nounAt = () => out.findLastIndex((t) => t.k === "w" && [t.s, ...alike(t.s)].some(isGarment));
  /** a peça de antes já tem tamanho */
  const sized = () => nounAt() >= 0 && out.slice(nounAt() + 1).some((t) => t.k === "n" || (t.k === "w" && isSize(ix, t.s)));
  /** "conjunto pra menina de 8 anos": a peça ainda não tem tamanho, e existe no 8 */
  const wears = (age: string) => {
    const noun = out[nounAt()];
    return !sized() && noun?.k === "w" && ix.pieces.some((p) => [noun.s, ...alike(noun.s)].some((x) => p.heads.has(keyOf(x))) && p.sizes.has(age));
  };
  for (let i = 0; i < items.length; i++) {
    if (FOR.test(w[i]) && TRY.test(w[i + 1] ?? "")) {
      out.push({ k: "mark", m: "maybe" });
      i++;
      continue;
    }
    const end = FOR.test(w[i]) ? personEnd(ix, w, i + 1) : 0;
    if (end <= i + 1) {
      out.push(items[i]);
      continue;
    }
    i = end - 1;
    // "conjunto 4 pra menina de 8 anos", "bolsa pra Joana 8 anos": a idade é dela
    const at = w[end] === "de" ? end + 1 : end;
    const age = items[at];
    if (age?.k === "n" && AGES.has(w[at + 1] ?? "")) {
      if (!wears(age.s)) i = at + 1;
    }
    // "blusa P pra Joana G": a inicial do sobrenome ou mais uma peça?
    else if (LETTERS.has(w[end] ?? "") && sized()) out.push({ k: "mark", m: "maybe" });
  }
  return out;
}
