import { plain } from "@/lib/item-check/suggest";
import { stem, stems } from "./said";

/* ==========================================================================
   Os tamanhos na história de quem vende roupa: "short do 36 ao 44, vestido P
   ao GG, bolsa 90". Cada grade sai do texto e fica guardada com o lugar dela:
   assim "38 ao 46" não vira preço, "GG" não vira item e cada peça recebe os
   tamanhos dela. Só as regras locais usam. Sem servidor.
   ========================================================================== */

/** marca, no texto, de onde saiu a grade */
const MARK = "\uE000";
const ORDER = ["pp", "p", "m", "g", "gg", "xg", "xgg"];
const L = String.raw`(?:PP|P|M|GG|G|XGG|XG)`;
const AND = String.raw`(?:\s*,\s*(?:e\s+)?|\s*\/\s*|\s+e\s+|\s+ou\s+|\s+)`;
const TO = String.raw`\s+(?:ao?|at[eé](?:\s+o)?)\s+`;
/** o que vem antes da grade e sai junto: "nos tamanhos", "só tenho", "do" */
const INTRO = String.raw`(?:(?:,\s*)?(?:s[oó]\s+)?(?:tenho|temos|tem|tudo|todos|todas)\s+)?(?:(?:n[oa]s?|d[oe]s?|em|com|os)\s+)*(?:(?:tamanhos?|tam\.?|numera[cç][aã]o|n[uú]meros?)\s*:?\s*)?(?:(?:d[oe])\s+)?`;
const START = String.raw`(?<![\p{L}\d.,$/-])`;
const END = String.raw`(?![\p{L}\d]|[.,/]\d|\s*(?:%|reais|real|h\b|hs\b|min|dias|cm|kg|ml|metros?|pessoas|unidades|pe[cç]as))`;

const LETTER_RANGE = new RegExp(`${START}${INTRO}(${L})${TO}(${L})${END}`, "giu");
/** "P 1, M 2, G 1": letra com um número de um dígito é quantidade, como a lista de peças mostra */
const LETTER_COUNT = new RegExp(`${START}${INTRO}(${L}\\s*[:=-]?\\s*\\d(?:${AND}${L}\\s*[:=-]?\\s*\\d)+)${END}`, "giu");
const LETTER_LIST = new RegExp(`${START}${INTRO}(${L}(?:${AND}${L})+)${END}`, "giu");
const NUMBER_RANGE = new RegExp(`${START}${INTRO}(\\d{1,2})${TO}(\\d{1,2})(?:\\s+anos)?${END}`, "giu");
const NUMBER_LIST = new RegExp(`${START}${INTRO}(\\d{2}(?:${AND}\\d{2}){2,})${END}`, "giu");
const ONE_SIZE = /(?<!\p{L})(?:em\s+)?(?:tamanho|tam\.?)\s+[uú]nico(?!\p{L})/giu;

const SHOES = /\b(?:tenis|sapat\w+|sandalias?|chinelos?|botas?|rasteir\w+|sapatilhas?|calcados?)\b/;
const KIDS = /\b(?:infant\w+|crianca\w*|bebes?|menin[oa]s?|juvenil|kids)\b/;
/** não vem em tamanho: só leva a grade que estiver colada nela */
const NO_SIZE = /^(?:bolsas?|cintos?|brincos?|colar(?:es)?|pulseiras?|aneis|anel|oculos|relogios?|carteiras?|mochilas?|necessaires?|bijuterias?|perfumes?|lencos?|gravatas?|garrafas?|chaveiros?|tiaras?|bones?|chapeus?)\b/;
/** "roupa infantil do 4 ao 12: vestido e short": o nome geral é só o título */
const TITLE = new RegExp(String.raw`(^|[\n;.!?]\s*)(?:(?:vendo|tenho|temos|trabalho com)\s+)?(?:roupas?|pe[cç]as?|mercadorias?|cal[cç]ados?|moda)\b([^:,.\n]{0,40}):\s*(?=\p{L})`, "giu");

type Run = { at: number; sizes: string[]; /** "tudo do 36 ao 44" */ all: boolean };
export type TakenSizes = { /** a história sem as grades */ text: string; runs: Run[] };

/** Cada letra já com o seu preço ("P 40, M 45"): quem lê é a conta de preço por tamanho */
const pricedSizes = (sentence: string) => (plain(sentence).match(/(?<![a-z])(?:pp|p|m|gg|g|xg) ?[=:-]? ?(?:e |por |a |r\$ )*\d{2,}(?! ?(?:ao?|ate) \d)/g) ?? []).length > 1;

function numbers(from: number, to: number, sentence: string): string[] | null {
  const t = plain(sentence);
  const kids = KIDS.test(t) && from >= 1 && to <= 16;
  const grown = from >= 32 && to <= 60;
  if (to <= from || !(kids || grown)) return null;
  const step = (kids || !SHOES.test(t)) && from % 2 === 0 && to % 2 === 0 ? 2 : 1;
  return Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => String(from + i * step));
}

