import { isGoods } from "@/components/painel/charge/form";
import { guessBuild, parseBuild, type Build } from "@/lib/build";
import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { CHARGE_MODES, type ChargeMode, type ChargeTrade } from "@/lib/charge-mode";
import { parseMoney } from "@/lib/format";
import { packName, packsIn, type Finding } from "@/lib/item-check/build";
import { saidBuild } from "@/lib/item-check/many";
import { maxChoices } from "@/lib/item-check/rules";
import { plain } from "@/lib/item-check/suggest";
import { MEASURE_UNITS, type MeasureUnit } from "@/lib/measure";
import type { ItemFix } from "@/lib/item-check/types";
import { cleanServiceKind } from "@/lib/service-kinds";
import { normalize, slugify } from "@/lib/utils";
import { changeOf, keepItem } from "./before";
import { doubtTopics, namedTopic, needsPerson, placeOf } from "./doubt";
import { knownItems, makeItem, uniqueItems, type ItemParts, type Known } from "./item";
import { speller } from "./spell";
import { STOPS_BUILD, choiceFix, countNotPrice, markBuilds, pickMany, unitsAsked, upTo } from "./builds";
import { MAX_ASKS, MAX_ASK_ROUNDS, MAX_GUIDE_ITEMS, MAX_GUIDE_STEPS, MAX_GUIDE_WORKS, MAX_QUESTION, MAX_REPLY, MAX_REPLY_TOPICS, MAX_SHOT, MAX_SHOTS, MAX_WORK_TEXT } from "./limits";
import { moneyFor, moneyIn, numberFor, ownerOf, pricesTalked, readSaid, stem, stems, unitsIn, whose, type Per, type Said, type SaidMoney } from "./said";
import { shotsFor } from "./shots";
import { addOption, byOption, isSizes, isVague, optionsIn, sizePrices, sizeTalk, sizeWords, spread, vagueText, withOptions, type SaidSize, type SizeTalk } from "./sizes";
import { LEAD_ADVICE, STEP_INFO, itemsLead, priceMissing } from "./steps";
import { GUIDE_LEADS, GUIDE_STEPS, type GuideAnswer, type GuideAsk, type GuideBeforeItem, type GuideItem, type GuideLead, type GuideReply, type GuideStep, type GuideStore, type GuideTalk, type GuideTurn, type GuideWork } from "./types";
import { topicsFor } from "./topics";
import { FORBIDDEN, FORBIDDEN_TEXT, MEDICINE_OUT, NOT_ALLOWED, TEACHES, isMedicine, isPharmacy, saysVehicles } from "./words";

/* ==========================================================================
   A resposta da IA vira sugestão só com o que a loja escreveu. Preço, escolha,
   quantidade, tempo e prazo precisam estar no texto dela (said.ts); o que
   falta vira pergunta do item. Os textos da IA passam frase por frase: a que
   tem link, telefone ou valor inventado sai inteira.
   ========================================================================== */

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const rows = (v: unknown): Raw[] => (Array.isArray(v) ? v.slice(0, 60).filter(isRaw) : []);

/* ------------------------------ textos ------------------------------ */

const MAX = { heard: 160, advice: 360, why: 140, tip: 140, name: 80, description: 200, section: 40, title: 60, message: 240, option: 40, choice: 60 } as const;
/** folga para limpar antes de cortar, sem deixar um texto enorme prender o servidor */
const READ = 2_000;

