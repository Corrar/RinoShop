import { parseOptionGroups, type OptionGroup } from "./cart";
import { choiceAsks } from "./choice-ask";
import { cleanPriceType } from "./price-type";
import type { StoreKind } from "./verticals";

/* ==========================================================================
   Item que vem mais de um ("Combo 2 açaís"): o cliente monta cada um. As
   escolhas do item se repetem por unidade (saleView, em lib/combo.ts); o preço
   é o do conjunto. Aqui também fica o palpite pelo nome: o app sugere, a loja liga.
   Regras puras: servem na tela e no servidor.
   Desenho: docs/superpowers/specs/2026-12-29-combo-monta-cada-um-design.md
   ========================================================================== */

/** `name` = nome de cada unidade ("Açaí"); vazio usa um tirado do nome do item (unitName) */
export type Build = { units: number; name: string };

export const BUILD_MIN = 2;
export const BUILD_MAX = 6;
export const BUILD_NAME_MAX = 30;

const cleanName = (v: unknown) =>
  typeof v === "string"
    ? [...v.replace(/[\p{Cc}\s]+/gu, " ").trim()].slice(0, BUILD_NAME_MAX).join("").trim()
    : "";

/** Product.build limpo; null = item comum (ou gravado de um jeito que não dá para ler) */
export function parseBuild(raw: unknown): Build | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { units, name } = raw as Record<string, unknown>;
  if (!Number.isInteger(units) || (units as number) < BUILD_MIN || (units as number) > BUILD_MAX) return null;
  return { units: units as number, name: cleanName(name) };
}

/** Vendido por kg, medida ou quantidade: não entra em combo, não pode ser um e não se monta por unidade */
export const soldByAmount = (p: { measure?: unknown; options?: unknown }) =>
  p.measure != null || (Array.isArray(p.options) && p.options.some((g) => g?.role === "pack"));

/** Peça de roupa com tamanho ou cor: a quantidade é de cada um, e uma escolha é uma peça */
export const hasAxis = (options: unknown): boolean => Array.isArray(options) && options.some((g) => g?.axis);

/** O que a regra lê do produto (campos como vêm do banco) */
export type BuildItem = {
  name: string;
  description?: string | null;
  options: unknown;
  measure?: unknown;
  priceType?: string | null;
  comboItems?: unknown;
  course?: unknown;
  requiresPrescription?: boolean;
};

/** Dá para montar cada um neste item? Precisa ter o que escolher: um grupo de opções ou sabores escritos na descrição */
export function buildFits(p: BuildItem, kind: StoreKind): boolean {
  if (kind === "service" || p.course != null || p.requiresPrescription || soldByAmount(p) || cleanPriceType(p.priceType) === "QUOTE") return false;
  if ((Array.isArray(p.comboItems) && p.comboItems.length) || hasAxis(p.options)) return false;
  const options = parseOptionGroups(p.options);
  return options.length > 0 || choiceAsks({ name: p.name, description: p.description, options }, kind).some((a) => a.choices.length > 0);
}

/** O que vale na venda: gravado, legível e num item em que faz sentido */
export function buildOf(p: BuildItem & { build?: unknown }, kind: StoreKind): Build | null {
  const b = parseBuild(p.build);
  return b && buildFits(p, kind) ? b : null;
}

/** Os grupos repetidos por unidade, só para as contas de preço (com nome e id certos: saleView, em lib/combo.ts) */
export const eachUnit = (groups: readonly OptionGroup[], units: number): OptionGroup[] =>
  Array.from({ length: units }, (_, i) => groups.map((g) => ({ ...g, role: undefined, unit: String(i + 1) }))).flat();

/** O mesmo, direto do produto: para as listas, que não montam a venda. Item comum: os grupos como vieram */
export function pricedOptions(p: { build?: unknown; options?: unknown; measure?: unknown; priceType?: string | null; comboItems?: unknown }, groups: OptionGroup[]): OptionGroup[] {
  const b = parseBuild(p.build);
  const off = !b || soldByAmount(p) || cleanPriceType(p.priceType) === "QUOTE" || (Array.isArray(p.comboItems) && p.comboItems.length > 0) || hasAxis(p.options);
  return off ? groups : eachUnit(groups, b.units);
}

