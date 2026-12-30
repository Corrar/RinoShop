import { MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import { normalize } from "@/lib/utils";
import type { PhotoReading } from "./types";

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
/** peças sem tamanho. Anel fica de fora: tem aro */
const ONE_SIZE = new Set(["bolsa", "mochila", "carteira", "cinto", "boné", "chapéu", "gorro", "lenço", "brinco", "colar", "pulseira", "relógio"]);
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

/** as compridas antes: "camisa polo" não é "camisa" */
const TYPES = PIECES.map(([word]) => ({ word, start: `${normalize(word)} ` })).sort((a, b) => b.start.length - a.start.length);
/** "Blusa longa preta" -> "blusa"; null = não começa com uma peça da lista */
export const pieceType = (name: string): string | null => TYPES.find((t) => `${normalize(name)} `.startsWith(t.start))?.word ?? null;

const SHOES = new Set(["tênis", "sandália", "sapatilha", "sapato", "bota", "chinelo", "tamanco"]);
/** "Sandália de salto", "Calçado": usa numeração de calçado? null = não dá para saber (meia se vende dos dois jeitos) */
export function isShoe(name = ""): boolean | null {
  if (normalize(name).startsWith("calcado")) return true;
  const type = pieceType(name);
  return type === null || type === "meia" ? null : SHOES.has(type);
}

/** a cor no meio do nome, com hífen ou espaço; as compridas antes, para "azul-claro" não virar "claro" */
const COLOR_WORD = `(?:${COLORS.flatMap((c) => c.split("/")).sort((a, b) => b.length - a.length).map((c) => c.replaceAll("-", "[- ]")).join("|")})`;
const NAME_COLOR = new RegExp(`\\s+${COLOR_WORD}(?:\\s+e\\s+${COLOR_WORD})?(?=\\s|$)`, "gi");
/** "Blusa longa preta listrada" -> "Blusa longa listrada": várias cores viraram uma peça só */
export const nameWithoutColor = (name: string): string => name.replace(NAME_COLOR, "").trim();

/* ------------------------------ a leitura ------------------------------ */

/** "R$ 1.299,00", "89.90", "1.299" ou "90". Sem ponto nem centavos, só até 3 algarismos: "8990" é 89,90 com os centavos pequenos, ou um código */
const TAG_PRICE = /^(?:R\$\s*)?(?!0\d|0\.\d{3})(?:\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d{1,7},\d{2}|\d{1,7}\.\d{2}|\d{1,3})$/i;
/** Preço da etiqueta em centavos. Parcela, faixa, conta ou qualquer outra palavra: null, a pessoa digita */
export function tagPrice(raw: unknown): number | null {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!TAG_PRICE.test(text)) return null;
  const cents = parseMoney(text);
  return cents > 0 && cents <= MAX_MONEY_CENTS ? cents : null;
}

/** O que se sabe de uma foto, para comparar com outra */
export type Fact = { name?: string | null; section?: string | null; price?: number | null };
/** Tipo, preço da etiqueta ou seção diferente: não são a mesma peça. O que só uma sabe não conta */
export function clash(a: Fact, b: Fact): boolean {
  if (a.price && b.price && a.price !== b.price) return true;
  // a seção de uma etiqueta ou do que não deu para reconhecer é palpite
  if (!a.name || !b.name) return false;
  return pieceType(a.name) !== pieceType(b.name) || Boolean(a.section && b.section && a.section !== b.section);
}
export const clashes = (a: readonly Fact[], b: readonly Fact[]): boolean => a.some((x) => b.some((y) => clash(x, y)));

type Raw = Record<string, unknown>;
/** número de 1 a `max` -> posição; o resto (0 = nenhuma) -> null */
const place = (v: unknown, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= max ? v - 1 : null);

/** Uma leitura por foto, na ordem delas; null = a IA não falou daquela */
export function cleanReadings(items: unknown, count: number, sections: readonly string[]): (PhotoReading | null)[] {
  const raw: (Raw | null)[] = Array.from({ length: count }, () => null);
  for (const it of Array.isArray(items) ? items : []) {
    const i = place((it as Raw | null)?.photo, count);
    if (i !== null) raw[i] ??= it as Raw;
  }

  const facts = raw.map((o) => {
    const section = place(o?.section, sections.length);
    return { name: pieceName(o), section: section === null ? null : sections[section], price: tagPrice(o?.price_tag) };
  });
  /** a primeira foto da peça de cada foto. Só aponta para trás: a de trás já está resolvida, e não há volta */
  const first: number[] = [];
  /** o que as fotos de cada peça dizem, pela primeira delas */
  const said = new Map<number, Fact[]>();
  const back = (v: unknown, i: number) => {
    const k = place(v, i);
    return k !== null && raw[k] ? first[k] : null;
  };
  raw.forEach((o, i) => {
    const same = back(o?.same_as, i);
    const head = same !== null && !clashes(said.get(same)!, [facts[i]]) ? same : i;
    first[i] = head;
    said.set(head, [...(said.get(head) ?? []), facts[i]]);
  });
  const known = (head: number) => said.get(head)!.some((f) => f.name !== null);

  /** a primeira foto do modelo; quem decide é a primeira foto de cada peça, as outras seguem */
  const model: (number | null)[] = [];
  /** o que se sabe do modelo inteiro: a segunda etiqueta pode vir depois da peça dela */
  const ofModel = new Map(said);
  return raw.map((o, i) => {
    const head = first[i];
    if (head !== i) model[i] = model[head];
    else {
      const other = back(o?.same_model_as, i);
      const root = other === null ? null : (model[other] ?? other);
      model[i] = root !== null && known(i) && known(other!) && !clashes(ofModel.get(root)!, said.get(i)!) ? root : null;
      if (model[i] !== null) ofModel.set(root!, [...ofModel.get(root!)!, ...said.get(i)!]);
    }
    if (!o) return null;
    const { name, section, price } = facts[i];
    const color = clean(o.color);
    // não é roupa nem etiqueta de uma peça daqui: o que mais ela disse não serve
    const lost = name === null && said.get(head)!.length === 1;
    return {
      name,
      section: lost ? null : section,
      price: lost ? null : price,
      oneSize: ONE_SIZE.has(clean(o.piece)),
      color: !lost && colors.has(color) ? color : null,
      same: head === i ? null : head,
      otherColor: model[i],
      // vale também sozinha: a peça da etiqueta pode estar no outro lote
      extra: o.extra === true,
    };
  });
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