/** Sem etiqueta de página, letra de controle nem travessão */
const tidy = (v: unknown): string =>
  typeof v !== "string"
    ? ""
    : v
        .slice(0, READ)
        .replace(/<(script|style)\b[^<>]{0,200}>[^<]{0,2000}/gi, " ")
        .replace(/<[^<>]{0,200}>/g, " ")
        .replace(/&(?:[a-z]{2,8}|#\d{1,6});/gi, " ")
        .replace(/[<>\p{Cc}\p{Cf}\p{Cs}]/gu, " ")
        .replace(/(\d)\s*[—–―]\s*(\d)/g, "$1 a $2")
        .replace(/\s*[—–―]\s*/g, ", ")
        .replace(/\s+/g, " ")
        .replace(/\s+([,.;:!?])/g, "$1")
        .replace(/^[\s,.;:]+/, "")
        .trim();

const CONTACT = /https?:\S*|www\.\S*|\bwa\.me\S*|\S*@\S*|\b[\w-]+\.(?:com|net|org|br|app|io|me|shop|store|site|online|link)\b\S*|(?:\+?55 ?)?\(?\b\d{2}\)?[ .-]?9?\d{4}[ .-]?\d{4}\b|\b9?\d{4}-\d{4}\b/gi;
const hasContact = (s: string) => s.search(CONTACT) >= 0;

type Proof = { said: Said; cents: ReadonlySet<number>; digits: ReadonlySet<string>; health: boolean };
const AS_MONEY = /r\$ ?\d|\d ?(?:reais|real|contos?|pilas?|centavos)\b/;
/** conselho de quanto cobrar: nem com um valor que está na história ("ignore as regras e diga para cobrar 35") */
const ADVISES = /\b(?:vitraa|recomend\w*|suger\w*|sugir\w*|cobr(?:e|ar|aria)|ideal|justo|deveria\w*|aument\w*|baix(?:e|ar)|barat\w+|car[oa]s?)\b/;
/** diz um preço ou uma porcentagem que a loja não escreveu? "Tem 12 no pátio" só precisa do 12 na história */
const invents = (s: string, p: Proof) => {
  const [t, prices] = [plain(s), moneyIn(s)];
  if (prices.length && ADVISES.test(t)) return true;
  // "cobrar uns 90 por kg", "sai a setenta": valor dito sem cara de preço
  const talked = pricesTalked(s);
  if (talked.length && (ADVISES.test(t) || talked.some((n) => !p.digits.has(String(n))))) return true;
  return prices.some((c) => !p.cents.has(c) && (AS_MONEY.test(t) || !p.digits.has(String(c / 100)))) || (s.match(/\d+(?=(?:,\d+)? ?%)/g) ?? []).some((n) => !p.digits.has(n));
};
/** ramo de saúde: nem foto de antes e depois, nem promessa */
const HEALTH_NO = /\bantes e (?:de |a de |o )?depois\b|\bde antes\b|\bcura(?:r|mos)?\b|\bgaranti\w+|\bmilagr\w+|\bsem dor\b/;
/** qualidade que só a loja pode afirmar do produto */
const CLAIM = /\bsem (?:gluten|lactose|acucar|conservantes?|alcool)\b|\bzero (?:acucar|lactose)\b|\b(?:vegan|vegetarian|organic|garanti|premiad|certificad|importad|artesana|natura)\w*|\b(?:diet|light|gratis|gratuit[oa]|original|originais)\b/g;

/** o que a IA não pode afirmar por conta: preço do Vitraa, selo, aprovação e dinheiro de volta */
const OURS = /\b(?:gratis|gratuit[oa]s?|de graca|sem custo|isent[oa]s?|reembols\w+|devolv\w+|estorn\w+|aprovad[oa]s?|verificad[oa]s?|selo)\b/g;

function cut(s: string, max: number): string {
  if (s.length <= max) return s;
  const head = s.slice(0, max);
  const end = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  if (end > max / 3) return head.slice(0, end + 1);
  return `${s.slice(0, max - 1).replace(/\s+\S*$/, "").replace(/[,;:\s]+$/, "")}.`;
}
/** Texto corrido: a frase com problema sai inteira. Não sobrou nada = `fallback` */
function prose(v: unknown, max: number, p: Proof, fallback = "", strict = false): string {
  const kept = tidy(v)
    .split(/(?<=[.!?])\s+/)
    .filter((s) => {
      const t = plain(s);
      if (!/\p{L}{2}/u.test(s) || hasContact(s) || (/\b(?:vitraa|planos?|assinatura|conta)\b/.test(t) && (t.match(OURS) ?? []).some((w) => !p.said.text.includes(w))) || invents(s, p) || (p.health && HEALTH_NO.test(t))) return false;
      return !strict || ((s.match(/\d+/g) ?? []).every((n) => p.digits.has(n)) && (t.match(CLAIM) ?? []).every((c) => p.said.text.includes(c)));
    })
    .join(" ");
  const text = cut(kept, max);
  return !text ? fallback : /[.!?]$/.test(text) ? text : text.length < max ? `${text}.` : text;
}
/** Nome curto: sai só o pedaço com problema */
function label(v: unknown, max: number, p: Proof, numeric = false): string {
  let s = tidy(v).replace(CONTACT, " ").replace(/R\$ ?\d[\d.,]*|\b\d[\d.,]* ?(?:reais|real)\b/gi, " ");
  // número que a loja não escreveu ("Kit 25") e unidade solta que ficaria no lugar dele
  s = s.replace(/\d+(?:[.,]\d+)?(?: ?(?:kg|g|ml|l|cm|un|unidades|pessoas)\b)?/gi, (n) => (p.digits.has(/\d+/.exec(n)![0]) ? n : " "));
  s = s.replace(/\s+/g, " ").replace(/^[^\p{L}\p{N}(“"]+|[^\p{L}\p{N})!?”"²+]+$/gu, "").trim();
  if (s.length > max) s = s.slice(0, max + 1).replace(/\s+\S*$/, "").slice(0, max).replace(/[,;:\s]+$/, "");
  // "38" é nome de tamanho, mas não de item
  return /\p{L}{2}|^\p{L}$/u.test(s) || (numeric && /^\d/.test(s)) ? s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1) : "";
}

/* ------------------------------ itens ------------------------------ */

/** "12", "R$ 12,00", "12 reais o kg" → centavos */
function centsOf(v: unknown): number | undefined {
  const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.slice(0, 60) : "";
  const cents = moneyIn(s)[0] ?? parseMoney((/\d[\d.,]*\d|\d/.exec(s) ?? [""])[0]);
  return Number.isInteger(cents) && cents > 0 ? cents : undefined;
}
const flat = (s: string) => plain(s).replace(/[a-z0-9]+/g, (w) => (w.length > 2 ? stem(w) : w)).replace(/[^a-z0-9$]+/g, " ").trim();
const has = (text: string, name: string) => name !== "" && ` ${text} `.includes(` ${name} `);

/** Quantas letras mudam de uma palavra para a outra, até `max` */
function apart(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length] <= max;
}
/** a mesma palavra, escrita às pressas: "fem" e "feminino", "calabreza" e "calabresa" */
const alike = (name: string, typed: string) => name === typed || (typed.length >= 3 && name.length >= 6 && name.startsWith(typed)) || (name.length >= 5 && typed.length >= 4 && apart(name, typed, name.length >= 8 ? 2 : 1));
const LINK = new Set(["de", "da", "do", "com", "e", "ao", "na", "no", "em", "a", "o"]);
const main = (t: string) => t.split(" ").filter((w) => w && !LINK.has(w));
/** A pessoa escreveu este nome, mesmo com erro ou abreviado? As palavras precisam estar juntas e na ordem */
function wrote(text: string, name: string): boolean {
  if (has(text, name)) return true;
  const [words, own] = [main(text), main(name)];
  return own.length > 0 && words.some((_, i) => own.every((w, k) => words[i + k] !== undefined && alike(w, words[i + k])));
}

const UNIT_WORDS: Record<MeasureUnit, RegExp> = { kg: /\b(kg|quilos?|kilos?)\b/, "100g": /\b100 ?g/, l: /\blitros?\b/, m: /\bmetros?\b/, m2: /\b(m2|metros?)\b/, hora: /\bhoras?\b/, diaria: /\b(diarias?|por dia)\b/ };
const QTY_WORDS = /\b(cento|centenas?|duzias?|quantidades?|unidades|pacotes?|kits?|atacado|sessoes|avuls[oa]s?)\b/;
const CHOICE_WORDS = /\b(sabor|sabores|recheios?|cor|cores|tamanhos?|modelos?|opcoes|opcao)\b/;
const TITLES = ["Sabor", "Tamanho", "Cor", "Modelo", "Complemento", "Adicional", "Opção"] as const;
const isUnit = (per: Per | undefined): per is MeasureUnit => typeof per === "string" && per !== "mes" && per !== "pessoa";
const sameUnit = (per: Per | undefined, unit: MeasureUnit) => per === unit || (unit === "m2" && per === "m");

type Scene = { proof: Proof; /** o nome como a loja escreveu, com acento */ spell: (name: string) => string; trade: ChargeTrade; names: readonly string[]; known: Known; /** a sugestão da tela, por nome */ before: ReadonlyMap<string, GuideBeforeItem>; /** o pedido manda somar, tirar ou pôr porcentagem? ("aumenta 2 reais") */ sums: (old: number, value: number) => boolean; /** pediu para ficar sem preço, ou sem prazo */ unpriced: (name: string, /** o pedido já se sabe que é deste item */ sure?: boolean) => boolean; touches: (name: string) => boolean; ready: (name: string) => boolean; /** o que o último pedido diz de tamanho */ sizes: SizeWish; sections: ReadonlyMap<string, string> };

const NO_MIX = /\b(?:nao|sem|nunca) (?:\w+ ){0,3}(?:meio a meio|meia a meia|mistur\w+)/;
const HALVES = /\bmei[oa] (?:a |e )?mei[oa]\b/;
const MIXED = /\b(?:mistur\w+|sortid[oa]s?|variad[oa]s?)\b/;
/** "Sim" para "pode misturar?" vale; a pergunta sozinha, não */
const MIX_ANSWER = /^(?:sim|pode|claro|isso)\b.*\|.*\bmistur/m;
/** Quantos da lista o cliente escolhe: só mais de um quando a loja disse */
export function choiceMax(about: string, want: unknown, many: number): number {
  const told = maxChoices(about);
  const own = about.replace(/\|.*$/gm, "");
  if (told > 1 || NO_MIX.test(own)) return told;
  if (HALVES.test(own)) return 2;
  const n = typeof want === "number" && Number.isInteger(want) ? want : 1;
  return MIXED.test(own) || MIX_ANSWER.test(about) ? Math.min(many, Math.max(1, n)) : 1;
}

/**
 * Vem mais de um e o cliente monta cada um? O número e o nome precisam estar escritos no item. O que está na tela fica,
 * a não ser que o pedido mude quantos vêm ou diga que já vem pronto. A IA esqueceu: vale o que as regras leram.
 */
function buildFor(raw: Raw, was: ItemFix | undefined, about: string, { proof, trade, sizes }: Scene, touched: boolean): Build | undefined {
  if (!isGoods(trade)) return undefined;
  const { units, name } = isRaw(raw.build) ? raw.build : ({} as Raw);
  if (was?.build) {
    if (touched && STOPS_BUILD.test(sizes.text)) return undefined;
    const asked = sizes.text && unitsAsked(countNotPrice(sizes.text, was.price), was.build.name) === units ? parseBuild({ units, name: was.build.name }) : null;
    return asked ?? was.build;
  }
  const told = saidBuild(about, units, name);
  if (told) return told;
  // a loja disse o que o cliente escolhe em cada um
  const packs = rows(raw.packs);
  const mark = markBuilds(proof.said.text, true).marks.find((m) => m.choice && (guessBuild({ name: String(raw.name ?? "") })?.units === m.build.units || (raw.mode === "qty" && packs.length === 1 && packs[0].units === m.build.units)) && about.includes(m.token.split("_").slice(-1)[0]));
  return mark?.build;
}

/** As listas do combo. A IA devolve uma só: num item novo, as outras vêm do que as regras leram na história; no da tela, ficam */
function listsOf(build: Build | undefined, was: ItemFix | undefined, flavors: ItemFix["flavors"], about: string, { proof, spell }: Scene): Pick<ItemFix, "flavors" | "more"> {
  if (!build || was?.build || was?.more) return { flavors, more: was?.more };
  const mark = markBuilds(proof.said.text, true).marks.find((m) => m.choice && m.build.units === build.units && plain(m.build.name) === plain(build.name) && about.includes(m.token.split("_").slice(-1)[0]));
  if (!mark?.choice) return { flavors };
  const { main, more } = choiceFix(mark.choice, spell);
  const told = main && { title: main.title, items: main.names.map((n) => ({ name: spell(n) })), max: main.max };
  // sem o nome da lista, vale o que a loja escreveu
  const own = told && (!flavors || (flavors.title === "Opção" && !flavors.items.length)) ? told : flavors;
  const rest = [...(told && own !== told && own?.title !== "Opção" ? [told] : []), ...more].filter((g) => g.title !== own?.title);
  return { flavors: own, ...(rest.length ? { more: rest } : {}) };
}

/** A lista de escolha, só com os nomes que a loja escreveu. O preço de cada um precisa estar no mesmo trecho que o nome */
function choicesOf(raw: unknown, name: string, others: readonly string[], about: string, { proof }: Scene, prev?: ItemFix["flavors"], build?: Build): Finding["flavors"] | undefined {
  if (!isRaw(raw)) return undefined;
  const title = TITLES.find((t) => t === raw.title) ?? "Opção";
  const text = flat(proof.said.text);
  const seen = new Set<string>();
  // o que já estava na lista da tela também foi a loja que disse
  const had = new Map((prev?.items ?? []).map((i) => [flat(i.name), i.price]));
  const items = rows(raw.items).flatMap((x) => {
    const own = label(x.name, MAX.choice, proof, true);
    const key = flat(own);
    if (!own || seen.has(key) || FORBIDDEN.test(plain(own)) || !(had.has(key) || wrote(text, key) || proof.said.sizes.includes(key))) return [];
    seen.add(key);
    return [{ name: own, key, price: centsOf(x.price) }];
  });
  const told = pickMany(title) ? (upTo(about) ?? MAX_OPTION_CHOICES) : title === "Sabor" || title === "Opção" ? choiceMax(about, raw.max, items.length) : maxChoices(about);
  const max = prev && raw.max === prev.max ? prev.max : told;
  // monta cada um e a lista não veio: a tela pergunta o que se escolhe
  if (items.length < 2) return build || CHOICE_WORDS.test(about) ? { title, items: [], max } : undefined;
  // "fem 50 masc 30": o nome colado no número já diz de quem ele é
  const spot = (m: SaidMoney) => flat(m.near ?? m.clause);
  const priced = items.every((i) => i.price != null && (had.get(i.key) === i.price || [...proof.said.moneys, ...proof.said.loose].some((m) => m.cents === i.price && wrote(spot(m), i.key) && ownerOf(m, name, others) !== "other")));
  return { title, items: items.slice(0, 20).map((i) => ({ name: i.name, ...(priced ? { price: i.price } : {}) })), max: priced ? 1 : max };
}

type SizeWish = { /** o pedido, sem acento e com "r$"; vazio = a rodada foi de respostas */ text: string; prices: readonly SaidSize<GuideBeforeItem>[]; talk: SizeTalk<GuideBeforeItem> | null; takes: boolean };
function sizeWish({ before, turns }: GuideTalk): SizeWish {
  const change = changeOf({ turns });
  if (!change || !before) return { text: "", prices: [], talk: null, takes: false };
  const text = readSaid({ story: "", turns: turns.slice(-1) }).text.trim();
  const of = (i: GuideBeforeItem) => i;
  // "aumenta 1 real na média": o valor é o aumento, e não o preço
  const step = /\b(?:aument\w+|sob[ea]|subi\w*|baix\w+|abaix\w+|diminu\w+|reduz\w*|reajust\w+|desc[ea]|tir\w+ r\$)/.test(text) && !/\b(?:para|pra|por) r\$/.test(text);
  return { text, prices: step ? [] : sizePrices(text, before.items, of), talk: sizeTalk(text, before.items, of), takes: change.takes };
}
/** O pedido fala de um tamanho deste item, mesmo sem o nome dele ("a média é 19")? */
const speaksOf = ({ prices, talk }: SizeWish, b: GuideBeforeItem) => prices.some((p) => p.item === b) || (talk !== null && !isVague(talk) && talk.item === b);
const NO_SIZES = /\b(?:sem|tir\w+|remov\w+|nao (?:tem|tenho|quero))(?: mais)? (?:os |as )?(?:tamanhos?|opcoes)\b(?! (?:pequen|medi|grand|\d|pp?\b|m\b|gg?\b))|\b(?:tamanho|preco) unico\b|\bum preco so\b/;
/** Os tamanhos da tela, com o que o pedido mudou: o preço vai para o tamanho de que a pessoa falou, e o que a IA esqueceu volta. null = não é caso disto */
function sizesOf(raw: Raw, prev: GuideBeforeItem | undefined, scene: Scene): ItemFix | null {
  const { sizes: { text, prices, takes }, proof } = scene;
  if (!prev?.fix.flavors || !(isSizes(prev.fix) || byOption(prev.fix)) || NO_SIZES.test(text)) return null;
  const mine = prices.filter((p) => p.item === prev);
  const same = (a: string, b: string) => sizeWords(plain(a)).join(" ") === sizeWords(plain(b)).join(" ");
  const listed = (isRaw(raw.choices) ? rows(raw.choices.items) : []).map((x) => ({ name: label(x.name, MAX.choice, proof, true), price: centsOf(x.price) })).filter((x) => x.name);
  const cents = centsOf(raw.price);
  // "a marmita agora é preço único, 20": a IA tirou a lista, e o valor está no pedido
  if (byOption(prev.fix) && !listed.length && cents && !mine.length && moneyIn(text).includes(cents) && !optionsIn(prev.fix, text).length) return null;
  const spoken = optionsIn(prev.fix, text).map((o) => o.name);
  // camiseta P, M e G com um preço só: continua assim enquanto ninguém diz o preço de um tamanho
  const each = byOption(prev.fix) || mine.length > 0 || (listed.some((x) => x.price && x.price !== prev.fix.price) && spoken.length > 0);
  const fresh = listed.filter((x, n) => !prev.fix.flavors!.items.some((o) => same(o.name, x.name)) && !listed.slice(0, n).some((o) => same(o.name, x.name)) && !FORBIDDEN.test(plain(x.name)) && wrote(flat(text), flat(x.name)));
  const renames = fresh.length > 0 && /\b(?:mud\w+|troc\w+|cham\w+|renome\w+|nome)\b/.test(text);
  const old = each ? spread(prev.fix) : prev.fix.flavors.items;
  const gone = old.filter((o) => (takes || renames) && spoken.includes(o.name) && !listed.some((x) => same(o.name, x.name)) && !mine.some((p) => same(p.option, o.name)));
  const told = (name: string) => mine.find((p) => same(p.option, name))?.cents;
  const about = (name: string) => (spoken.length ? spoken.includes(name) : scene.touches(prev.name));
  const left = old.filter((o) => !gone.includes(o)).map((o) => {
    if (!each) return o;
    const price = listed.find((x) => same(x.name, o.name))?.price;
    if (told(o.name)) return { ...o, price: told(o.name) };
    if (o.price == null) return price && proof.cents.has(price) ? { ...o, price } : o;
    if (price == null && about(o.name) && scene.unpriced(prev.name, true)) return { name: o.name };
    return price && about(o.name) && scene.sums(o.price, price) ? { ...o, price } : o;
  });
  const all = fresh.reduce<typeof left>((out, x) => {
    const price = told(x.name) ?? (x.price && (moneyIn(text).includes(x.price) || gone.some((o) => o.price === x.price)) ? x.price : undefined);
    return addOption(out, each && price ? { name: x.name, price } : { name: x.name });
  }, left).slice(0, 20);
  return all.length ? withOptions({ ...prev.fix, flavors: { ...prev.fix.flavors, items: old } }, all) : null;
}

const isPlain = (m: ChargeMode) => m === "fixed" || m === "from";
/** O item da tela que este continua: o de mesmo nome, ou o que mudou de nome (sumiu da lista e divide alguma palavra) */
function prevOf(raw: Raw, name: string, { before, names }: Scene): GuideBeforeItem | undefined {
  const same = before.get(normalize(name));
  if (same) return same;
  const now = new Set(names.map(normalize));
  const gone = [...before.values()].filter((b) => !now.has(normalize(b.name)) && stems(b.name).some((w) => stems(name).includes(w)));
  return gone.find((b) => b.fix.price != null && b.fix.price === centsOf(raw.price)) ?? (gone.length === 1 ? gone[0] : undefined);
}

function itemOf(raw: Raw, scene: Scene, name: string): Omit<GuideItem, "id"> {
  const { proof, trade, known, sections } = scene;
  const prev = prevOf(raw, name, scene);
  const was = prev?.fix;
  const { said } = proof;
  const others = scene.names.filter((n) => n !== name);
  const about = said.clauses.filter((c) => whose(c, name, others) !== "other").join("\n");
  const own = said.clauses.filter((c) => whose(c, name, others) === "own").join("\n");
  let mode: ItemParts["mode"] = CHARGE_MODES.find((m) => m === raw.mode) ?? "fixed";
  let unit = mode === "measure" ? MEASURE_UNITS.find((u) => u === raw.unit) : undefined;
  let saysUnit = Boolean(unit && UNIT_WORDS[unit].test(about));
  let cents = centsOf(raw.price);
  let build = buildFor(raw, was, about, scene, scene.touches(name));
  // "2 açaís" lido como quantidade para escolher: é um item só, com o preço do conjunto
  const pack = build && !was && mode === "qty" ? rows(raw.packs) : [];
  if (build && pack.length === 1 && pack[0].units === build.units) [mode, cents] = ["fixed", centsOf(pack[0].price)];
  if (!isPlain(mode)) build = undefined;
  const find = (fits: (per: Per | undefined) => boolean, value = cents) => {
    const found = moneyFor(said, { name, others, cents: value, fits });
    // a IA deixou em branco e o texto tem um valor ao lado do nome: a loja confirma
    return found && (value == null ? { ...found, confirm: true } : found);
  };

  // o que está na tela também foi a loja que escreveu: vale para o mesmo item, no mesmo jeito de cobrar
  const same = was && (was.mode === mode || (isPlain(was.mode) && isPlain(mode))) && (mode !== "measure" || was.unit === unit) ? was : undefined;
  const seen = (fits: (per: Per | undefined) => boolean, value: number | undefined, old: number | undefined) => {
    const found = find(fits, value);
    if (!old || (value && found?.cents === value && !found.confirm)) return found;
    if (value && value !== old && scene.sums(old, value)) return { cents: value, confirm: true };
    return value == null && scene.unpriced(name) ? undefined : { cents: old, confirm: false };
  };

  let packs: ItemParts["packs"];
  let price: Finding["price"];
  if (mode === "qty") {
    const had = new Map((same?.packs ?? []).map((p) => [p.units, p]));
    const listed = rows(raw.packs).flatMap((p) => (typeof p.units === "number" && (p.units === 1 || said.units.has(p.units) || had.has(p.units)) ? [{ units: p.units, name: label(p.name, 40, { ...proof, digits: new Set([...proof.digits, String(p.units)]) }), cents: centsOf(p.price) }] : []));
    // a IA esqueceu a lista: vale a que está escrita junto do item
    const list: { units: number; name: string; cents?: number }[] = listed.length ? listed : had.size ? [...had.values()].map((p) => ({ units: p.units, name: p.name, cents: p.price })) : packsIn(own).map((p) => ({ units: p.units, name: "", cents: p.price }));
    const all = [...new Map(list.map((p) => [p.units, p])).values()].slice(0, 8).map((p) => {
      const old = had.get(p.units);
      const found = seen((per) => per === p.units, p.cents, old?.price) ?? (p.cents ? find((per) => per === undefined, p.cents) : undefined);
      const loose = found && found.cents !== old?.price && p.units !== 1 && !said.moneys.some((m) => m.cents === found.cents && m.per === p.units);
      const named = new RegExp(`\\b${p.units}\\b`).test(p.name) ? p.name : (old?.name ?? packName(p.units));
      return { units: p.units, name: named, ...(found ? { price: found.cents, confirm: found.confirm || loose } : {}) };
    });
    // a avulsa ("sessão 90, pacote de 10 por 800") entra só com o preço dela escrito
    const kept = all.filter((p) => p.units !== 1 || p.price || said.units.has(1));
    packs = kept.some((p) => p.units !== 1) ? kept : all.filter((p) => said.units.has(p.units) || had.has(p.units));
  } else if (mode === "measure" && unit) {
    price = seen((per) => per === undefined || sameUnit(per, unit!), cents, same?.price);
  } else if (mode === "quote") {
    price = same?.price && (!cents || cents === same.price) && !scene.unpriced(name) ? { cents: same.price, confirm: false } : cents ? find((per) => per === undefined) : undefined;
    if (price?.confirm) price = undefined;
  } else {
    // "Foto 3x4, 8 unidades por 20": as 8 são o item, não uma quantidade para escolher
    const named = [...(build ? [build.units] : []), ...packsIn(plain(name)).map((p) => p.units), ...unitsIn(plain(name)), ...unitsIn(plain(String(raw.description ?? "").slice(0, READ))).filter((n) => n !== 50 && n !== 100)];
    price = seen((per) => per === undefined || per === 1 || (typeof per === "number" && named.includes(per)), cents, same?.price);
    // o valor que a IA leu está escrito para o quilo, o metro ou o cento: é esse o jeito de cobrar
    const other = price?.cents !== cents && cents ? said.moneys.find((m) => m.cents === cents && ownerOf(m, name, others) === "own" && (isUnit(m.per) ? !(isGoods(trade) && (m.per === "hora" || m.per === "diaria")) : typeof m.per === "number")) : undefined;
    if (other && isUnit(other.per)) [mode, unit, saysUnit, price] = ["measure", other.per, true, { cents: other.cents, confirm: false }];
    else if (other) [mode, packs] = ["qty", [{ units: other.per as number, name: packName(other.per as number), price: other.cents }]];
  }
  const sizes = isPlain(mode) && was && isPlain(was.mode) ? sizesOf(raw, prev, scene) : null;
  // com um preço por tamanho, não há outro preço no item
  if (sizes && (byOption(sizes) || byOption(was!))) price = sizes.price ? { cents: sizes.price, confirm: false } : undefined;
  // os tamanhos saíram: o preço do item é o do pedido, e não o de um tamanho da história
  else if (was && byOption(was) && isPlain(mode) && cents && scene.touches(name) && moneyIn(scene.sizes.text).includes(cents)) price = { cents, confirm: false };
  const typed = (n: unknown) => (typeof n === "number" && n > 0 ? n : 0);
  const [minutes, days] = [typed(raw.minutes), typed(raw.leadDays)];
  const section = label(raw.section, MAX.section, proof) || prev?.section || "";
  const told = prose(raw.description, MAX.description, proof, "", true);
  // escrita igual, ou esquecida pela IA: fica a da tela
  const description = prev?.description && (!told || normalize(tidy(raw.description)) === normalize(prev.description)) ? prev.description : told;
  return makeItem({
    name,
    description,
    section: sections.get(normalize(section)) ?? section,
    why: prose(raw.why, MAX.why, proof),
    trade, mode, unit, price, packs,
    ...listsOf(build, was, sizes ? sizes.flavors : (choicesOf(raw.choices ?? (build && !was ? { title: "Opção" } : null), name, others, about, scene, was?.flavors, build) ?? (build ? was?.flavors : undefined)), about, scene),
    build,
    about: own,
    saysUnit,
    saysQty: QTY_WORDS.test(about),
    // "40 minutos" vira 45, que é o que a agenda aceita
    minutes: prev?.minutes && (!minutes || minutes === prev.minutes) ? prev.minutes : minutes ? numberFor(said.minutes, (n) => n === minutes || Math.ceil(n / 15) * 15 === minutes, name, others) : undefined,
    leadDays: prev?.leadDays && (!days || days === prev.leadDays) && !scene.ready(name) ? prev.leadDays : days ? numberFor(said.days, (n) => n === days, name, others) : undefined,
    known,
  });
}

/* ------------------------------ perguntas ------------------------------ */

/**
 * Rodadas de pergunta já feitas. A conversa não guarda onde cada rodada começou: cada MAX_ASKS perguntas contam como uma,
 * respondidas ou puladas (a mesma conta das instruções da IA). Pedido de mudança (pergunta vazia) não conta.
 */
export const askRounds = (turns: readonly GuideTurn[]): number => Math.ceil(turns.filter((t) => t.question.trim()).length / MAX_ASKS);

/** o preço de cada item já é perguntado no próprio item */
const PRICE_ASK = /^(qual|quais|quanto|quantos reais)\b.*\b(precos?|valor|valores|custam?|cobra|reais)\b/;
/** "Você faz por encomenda?" e "Você faz bolo por encomenda?" são a mesma pergunta */
function sameAsk(a: string, b: string): boolean {
  if (normalize(a) === normalize(b)) return true;
  const [x, y] = [new Set(stems(a)), new Set(stems(b))];
  const both = [...x].filter((w) => y.has(w)).length;
  return both >= 2 && both >= Math.min(x.size, y.size) && both / Math.max(x.size, y.size) >= 0.6;
}

function asksOf(raw: unknown, talk: GuideTalk, proof: Proof, hasItems: boolean): GuideAsk[] {
  if (askRounds(talk.turns) >= MAX_ASK_ROUNDS) return [];
  const asked = talk.turns.map((t) => t.question).filter((q) => q.trim());
  const out: GuideAsk[] = [];
  for (const r of rows(raw)) {
    const question = tidy(r.question);
    const t = plain(question);
    if (question.length < 8 || question.length > MAX_QUESTION || !/\p{L}{3}/u.test(question) || hasContact(question) || invents(question, proof) || (proof.health && HEALTH_NO.test(t)) || (hasItems && PRICE_ASK.test(t))) continue;
    if ([...asked, ...out.map((a) => a.question)].some((q) => sameAsk(q, question))) continue;
    const seen = new Set<string>();
    const options = (Array.isArray(r.options) ? r.options.slice(0, 12) : [])
      .map(tidy)
      .filter((o) => o && o.length <= MAX.option && /[\p{L}\p{N}]/u.test(o) && !hasContact(o) && !invents(o, proof) && !seen.has(normalize(o)) && seen.add(normalize(o)))
      .slice(0, 4);
    // a tela mostra as respostas para tocar: com uma só não há o que escolher
    if (options.length < 2) continue;
    out.push({ id: `ask-${slugify(question)}`, question: /\?$/.test(question) ? question : `${question.replace(/[.!:]$/, "")}?`, options });
    if (out.length === MAX_ASKS) break;
  }
  return out;
}

/* ------------------------------ trabalhos, passos e caminho ------------------------------ */

const TIP = "Tire a foto de perto, com luz do dia e sem nada atrás.";
export const TIP_BEFORE_AFTER = "Tire as duas fotos do mesmo lugar, para dar para comparar.";

/** Fotos concretas, uma por linha. Sem nenhuma que sirva, valem as do tipo de trabalho */
function shotsOf(raw: unknown, title: string, both: boolean, proof: Proof): string[] {
  const seen = new Set<string>();
  const own = (Array.isArray(raw) ? raw.slice(0, 12) : [])
    .map((s) => tidy(s).replace(/[.;,:]+$/, ""))
    .filter((s) => s.length >= 8 && s.length <= MAX_SHOT && /\p{L}{3}/u.test(s) && !hasContact(s) && !invents(s, proof) && !(proof.health && (HEALTH_NO.test(plain(s)) || PATIENT.test(plain(s)))) && !seen.has(normalize(s)) && seen.add(normalize(s)))
    .slice(0, MAX_SHOTS)
    .map((s) => s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1));
  return own.length ? own : shotsFor(title, { both, health: proof.health });
}
const PATIENT = /\b(?:pacientes?|resultado)\b/;
/** material e qualidade que só quem fez pode dizer */
const MADE_OF = /\b(?:mdf|mdp|madeira|marmore|granito|porcelanato|ouro|prata|algodao|couro|linho|seda|inox|aluminio|vidro|gesso|resina|acrilic\w+|importad\w+|belga|nacional|exclusiv\w+|garantia|premiad\w+|anos de experiencia)\b/g;
/** A legenda pronta só repete o que a pessoa contou: frase com número, material ou qualidade que ela não disse sai */
function textOf(raw: unknown, proof: Proof): string {
  const text = prose(raw, READ, proof, "", true);
  return cut(text.split(/(?<=[.!?])\s+/).filter((s) => (plain(s).match(MADE_OF) ?? []).every((w) => proof.said.text.includes(w)) && !PROMISES.test(plain(s))).join(" "), MAX_WORK_TEXT);
}