/* -------------------------- ler o nome do item -------------------------- */

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const NUMBER: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };
/** "dupla de açaí" */
const SETS: Record<string, number> = { dupla: 2, duplinha: 2, trio: 3, quarteto: 4 };
/** depois destas palavras, "2 alguma coisa" é o que vem no item */
const LEADS = new Set(["combo", "combos", "combinho", "kit", "casal", "dupla", "duplinha", "trio", "leve", "leva", "promo", "promocao", "oferta"]);
/** na descrição: "Vem 2 açaís de 300 ml" */
const COMES = new Set(["vem", "vao", "sao", "contem", "inclui", "recebe", "monte"]);
/** entre a palavra e a quantidade */
const FILLER = new Set(["de", "do", "da", "dos", "das", "com", "os", "as", "o", "a", "seu", "seus", "para", "pra"]);
/** antes do nome da coisa: "3 mini pizzas", "2 deliciosos açaís" */
const BEFORE = new Set(["mini", "mega", "super", "delicioso", "deliciosa", "grande", "grandes", "pequeno", "pequena"]);

const MEASURES = "ml l lt litro g gr grama kg quilo cm mm m metro polegada volt w mg oz".split(" ");
/** o que vai dentro, tamanho, tempo, gente: contar isto não é vir mais de um */
const NOT_UNIT = new Set([
  ...MEASURES,
  ...(
    "queijo sabor carne molho recheio ingrediente adicional acompanhamento complemento cobertura fruta ovo proteina guarnicao opcao cor camada andar fatia pedaco bola " +
    "pessoa crianca adulto amigo pax unidade un und peca folha porta boca estacao leite amor irmao tempero massa chocolate " +
    "ano mes mese semana dia hora minuto min vez parcela ponto porcento real centavo combo pague tamanho numero"
  ).split(" "),
]);
const NOT_WORD = new Set(["por", "em", "no", "na", "nos", "nas", "e", "ou", "mais", "sem", "cada", "x", "+", ...FILLER]);

/** o que costuma ser montado: vale sem palavra antes ("2 açaís 500 ml") e na descrição */
const MADE = new Set(
  (
    "acai pizza lanche hamburguer burguer burger hamburgao sanduiche pastel pastelao crepe tapioca panqueca marmita marmitex quentinha prato refeicao salada poke temaki wrap burrito taco " +
    "esfiha esfirra calzone hot hotdog hot-dog cachorro cachorroquente cachorro-quente dog prensado prensada pao misto beirute kebab batata cuscuz yakisoba macarrao sorvete sundae casquinha milkshake milk shake smoothie vitamina suco " +
    "copo tigela pote barca cone cuia cesta bolo torta brownie cupcake"
  ).split(" "),
);
/** embalagem: o açaí vem dentro dela, então "Combo açaí 2 copos" vale */
const HOLDS = new Set(["copo", "tigela", "pote", "barca", "marmita", "cone", "cuia"]);
/** muita gente escreve "2 açaí": estes não pedem o plural */
const SAME = new Set(["acai", "marmitex"]);
/** "2 hambúrgueres" na descrição costuma ser o recheio de um lanche só */
const PATTY = new Set(["hamburguer", "burguer", "burger"]);

/** Uma palavra no singular: "açaís" → "açaí", "pastéis" → "pastel", "pães" → "pão", "x-burguers" → "x-burguer" */
function singular(word: string): string {
  const w = word.toLocaleLowerCase("pt-BR");
  if (w.includes("-")) return w.split("-").map(singular).join("-");
  if (/^a[cç]a[ií]'?s?$/.test(w)) return "açaí";
  const hit = ENDINGS.find(([re]) => re.test(w));
  return hit ? w.replace(hit[0], hit[1]) : w;
}
const ENDINGS: readonly (readonly [RegExp, string])[] = [
  [/(?:ões|oes|ães|aes|ãos)$/, "ão"],
  [/[ée]is$/, "el"],
  [/[óo]is$/, "ol"],
  [/[áa]is$/, "al"],
  [/ns$/, "m"],
  [/([rz])es$/, "$1"],
  [/([^s])s$/, "$1"],
];
const cap = (s: string) => s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1);

type Word = { raw: string; key: string; /** singular, sem acento */ one: string; plural: boolean };

