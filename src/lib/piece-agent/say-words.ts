import { parseMoney } from "@/lib/format";

/* ==========================================================================
   Ajudante das peças, o ouvido: as palavras. Quebra a frase em pedaços
   (palavra, número, por cento, separador) e reduz cada palavra ao que não
   muda com plural, gênero e acento. Puro.
   ========================================================================== */

export type NumTok = {
  k: "n";
  n: number;
  /** como foi escrito, para casar com o nome de um tamanho */
  s: string;
  int: boolean;
  /** o mesmo número lido como dinheiro */
  cents: number;
  /** tem centavos, "R$" ou "reais": só pode ser preço */
  money: boolean;
  /** "um", "uma" */
  one: boolean;
  /** "2 unidades", "2x": não é tamanho */
  qty: boolean;
  /** escrito "2x": quantidade ou parcela */
  x: boolean;
};
export type WordTok = { k: "w"; s: string };
export type Tok = WordTok | NumTok | { k: "%"; n: number } | { k: "sep"; s: "e" | "," | "mais" };

const set = (s: string) => new Set(s.split(" "));

/* ------------------------------ listas ------------------------------ */

/** Palavras que dizem o que é a peça */
export const GARMENTS = set(
  "vestido blusa camiseta camisa camisete regata top cropped body bata tunica polo calca legging short bermuda saia shortinho macacao macaquinho jardineira conjunto kit pijama camisola robe roupao jaqueta casaco blazer colete cardiga moletom sueter quimono kimono poncho agasalho corta-vento sobretudo parka trench biquini maio sunga canga calcinha cueca sutia lingerie meia tenis sandalia sapatilha sapato sapatenis bota botinha chinelo tamanco rasteirinha rasteira mule mocassim scarpin papete pantufa crocs bolsa mochila carteira pochete necessaire cinto bone chapeu gorro lenco cachecol luva gravata brinco colar pulseira anel relogio tiara oculos tshirt baby-look pantalona pantacourt saida terno uniforme bodysuit corset corselet segunda-pele tricot",
);
const COLORS = set("preto branco offwhite cinza bege marrom caramelo vermelho vinho bordo rosa pink laranja amarelo mostarda verde azul marinho royal roxo lilas dourado prateado prata colorido nude creme coral salmao turquesa militar musgo oliva terracota goiaba fucsia grafite chumbo cru areia lavanda");
const DETAILS = set(
  "longo curto midi mini alca manga jeans couro linho trico renda social esportivo capuz pantalona skinny reto rodado transpassado salto infantil listrado listra xadrez floral florido estampado estampa poa liso brilho bordado animal print oncinha onca basico cintura alto baixo malha viscose algodao seda cetim veludo plissado canelado flare wide mom reta feminino masculino unissex plus size bebe menina menino festa praia verao inverno gola botao ziper decote aberto fechado novo solto justo ciganinha evase gode alfaiataria sarja moletinho crepe tule",
);

const KEEP = set("jeans tenis oculos plus kids fitness bus lapis simples lilas crocs mais menos xis basics leggings");
/** Uma só: "calças" → "calca" (sem acento e em minúsculas) */
export function single(w: string): string {
  if (w.length <= 3 || KEEP.has(w) || /ss$/.test(w)) return w;
  if (/(oes|aes)$/.test(w)) return `${w.slice(0, -3)}ao`;
  if (/[aeou]is$/.test(w)) return w.length > 4 ? `${w.slice(0, -2)}l` : w.slice(0, -1);
  if (/tis$/.test(w)) return `${w.slice(0, -1)}l`;
  if (/ns$/.test(w)) return `${w.slice(0, -2)}m`;
  if (/[rz]es$/.test(w)) return w.slice(0, -2);
  return w.replace(/s$/, "");
}
export const isGarment = (w: string) => GARMENTS.has(single(w));
/** O que não muda de uma forma para a outra: "pretas" e "preto" → "pret". A peça fica inteira: bolsa não é bolso, cinto não é cinta */
export function keyOf(w: string): string {
  const one = single(w);
  return GARMENTS.has(one) || one.length < 4 || one === "linho" ? one : one.replace(/[aoe]$/, "");
}
const COLOR_KEYS = new Set([...COLORS].map(keyOf));
export const isColor = (key: string) => COLOR_KEYS.has(key);
/** Palavras que existem: "prata" não é "preta" escrito errado */
export const KNOWN: ReadonlyMap<string, string> = new Map([...GARMENTS, ...COLORS, ...DETAILS].map((w) => [single(w), keyOf(w)]));

const KNOWN_KEYS = new Set(KNOWN.values());
/** O mesmo, em qualquer forma: "básica", "brancas" */
export const isWord = (w: string) => KNOWN_KEYS.has(keyOf(w));