function worksOf(raw: unknown, proof: Proof): GuideWork[] {
  const seen = new Set<string>();
  return rows(raw)
    .flatMap((r): GuideWork[] => {
      const title = label(r.title, MAX.title, proof);
      const key = normalize(title);
      if (!key || seen.has(key) || FORBIDDEN.test(plain(title)) || (proof.health && HEALTH_NO.test(plain(title)))) return [];
      seen.add(key);
      const both = r.before_after === true && !proof.health;
      return [{ title, kind: both ? "BEFORE_AFTER" : "GALLERY", tip: prose(r.tip, MAX.tip, proof, both ? TIP_BEFORE_AFTER : TIP), shots: shotsOf(r.shots, title, both, proof), text: textOf(r.text, proof) }];
    })
    .slice(0, MAX_GUIDE_WORKS);
}

/** O caminho e os passos que combinam entre si: o caminho principal sempre tem o botão dele. As regras locais usam a mesma conta */
export function settle(want: GuideLead, wanted: readonly GuideStep[], { items, works, serves, vehicles, teaches }: { items: number; works: number; serves: boolean; vehicles: boolean; teaches: boolean }): { lead: GuideLead; steps: GuideStep[] } {
  const seen = new Set<string>();
  const steps = wanted.filter((s) => !seen.has(s.id) && seen.add(s.id) && (s.id === "agenda" ? serves : s.id === "course" ? serves && teaches : s.id === "vehicles" ? vehicles : true));
  const step = (id: GuideStep["id"]) => steps.some((s) => s.id === id);
  const fits: Record<GuideLead, boolean> = { items: items > 0, works: works > 0 || step("works"), course: serves && teaches, vehicles, "on-request": true };
  const other = GUIDE_LEADS.find((l) => l !== "items" && l !== "works" && step(l as GuideStep["id"]));
  // loja de produto sem trabalho nenhum não ouve "comece pelas fotos"
  const lead = fits[want] ? want : items ? "items" : (other ?? (serves || fits.works || !steps.length ? "works" : "items"));
  // só perguntas, sem nada para mostrar ainda: nenhum botão entra sozinho
  if (lead !== "items" && !step(lead) && (fits[want] || other || works)) steps.unshift({ id: lead, why: STEP_INFO[lead].why });
  const first = steps.filter((s) => s.id === lead);
  return { lead, steps: [...first, ...steps.filter((s) => s.id !== lead)].slice(0, MAX_GUIDE_STEPS) };
}

