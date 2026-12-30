import { normalize } from "@/lib/utils";

/**
 * Nome da peça montado aqui, só com palavras destas listas: a IA escolhe qual serve e nunca escreve texto livre. Assim
 * marca, preço, pessoa ou uma frase escrita na foto não chegam ao nome.
 */

/** peça -> feminina? (para "Blusa preta" e "Vestido preto") */
const F = true;
const M = false;
const PIECES: readonly [string, boolean][] = [
  ["vestido", M], ["blusa", F], ["camiseta", F], ["camisa", F], ["camisa polo", F], ["regata", F], ["top", M], ["cropped", M], ["body", M], ["bata", F],
  ["calça", F], ["legging", F], ["short", M], ["bermuda", F], ["saia", F], ["short-saia", M], ["macacão", M], ["macaquinho", M], ["conjunto", M], ["pijama", M], ["camisola", F],
  ["jaqueta", F], ["casaco", M], ["blazer", M], ["colete", M], ["cardigã", M], ["moletom", M], ["suéter", M], ["quimono", M],
  ["biquíni", M], ["maiô", M], ["sunga", F], ["saída de praia", F], ["calcinha", F], ["cueca", F], ["sutiã", M], ["lingerie", F], ["meia", F],
  ["tênis", M], ["sandália", F], ["sapatilha", F], ["sapato", M], ["bota", F], ["chinelo", M], ["tamanco", M],
  ["bolsa", F], ["mochila", F], ["carteira", F], ["cinto", M], ["boné", M], ["chapéu", M], ["gorro", M], ["lenço", M],
  ["brinco", M], ["colar", M], ["pulseira", F], ["anel", M], ["relógio", M],
];
/** "masculino/feminino"; uma forma só quando não muda */
const DETAILS = [
  "longo/longa", "curto/curta", "midi", "de alça", "de manga longa", "de manga curta", "sem manga", "tomara que caia", "jeans", "de couro", "de linho", "de tricô", "de renda",
  "social", "esportivo/esportiva", "com capuz", "pantalona", "skinny", "reto/reta", "rodado/rodada", "transpassado/transpassada", "de salto", "infantil",
];
const COLORS = [
  "preto/preta", "branco/branca", "off-white", "cinza", "bege", "marrom", "caramelo", "vermelho/vermelha", "vinho", "rosa", "pink", "laranja", "amarelo/amarela",
  "verde", "verde-militar", "azul", "azul-claro", "azul-marinho", "roxo/roxa", "lilás", "dourado/dourada", "prateado/prateada", "colorido/colorida",
];
const PATTERNS = ["listrado/listrada", "xadrez", "floral", "estampado/estampada", "de poá", "animal print", "tie-dye", "bordado/bordada", "com brilho"];

const first = (w: string) => w.split("/")[0];
/** o que a IA pode responder em cada campo ("" = não dá para dizer) */
export const PIECE_WORDS = {
  piece: [...PIECES.map(([w]) => w), "outra"],
  detail: ["", ...DETAILS.map(first)],
  color: ["", ...COLORS.map(first)],
  pattern: ["", ...PATTERNS.map(first)],
};

const byWord = (list: readonly string[]) => new Map(list.map((w) => [first(w), w]));
const [details, colors, patterns] = [DETAILS, COLORS, PATTERNS].map(byWord);
const pieces = new Map(PIECES);
const clean = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Blusa longa preta listrada"; null = a peça não está na lista */
export function pieceName(raw: unknown): string | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const piece = clean(o.piece);
  const she = pieces.get(piece);
  if (she === undefined) return null;
  const say = (list: ReadonlyMap<string, string>, v: unknown) => {
    const [he, her = he] = (list.get(clean(v)) ?? "").split("/");
    return she ? her : he;
  };
  return capital([piece, say(details, o.detail), say(colors, o.color), say(patterns, o.pattern)].filter(Boolean).join(" "));
}

/** Um nome por foto, na ordem delas; null = sem sugestão para aquela */
export function cleanNames(items: unknown, count: number): (string | null)[] {
  const names: (string | null)[] = Array.from({ length: count }, () => null);
  const seen = new Set<number>();
  for (const it of Array.isArray(items) ? items : []) {
    const n = (it as { photo?: unknown } | null)?.photo;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > count || seen.has(n)) continue;
    seen.add(n);
    names[n - 1] = pieceName(it);
  }
  return names;
}

/* ------------------------------ sem IA ------------------------------ */

export const PLAIN_NAME = "Peça";
/** palavras de seção que são o nome da própria peça ("Novidades" e "Feminino" não são) */
const HEADS = new Set([...PIECES.map(([w]) => w), "calçado", "acessório", "jeans", "agasalho", "camisete", "pantufa", "scarpin", "semijoia", "joia", "óculos", "roupão"].map(normalize));
const SAME = new Set(["jeans", "tênis", "tenis", "óculos", "oculos", "fitness", "plus", "kids", "mais", "bus"]);

function singular(word: string): string {
  if (SAME.has(word)) return word;
  if (word === "bodies") return "body";
  if (word === "infantis") return "infantil";
  if (/ões$/.test(word)) return word.replace(/ões$/, "ão");
  if (/ais$/.test(word)) return word.replace(/ais$/, "al");
  if (/éis$/.test(word)) return word.replace(/éis$/, "el");
  if (/[rz]es$/.test(word)) return word.slice(0, -2);
  if (/ns$/.test(word)) return word.replace(/ns$/, "m");
  return word.replace(/s$/, "");
}

/** "Calças jeans" -> "Calça jeans". Seção que não diz a peça vira "Peça" */
export function sectionSingular(section: string): string {
  const [part = ""] = section.toLowerCase().trim().split(/\s+e\s+|\s*[/,&+(-]\s*/);
  const words = part.split(/\s+/).filter(Boolean).map(singular);
  return words.length && HEADS.has(normalize(words[0])) ? capital(words.join(" ")) : PLAIN_NAME;
}