const SAME: Record<string, string[]> = {
  florid: ["floral"], floral: ["florid"], listr: ["listrad"], listrad: ["listr"], estamp: ["estampad"], estampad: ["estamp"],
  jens: ["jeans"], jins: ["jeans"], gins: ["jeans"], legin: ["legging"], leggin: ["legging"], leg: ["legging"], legue: ["legging"], tshirt: ["camiseta"], kimono: ["quimono"], quimono: ["kimono"],
  onc: ["oncinh"], oncinh: ["onc"],
};
const DIMINUTIVE_NOT = set("calcinha macaquinho botinha rasteirinha moletinho ciganinha oncinha shortinho");
const bare = (w: string) => w.replace(/[aoe]$/, "");
/** Outros jeitos de dizer a mesma coisa: "blusinha" é blusa, "florido" é floral */
export function alike(w: string): string[] {
  const one = single(w);
  const small = !DIMINUTIVE_NOT.has(one) && /^(.{3,}?)z?inh[oa]$/.exec(one);
  const base = small ? small[1].replace(/qu$/, "c") : "";
  const big = base ? [...GARMENTS].filter((g) => bare(g) === base) : [];
  const short = one === "shortinho" ? ["short"] : [];
  return [...(SAME[keyOf(w)] ?? []), ...(SAME[one] ?? []), ...big, ...short];
}
/** "pretinha", "branquinhas", "azulzinho" → a parte que não muda de "preta", "branca" e "azul" */
export const smallOf = (w: string): string => /^(.{3,}?)z?inh[oa]$/.exec(single(w))?.[1].replace(/qu$/, "c") ?? "";

/** Tamanho escrito em letras */
export const LETTERS = set("pp p m g gg ggg xg xgg xxg eg egg exg g1 g2 g3 g4 g5 xs s l xl xxl xxxl rn u");
/** "a blusa média" */
export const SIZE_WORDS: Readonly<Record<string, string>> = { pequeno: "p", pequena: "p", medio: "m", media: "m", grande: "g" };
export const AGES = set("ano anos mes meses");

/* ------------------------------ números ------------------------------ */