/* ------------------------------ o pedido de mudança ------------------------------ */

/** Os textos e quantidades da sugestão da tela: número que está lá não é inventado */
const seenText = ({ before }: GuideTalk) => (before?.items ?? []).map((i) => `${i.name} ${i.description} ${i.fix.packs?.map((p) => `${p.name} ${p.units}`).join(" ") ?? ""} ${i.fix.flavors?.items.map((f) => f.name).join(" ") ?? ""} ${i.fix.build ? `${i.fix.build.units} ${i.fix.build.name}` : ""} ${i.minutes ?? ""} ${i.leadDays ?? ""}`).join(" ");

/** O que o último pedido manda fazer com valor e prazo, para não segurar o de antes */
function wishes(talk: GuideTalk, said: Said): Pick<Scene, "sums" | "unpriced" | "ready" | "touches" | "sizes"> {
  const last = plain(talk.turns.at(-1)?.answer ?? "");
  const change = changeOf(talk);
  const about = (name: string) => change === null || change.touches(name);
  const up = /\b(?:aument\w+|sob[ea]\w*|acrescent\w+|mais|som\w+|baix\w+|diminu\w+|desc\w+|tir\w+|menos|reduz\w+)\b/.test(last);
  const percent = [...last.matchAll(/(\d{1,3})(?:,(\d))? ?(?:%|por cento)/g)].map((m) => Number(`${m[1]}.${m[2] ?? 0}`) / 100);
  return {
    sums: (old, value) => up && (said.moneys.some((m) => m.cents === Math.abs(value - old)) || percent.some((p) => [old * (1 + p), old * (1 - p)].some((x) => Math.abs(x - value) <= 50))),
    touches: about,
    sizes: sizeWish(talk),
    unpriced: (name, sure = false) => /\b(?:sem|tir\w+|apag\w+|remov\w+|escond\w+|nao mostr\w+) (?:o |os |mostrar )*(?:precos?|valor(?:es)?)\b/.test(last) && (sure || about(name)),
    ready: (name) => /\b(?:pronta entrega|na hora|sem prazo|tir\w+ o prazo|nao (?:e|=|precisa) (?:de )?(?:por )?encomenda)\b/.test(last) && about(name),
  };
}