/** Palavras do texto; o que separa partes ("+", "-", vírgula) vira "|" */
function wordsOf(text: string): Word[] {
  return text
    // "2 x açaí" é quantidade; "2 x burguer" são dois X-Burguer
    .replace(/(\d)\s+[x×]\s+(\p{L}+)/giu, (_, n: string, next: string) => (SAME.has(fold(singular(next))) || HOLDS.has(fold(singular(next))) || fold(next) === "pizza" ? `${n}x ${next}` : `${n} x-${next}`))
    .replace(/(^|\s)x\s+(?=\p{L})/giu, "$1x-")
    .replace(/[+|()]|\s[-–—]\s|,(?!\d)/g, " | ")
    .replace(/[:!"“”*]/g, " ")
    .split(/\s+/)
    .map((raw) => raw.replace(/^[.;'’-]+|[.;'’-]+$/g, ""))
    .filter(Boolean)
    .map((raw) => {
      const one = fold(singular(raw));
      return { raw, key: fold(raw), one, plural: one !== fold(raw) };
    });
}

const isMade = (w: Word) => MADE.has(w.one) || /^x-\p{L}/u.test(w.key);
/** "2", "dois", "2x" (com o x, o nome pode vir no singular: "2x açaí") */
const TIMES = /^(\d{1,3})x$/;
const countOf = (w: Word): number | null => (/^\d{1,3}$/.test(w.key) ? Number(w.key) : TIMES.test(w.key) ? parseInt(w.key, 10) : (NUMBER[w.key] ?? null));

/** O nome da coisa que começa aqui, no singular: "Hot dog", "X-tudo", "Pastel" */
function thingAt(words: readonly Word[], start: number): { word: Word; name: string } | null {
  let at = start;
  while (words[at] && BEFORE.has(words[at].key)) at++;
  const w = words[at];
  if (!w || !/^\p{L}/u.test(w.raw) || NOT_WORD.has(w.key)) return null;
  const next = words[at + 1];
  const pair = next && ["hot dog", "milk shake", "cachorro quente"].includes(`${w.one} ${next.one}`);
  if (pair) return { word: { ...w, one: `${w.one}${next.one}`, plural: next.plural }, name: cap(`${singular(w.raw)} ${singular(next.raw)}`) };
  return { word: w, name: cap(singular(w.raw)) };
}

/**
 * O primeiro "2 alguma coisa" do trecho. `strict` (descrição) só aceita o que costuma ser montado; no nome, com
 * "combo" ou "kit" antes, vale qualquer coisa no plural.
 */
function readCount(words: readonly Word[], strict: boolean): Build | null {
  let led = false;
  /** já apareceu o nome de um item ("Crepe 2 queijos"): o número seguinte fala dele */
  let item: Word | null = null;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const set = SETS[w.key];
    if (set && !item && FILLER.has(words[i + 1]?.key ?? "")) {
      const thing = thingAt(words, i + 2);
      if (thing && !NOT_UNIT.has(thing.word.one) && (led || isMade(thing.word) || thing.word.plural)) return { units: set, name: thing.name };
    }
    if (LEADS.has(w.key) || (strict && COMES.has(w.key))) {
      led = true;
      continue;
    }
    const n = countOf(w);
    if (n == null) {
      if (isMade(w)) item = w;
      // "Guaraná 2 L": sem "combo" antes, o número tem de abrir o nome
      else if (!led && i === 0 && !FILLER.has(w.key) && !BEFORE.has(w.key) && !/^\d/.test(w.key)) return null;
      continue;
    }
    const thing = thingAt(words, i + 1);
    if (!thing || NOT_UNIT.has(thing.word.one)) continue;
    if (item && (!led || !HOLDS.has(thing.word.one))) return null;
    const made = isMade(thing.word);
    // "Combo 2 X-Salada" é o combo de número 2
    if (!thing.word.plural && !SAME.has(thing.word.one) && !(TIMES.test(w.key) && made)) return null;
    if (!made && (strict || !led)) return null;
    return n >= BUILD_MIN && n <= BUILD_MAX ? { units: n, name: thing.name } : null;
  }
  return null;
}

/** "Açaí em dobro", "Açaí 500 ml em dobro" (e não "com queijo em dobro") */
function readDouble(words: readonly Word[]): Build | null {
  const at = words.findIndex((w, i) => w.key === "em" && words[i + 1]?.key === "dobro");
  if (at < 0) return null;
  const before = words.slice(0, at).filter((w) => !LEADS.has(w.key) && !FILLER.has(w.key) && !BEFORE.has(w.key) && !/^\d/.test(w.key) && !MEASURES.includes(w.one));
  if (before.length !== 1 || !isMade(before[0])) return null;
  return { units: 2, name: cap(singular(before[0].raw)) };
}

/** "Leve 3 e pague 2 pizzas" → "Leve 3 pizzas" */
const withoutPay = (s: string) => s.replace(/\s+(?:e\s+)?pag(?:ue|a)\s+(?:\d+|dois|duas|uma?)\b/giu, "");

/** A loja já separou por unidade ("Sabor do 1º açaí", "Açaí 2: adicionais"), ou cada grupo já pede uma escolha para cada um */
function alreadySplit(options: unknown, units: number): boolean {
  const groups = parseOptionGroups(options);
  if (!groups.length) return false;
  if (groups.some((g) => /\b(?:[12]\s*[ºª°]|primeir[oa]|segund[oa])/iu.test(fold(g.name)))) return true;
  const ends = groups.map((g) => /^(.*?)\s*\b(\d)(?:\s*:.*)?$/.exec(fold(g.name))).filter((m) => m !== null);
  if (ends.some((m) => m[2] === "1") && ends.some((m) => m[2] === "2")) return true;
  return groups.every((g) => g.min === units && g.max === units);
}

/**
 * Pelo nome (ou pela descrição), este item vem mais de um? "Combo 2 açaís" → { units: 2, name: "Açaí" }; "Pizza 4 queijos" → null.
 * Só lê o texto e se a loja já separou os grupos: se dá para montar cada um, quem diz é buildFits (ou use suggestBuild).
 */
export function guessBuild(p: { name: string; description?: string | null; options?: unknown }): Build | null {
  if (soldByAmount({ options: p.options })) return null;
  const words = wordsOf(withoutPay(p.name));
  let guess = readDouble(words) ?? readCount(words, false);
  if (!guess && !saysOther(words)) guess = fromDescription(words, p.description ?? "");
  if (!guess || alreadySplit(p.options, guess.units)) return null;
  return { units: guess.units, name: cleanName(guess.name) };
}

/** O nome já deu outra conta ("10 coxinhas", "Combo 1 açaí + 1 suco"): a descrição não manda nele */
const saysOther = (words: readonly Word[]) =>
  words.some((w, i) => {
    const n = countOf(w);
    const thing = n == null ? null : thingAt(words, i + 1);
    return Boolean(thing && !NOT_UNIT.has(thing.word.one) && (thing.word.plural || n === 1 || isMade(thing.word)));
  });

function fromDescription(name: readonly Word[], description: string): Build | null {
  const led = name.some((w) => LEADS.has(w.key));
  const own = name.filter(isMade);
  for (const part of description.split(/\r?\n|[.;!?](?=\s|$)/)) {
    const g = readCount(wordsOf(withoutPay(part)), true);
    if (!g) continue;
    const key = fold(g.name);
    if (PATTY.has(key) && !led) return null;
    // "X-tudo: vem 2 hambúrgueres" é um lanche só; "Combo casal: 2 lanches" e "Açaí: vem 2 copos" não
    if (own.length && !own.some((w) => w.one === key) && !HOLDS.has(key)) return null;
    return g;
  }
  return null;
}

/** Vale sugerir ligar? O item ainda é comum, dá para montar cada um e o texto diz que vem mais de um */
export const suggestBuild = (p: BuildItem & { build?: unknown }, kind: StoreKind): Build | null =>
  parseBuild(p.build) || !buildFits(p, kind) ? null : guessBuild(p);

/* -------------------------- nome das unidades -------------------------- */

/** "Açaí": o que a loja escreveu ou, em branco, o que dá para ler no nome do item; sem nada, "Unidade" */
export function unitName(build: Pick<Build, "name">, itemName: string): string {
  const own = cleanName(build.name);
  if (own) return own;
  const read = guessBuild({ name: itemName })?.name;
  if (read) return read;
  const words = wordsOf(itemName);
  const at = words.findIndex(isMade);
  return (at >= 0 && cleanName(thingAt(words, at)?.name)) || "Unidade";
}

/** ["Açaí 1", "Açaí 2"] */
export const unitNames = (build: Build, itemName: string): string[] => {
  const name = unitName(build, itemName);
  return Array.from({ length: build.units }, (_, i) => `${name} ${i + 1}`);
};