const UNITS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
const TEENS: Record<string, number> = { dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
const TENS: Record<string, number> = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const HUNDREDS: Record<string, number> = { cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
const own = (o: Record<string, number>, w: string | undefined) => (w !== undefined && Object.hasOwn(o, w) ? o[w] : undefined);

/** Número por extenso a partir de `i`; `to` = onde ele termina */
function spelled(w: (string | undefined)[], i: number): { n: number; to: number } | null {
  let [n, at] = [0, i];
  /** a próxima parte, com ou sem o "e" antes */
  const next = (o: Record<string, number>) => {
    const j = at > i ? (w[at] === "e" ? at + 1 : -1) : at;
    const v = j < 0 ? undefined : own(o, w[j]);
    if (v === undefined) return false;
    n += v;
    at = j + 1;
    return true;
  };
  next(HUNDREDS);
  if (!next(TEENS)) {
    next(TENS);
    next(UNITS);
  }
  return at > i ? { n, to: at } : null;
}
const digits = (s: string): NumTok => ({ k: "n", n: Number(s), s, int: true, cents: Number(s) * 100, money: false, one: false, qty: false, x: false });

/* ------------------------------ a frase em pedaços ------------------------------ */

const UNIT_WORDS = set("unidade unidades un uni unid unids und peca pecas pc pcs par pares");
const PIECE = /r\$\s*(\d[\d.]*(?:,\d{1,2})?)|(\d+(?:[.,]\d+)?)\s*(?:%|por\s?cento\b)|(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+[.,]\d{1,2})(?![\d])|([a-z0-9]{1,3}\/[a-z0-9]{1,3})(?![a-z0-9/])|([a-z0-9]+)|([,;:.\n+&!?()])/g;

/** depois da hora ou de "cliente 2" não vem o nome da peça: "as 3 blusas" e "pra cliente 2 cintos" são quantidade */
const ALONE = String.raw`(?=\s*(?:$|[,.;!\n]|(?:no|na|nos|nas|hoje|ontem|pra|para|pro|com|e|em|por|p (?:ela|ele|uma?|minha|meu|cliente|moca)|a|o|as|os|uma?|\d+)\b))`;
const TIMES: [RegExp, string][] = [
  // "15h", "15:30", "às 3 horas"
  [/\b(?:(?:ashora|as|a|pelas)\s+)?(?:[01]?\d|2[0-3])(?::[0-5]\d(?:\s?h(?:rs?|oras?)?)?|\s?h(?:rs?|oras?)?(?:\s?[0-5]\d)?)\b/g, " "],
  [/\b(?:(?:ashora|as|pelas)\s+)?\d{1,2}(?:\s+e\s+meia)?\s+(?:da|de)\s+(?:tarde|manha|noite|madrugada)\b/g, " "],
  [new RegExp(String.raw`\bashora\s+\d{1,2}${ALONE}`, "g"), " "],
  [/\bashora\s+(?=\d)/g, "as "],
  [new RegExp(String.raw`\b(hoje|ontem|anteontem|agora)\s+as\s+\d{1,2}${ALONE}`, "g"), "$1 "],
  [new RegExp(String.raw`\b(cliente|quarto|mesa|caixa|loja|pedido|apto?|apartamento|comanda|provador)\s+\d{1,4}${ALONE}`, "g"), "$1"],
  [/\bdia\s+\d{1,2}(?:\/\d{1,2})?\b/g, "dia"],
];
/** Tira acento, a hora e a data, e junta o que é uma palavra só. "é" vira "eh", para não se confundir com o "e" que separa */
const plain = (text: string) =>
  TIMES.reduce((s, [re, to]) => s.replace(re, to), spell(text));
const spell = (text: string) =>
  text
    .replace(/(^|\s)[éÉ](?=\s|$)/g, "$1eh")
    // "às 3" é hora; "as 3" pode ser quantidade
    .replace(/(^|\s)[àáÀÁ][sS](?=\s+\d)/g, "$1ashora")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/n[º°]|n\.(?=\s?\d)/g, " numero ")
    .replace(/[ºª°]/g, " ")
    .replace(/\boff[\s-]?white\b/g, "offwhite")
    .replace(/\bt[\s-]shirts?\b/g, "tshirt")
    .replace(/\btie[\s-]dye\b/g, "tiedye")
    .replace(/\bp\/(?=\s|[a-z]{2})/g, "para ")
    .replace(/\bc\/(?=\s|[a-z]{2})/g, "com ")
    .replace(/\bs\/(?=\s|[a-z]{2})/g, "sem ");

/** `sizes` = nomes de tamanho da loja: "3xl" fica inteiro se existe, e "3p" vira 3 e P */
export function tokens(text: string, sizes: ReadonlySet<string> = new Set()): Tok[] {
  const raw: (string | Tok)[] = [];
  for (const [, reais, pct, value, pair, word, mark] of plain(text).matchAll(PIECE)) {
    if (reais || value) {
      const s = (reais ?? value).replace(/\.$/, "");
      const cents = parseMoney(s);
      raw.push({ k: "n", n: cents / 100, s, int: Number.isInteger(cents / 100), cents, money: true, one: false, qty: false, x: false });
    } else if (pct) raw.push({ k: "%", n: Number(pct.replace(",", ".")) });
    else if (pair) raw.push({ k: "w", s: pair.replace("/", " ") });
    else if (mark) {
      if (mark !== "!" && mark !== "(" && mark !== ")") raw.push({ k: "sep", s: mark === "+" ? "mais" : mark === "&" ? "e" : "," });
    } else if (word) {
      const both = /^(\d+)([a-z]+)$/.exec(word);
      const times = /^x(\d+)$/.exec(word);
      if (times) raw.push({ ...digits(times[1]), qty: true, x: true });
      else if (/^\d+$/.test(word)) raw.push(digits(word));
      else if (both && !sizes.has(word) && !LETTERS.has(word)) raw.push(digits(both[1]), both[2]);
      else raw.push(word);
    }
  }
  return join(raw);
}

/** Junta os números por extenso, as unidades e "79 reais" */
function join(raw: readonly (string | Tok)[]): Tok[] {
  const words = raw.map((t) => (typeof t === "string" ? t : t.k === "sep" && t.s === "e" ? "e" : undefined));
  const out: Tok[] = [];
  for (let i = 0; i < raw.length; ) {
    const t = raw[i];
    if (typeof t !== "string") {
      out.push(t);
      i++;
      continue;
    }
    const last = out.at(-1);
    const w = t;
    if (w === "e") out.push({ k: "sep", s: "e" });
    else if (w === "mais") out.push({ k: "sep", s: "mais" });
    else if (w === "meia" && /^duzias?$/.test(words[i + 1] ?? "")) {
      out.push({ ...digits("6"), qty: true });
      i++;
    } else if (/^duzias?$/.test(w)) {
      if (last?.k === "n" && last.int) out[out.length - 1] = { ...digits(String(last.n * 12)), qty: true };
      else out.push({ ...digits("12"), qty: true });
    } else if (UNIT_WORDS.has(w) && last?.k === "n" && last.int && !last.money) out[out.length - 1] = { ...last, qty: true };
    // "vendi par de meia": um par é uma unidade
    else if (w === "par") out.push({ ...digits("1"), one: true, qty: true });
    else if (w === "x" && last?.k === "n") out[out.length - 1] = { ...last, qty: true, x: true };
    else if (/^(reais|real|contos?|pilas?|reias)$/.test(w) && last?.k === "n") out[out.length - 1] = { ...last, money: true };
    else {
      const num = spelled(words, i);
      if (num) {
        out.push({ ...digits(String(num.n)), one: num.n === 1 });
        i = num.to;
        continue;
      }
      out.push({ k: "w", s: w });
    }
    i++;
  }
  return out;
}

/* ------------------------------ erro de digitação ------------------------------ */

/** Uma letra trocada, a mais, a menos ou fora de ordem (até `max`) */
export function near(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let [before, prev]: [number[], number[]] = [[], Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
      row.push(v);
      best = Math.min(best, v);
    }
    if (best > max) return max + 1;
    [before, prev] = [prev, row];
  }
  return prev[b.length];
}