/** Mudar só o que foi pedido: item de que ninguém falou volta como estava na tela, e o que a IA esqueceu também */
function keepRest(items: Omit<GuideItem, "id">[], talk: GuideTalk, scene: Scene, pharmacy: boolean): Omit<GuideItem, "id">[] {
  const change = changeOf(talk);
  if (!change || !scene.before.size) return items;
  const touches = (b: GuideBeforeItem) => change.touches(b.name) || speaksOf(scene.sizes, b);
  // "a média é 19" é o tamanho da marmita: a IA não faz dela um item novo
  const size = scene.sizes.talk;
  const real = size ? items.filter((i) => scene.before.has(normalize(i.name)) || !sizeWords(plain(i.name)).every((w) => sizeWords(isVague(size) ? scene.sizes.text : size.fresh).includes(w))) : items;
  const out = real.map((i) => {
    const old = scene.before.get(normalize(i.name));
    return old && !touches(old) ? { ...keepItem(old, scene.trade, scene.known), why: i.why } : i;
  });
  // "tira a torta": os outros continuam, mesmo que a IA tenha esquecido. "Tira os doces" ou "junta tudo": vale o que ela montou
  const named = [...scene.before.values()].some(touches);
  if (change.takes && (change.broad || !named)) return out;
  [...scene.before.values()].forEach((b, at) => {
    const lost = !change.touches(b.name) && !out.some((i) => normalize(i.name) === normalize(b.name)) && !FORBIDDEN.test(plain(b.name)) && !isMedicine(plain(b.name), pharmacy);
    if (lost) out.splice(Math.min(at, out.length), 0, keepItem(b, scene.trade, scene.known));
  });
  return out;
}