/** `kits`: lugares, na história separada em frases, das que falam de um kit: ali o tamanho é o que o cliente escolhe em cada um */
export function takeSizes(story: string, kits?: (parts: readonly string[]) => ReadonlySet<number>): TakenSizes {
  const found: Omit<Run, "at">[] = [];
  const keep = (sizes: string[] | null, raw: string) => {
    if (!sizes || sizes.length < 1) return raw;
    found.push({ sizes, all: /tud|tod/i.test(raw) });
    return ` ${MARK}${found.length - 1}${MARK} `;
  };
  const letters = (raw: string) => [...new Set((raw.toUpperCase().match(/[PMGX]+/g) ?? []))];
  // frase por frase: "vírgula" não separa, porque a grade vem depois da lista
  const parts = story.normalize("NFC").split(/((?<!\d)\.|\.(?!\d)|[\n;!?])/);
  const whole = kits?.(parts);
  const marked = parts
    .map((s, i) => {
      if (whole?.has(i) || pricedSizes(s)) return s;
      return s
        .replace(LETTER_RANGE, (raw: string, a: string, b: string) => {
          const [i, j] = [ORDER.indexOf(a.toLowerCase()), ORDER.indexOf(b.toLowerCase())];
          return keep(i < j ? ORDER.slice(i, j + 1).map((x) => x.toUpperCase()) : null, raw);
        })
        .replace(LETTER_COUNT, (raw: string, list: string) => keep(letters(list), raw))
        .replace(LETTER_LIST, (raw: string, list: string) => keep(letters(list), raw))
        .replace(NUMBER_RANGE, (raw: string, a: string, b: string) => keep(numbers(Number(a), Number(b), s), raw))
        .replace(NUMBER_LIST, (raw: string, list: string) => {
          const all = [...new Set(list.match(/\d+/g) ?? [])];
          return keep(all.every((n) => Number(n) >= 32 && Number(n) <= 60) ? all : null, raw);
        })
        .replace(ONE_SIZE, (raw: string) => keep(["Único"], raw));
    })
    .join("")
    .replace(TITLE, (_m, start: string, rest: string) => `${start}${rest.match(new RegExp(`${MARK}\\d+${MARK}`))?.[0] ?? ""} vendo `);
  let text = "";
  const runs: Run[] = [];
  marked
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ,/g, ",")
    .split(MARK)
    .forEach((part, i) => {
      if (i % 2) runs.push({ at: text.length, ...found[Number(part)] });
      else text += text.endsWith(" ") ? part.replace(/^ /, "") : part;
    });
  // só tamanho, sem peça nenhuma: é resposta ou mudança, e quem lê é o resto das regras
  return runs.length && !/\p{L}{3}/u.test(text.replace(/(?<!\p{L})(?:tamb[eé]m|tenho|temos|vendo|vendemos|agora|tudo|para|pra|com)(?!\p{L})/giu, "")) ? { text: story, runs: [] } : { text, runs };
}

/** Os tamanhos de cada peça: a grade vale para as peças da frase que vieram antes dela e ainda não têm; abrindo a frase, para as de depois */
export function sizesFor(names: readonly string[], { text, runs }: TakenSizes): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (!runs.length) return out;
  const t = plain(text);
  const words = [...t.matchAll(/[a-z]{2,}/g)].map((m) => ({ at: m.index, word: stem(m[0]) }));
  const placed = names.flatMap((name) => {
    const [first] = stems(name);
    const at = words.find((w) => w.word === first)?.at;
    return at === undefined ? [] : [{ name, at }];
  });
  const events = [...placed.map((p) => ({ ...p, sizes: null, all: false })), ...runs.map((r) => ({ name: "", ...r }))].sort((a, b) => a.at - b.at || (a.sizes ? 1 : -1));
  let [waiting, open, last]: [string[], string[] | null, number] = [[], null, 0];
  for (const e of events) {
    if (/[\n;!?]|\.(?!\d)/.test(t.slice(last, e.at))) [waiting, open] = [[], null];
    last = e.at;
    if (!e.sizes) {
      if (open && !NO_SIZE.test(plain(e.name))) out.set(e.name, open);
      else waiting.push(e.name);
      continue;
    }
    // "blusinha 39,90 e calça 89,90 do 36 ao 46": número, depois de peças com preço, é só da última
    const glued = /^\d/.test(e.sizes[0]) && !e.all && waiting.length > 1 && /\d/.test(t.slice(placed.find((p) => p.name === waiting[0])!.at, placed.find((p) => p.name === waiting.at(-1))!.at));
    const mine = glued ? waiting.slice(-1) : waiting.filter((n, i) => i === waiting.length - 1 || !NO_SIZE.test(plain(n)));
    for (const n of mine) out.set(n, e.sizes);
    open = mine.length ? null : e.sizes;
    waiting = [];
  }
  return out;
}