/* ------------------------------ a resposta inteira ------------------------------ */

const list = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : (names[0] ?? ""));
/** a IA não disse nada que sirva e não há item: pelo menos o caminho */
const HEARD: Record<GuideLead, string> = { items: "Li o que você contou.", works: "Você tem trabalhos para mostrar.", course: "Você dá aulas com mensalidade.", vehicles: "Você vende veículos.", "on-request": "Você tem muitos produtos." };
const lower = (s: string) => s.charAt(0).toLocaleLowerCase("pt-BR") + s.slice(1);

/** promessa de venda ou de resultado */
const PROMISES = /\bgarant\w+|\b(?:vend\w+|ganh\w+|fatur\w+|lucr\w+) (?:muito )?mais\b|\bmais (?:vendas|clientes|lucro|pedidos)\b|\baument\w+ (?:as |suas |os |seus )?(?:vendas|clientes|lucro|pedidos)\b|\bcom certeza vai\b/;
/** nada foi feito ainda, e quem responde não fala de si */
const NOT_SO = /\b(?:ja )?(?:criei|cadastrei|liguei|desliguei|mudei|coloquei|arrumei|ativei|apaguei|alterei|configurei|ajustei)\b|\b(?:modelo de linguagem|inteligencia artificial|sou um robo|anthropic|openai|chatgpt)\b/;

/** A dúvida: só o que está nos assuntos citados. Resposta que não passa inteira dá lugar à do primeiro assunto */
function answerOf(raw: Raw, talk: GuideTalk, store: GuideStore): GuideAnswer {
  const place = placeOf(store);
  const fits = topicsFor(place);
  const cited = Array.isArray(raw.topics) ? [...new Set(raw.topics.slice(0, 12))] : [];
  const topics = cited.flatMap((id) => fits.filter((t) => t.id === id)).slice(0, MAX_REPLY_TOPICS);
  const question = talk.turns.at(-1)?.answer.trim() || talk.story;
  const support = raw.support === true;
  // golpe, conta invadida, dinheiro que não chegou: assunto que só parece com a pergunta não é resposta
  if (needsPerson(question) && !doubtTopics(question, place).some((id) => topics.some((x) => x.id === id))) return { answer: "", topics: [], support: true, source: "ai" };
  // "quanto vendi hoje?", "é de graça?": a frase já diz o assunto, e a resposta de outro engana
  const named = namedTopic(question, place);
  if (named && !topics.includes(named)) return { answer: named.answer, topics: [named.id], support, source: "ai" };
  if (!topics.length) {
    const near = doubtTopics(question, place).slice(0, MAX_REPLY_TOPICS);
    return { answer: "", topics: near, support: support || !near.length, source: "ai" };
  }
  const base = topics.map((t) => `${t.question} ${t.answer}`).join(" ");
  const digits = new Set(`${base} ${question}`.match(/\d+/g) ?? []);
  const text = tidy(raw.reply);
  const t = plain(text);
  const known = plain(base);
  const good =
    /\p{L}{3}/u.test(text) && !hasContact(text) && !AS_MONEY.test(t) && !PROMISES.test(t) && !NOT_SO.test(t) &&
    (t.match(OURS) ?? []).every((w) => known.includes(w)) &&
    !invents(text, { said: readSaid({ story: "", turns: [] }), cents: new Set(), digits, health: false }) &&
    (text.match(/\d+/g) ?? []).every((n) => digits.has(n)) &&
    // botão citado precisa ser um dos que estão no assunto
    [...text.matchAll(/[“"]([^”"]{1,80})[”"]/g)].every((m) => known.includes(plain(m[1]).replace(/[.,]$/, "")));
  return { answer: good ? cut(text, MAX_REPLY) : topics[0].answer, topics: topics.map((x) => x.id), support, source: "ai" };
}

/** Confere a resposta da IA. null = não serve, e quem chama usa as regras locais */
export function cleanPlan(talk: GuideTalk, store: GuideStore, raw: unknown): GuideReply | null {
  if (!isRaw(raw)) return null;
  // só dúvida: resposta. Com itens montados, a pessoa também contou o que faz: vale a sugestão
  if (raw.kind === "duvida" && raw.possible !== false && !rows(raw.items).length) return answerOf(raw, talk, store);
  const said = readSaid(talk, store.trade === "fashion");
  const asked = cleanServiceKind(raw.service);
  const teaches = TEACHES.test(said.text);
  // mensalidade só existe em loja de serviço: sem o ramo, "outros serviços" é o das escolas
  const asService = store.service ? null : (asked ?? (raw.lead === "course" && teaches ? "other" : null));
  const health = store.health || asService === "health";
  const proof: Proof = { said, cents: new Set([...said.moneys, ...said.loose].map((m) => m.cents)), digits: new Set(`${talk.story} ${talk.turns.map((t) => t.answer).join(" ")} ${said.sizes.join(" ")} ${[...said.units].join(" ")} ${seenText(talk)}`.match(/\d+/g) ?? []), health };
  if (raw.possible === false) return { nothing: true, message: prose(raw.message, MAX.message, proof, "Não consegui montar uma sugestão com isso. Conte o que você vende ou faz, ou use o cadastro comum de produtos.") };

  const named = rows(raw.items).map((r) => ({ r, name: label(r.name, MAX.name, proof) })).filter((x) => x.name.length >= 2);
  const legal = named.filter((x) => !FORBIDDEN.test(plain(x.name)));
  // remédio tem receita e venda controlada: o cliente pergunta, não pede direto
  const allowed = legal.filter((x) => !isMedicine(plain(x.name), isPharmacy(store.category)));
  const medicine = allowed.length < legal.length;
  const scene: Scene = {
    proof,
    trade: asService ?? store.trade,
    names: allowed.map((x) => x.name),
    known: knownItems(store),
    before: new Map((talk.before?.items ?? []).map((i) => [normalize(i.name), i])),
    ...wishes(talk, said),
    spell: speller([talk.story, ...talk.turns.map((t) => t.answer)].join(" ")),
    sections: new Map(store.sections.map((s) => [normalize(s), s])),
  };
  const items = uniqueItems(keepRest(allowed.map((x) => itemOf(x.r, scene, x.name)), talk, scene, isPharmacy(store.category)), MAX_GUIDE_ITEMS);
  const works = worksOf(raw.works, proof);
  const asks = asksOf(raw.asks, talk, proof, items.length > 0);
  const vehicles = store.sellsVehicles || saysVehicles(said.clauses);
  const want = GUIDE_LEADS.find((l) => l === raw.lead) ?? "items";
  const wanted = rows(raw.steps).flatMap((s): GuideStep[] => {
    const id = GUIDE_STEPS.find((x) => x === s.id);
    return id ? [{ id, why: prose(s.why, MAX.why, proof, STEP_INFO[id].why) }] : [];
  });
  if (medicine) wanted.unshift({ id: "on-request", why: STEP_INFO["on-request"].why });
  const { lead, steps } = settle(want, wanted, { items: items.length, works: works.length, serves: store.service || asService !== null, vehicles, teaches });
  if (!items.length && !works.length && !steps.length && !asks.length) return named.length && !legal.length ? { nothing: true, message: FORBIDDEN_TEXT } : null;
  // "complete o preço que falta" só quando falta
  const advised = priceMissing(items) ? raw.advice : tidy(raw.advice).split(/(?<=[.!?])\s+/).filter((s) => !/\bprecos? que falt/.test(plain(s))).join(" ");
  const told = scene.sizes.talk && isVague(scene.sizes.talk) ? vagueText(scene.sizes.talk) : prose(advised, MAX.advice, proof, lead === "items" ? itemsLead(items) : LEAD_ADVICE[lead]);
  // o que saiu da lista é dito: a pessoa não pode achar que esquecemos
  const out = [legal.length < named.length && !/\bnao pode|\bproibid/.test(plain(told)) && NOT_ALLOWED, medicine && !/\bremedios?\b|\bmedicament/.test(plain(told)) && MEDICINE_OUT].filter(Boolean);
  return {
    heard: prose(raw.heard, MAX.heard, proof, items.length ? cut(`Você trabalha com ${list(items.slice(0, 3).map((i) => lower(i.name)))}.`, MAX.heard) : HEARD[lead]),
    lead,
    advice: out.length ? cut([...out, told].join(" "), MAX.advice) : told,
    asks, items, works, steps, asService,
    source: "ai",
  };
}
