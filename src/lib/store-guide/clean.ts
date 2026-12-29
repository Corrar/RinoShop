import { isGoods } from "@/components/painel/charge/form";
import { CHARGE_MODES, type ChargeTrade } from "@/lib/charge-mode";
import { parseMoney } from "@/lib/format";
import { packName, packsIn, type Finding } from "@/lib/item-check/build";
import { maxChoices } from "@/lib/item-check/rules";
import { plain } from "@/lib/item-check/suggest";
import { MEASURE_UNITS, type MeasureUnit } from "@/lib/measure";
import { cleanServiceKind } from "@/lib/service-kinds";
import { normalize, slugify } from "@/lib/utils";
import { makeItem, uniqueItems, type ItemParts } from "./item";
import { MAX_ASKS, MAX_ASK_ROUNDS, MAX_GUIDE_ITEMS, MAX_GUIDE_STEPS, MAX_GUIDE_WORKS, MAX_QUESTION } from "./limits";
import { moneyFor, moneyIn, numberFor, ownerOf, pricesTalked, readSaid, stem, stems, unitsIn, whose, type Per, type Said, type SaidMoney } from "./said";
import { LEAD_ADVICE, STEP_INFO } from "./steps";
import { GUIDE_LEADS, GUIDE_STEPS, type GuideAsk, type GuideItem, type GuideLead, type GuideReply, type GuideStep, type GuideStore, type GuideTalk, type GuideTurn, type GuideWork } from "./types";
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
      if (!/\p{L}{2}/u.test(s) || hasContact(s) || invents(s, p) || (p.health && HEALTH_NO.test(t))) return false;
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
const TITLES = ["Sabor", "Tamanho", "Cor", "Modelo", "Opção"] as const;
const isUnit = (per: Per | undefined): per is MeasureUnit => typeof per === "string" && per !== "mes" && per !== "pessoa";
const sameUnit = (per: Per | undefined, unit: MeasureUnit) => per === unit || (unit === "m2" && per === "m");

type Scene = { proof: Proof; trade: ChargeTrade; names: readonly string[]; existing: ReadonlySet<string>; sections: ReadonlyMap<string, string> };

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

/** A lista de escolha, só com os nomes que a loja escreveu. O preço de cada um precisa estar no mesmo trecho que o nome */
function choicesOf(raw: unknown, name: string, others: readonly string[], about: string, { proof }: Scene): Finding["flavors"] | undefined {
  if (!isRaw(raw)) return undefined;
  const title = TITLES.find((t) => t === raw.title) ?? "Opção";
  const text = flat(proof.said.text);
  const seen = new Set<string>();
  const items = rows(raw.items).flatMap((x) => {
    const own = label(x.name, MAX.choice, proof, true);
    const key = flat(own);
    if (!own || seen.has(key) || FORBIDDEN.test(plain(own)) || !(wrote(text, key) || proof.said.sizes.includes(key))) return [];
    seen.add(key);
    return [{ name: own, key, price: centsOf(x.price) }];
  });
  const max = title === "Sabor" || title === "Opção" ? choiceMax(about, raw.max, items.length) : maxChoices(about);
  if (items.length < 2) return CHOICE_WORDS.test(about) ? { title, items: [], max } : undefined;
  // "fem 50 masc 30": o nome colado no número já diz de quem ele é
  const spot = (m: SaidMoney) => flat(m.near ?? m.clause);
  const priced = items.every((i) => i.price != null && [...proof.said.moneys, ...proof.said.loose].some((m) => m.cents === i.price && wrote(spot(m), i.key) && ownerOf(m, name, others) !== "other"));
  return { title, items: items.slice(0, 20).map((i) => ({ name: i.name, ...(priced ? { price: i.price } : {}) })), max: priced ? 1 : max };
}

function itemOf(raw: Raw, scene: Scene, name: string): Omit<GuideItem, "id"> {
  const { proof, trade, existing, sections } = scene;
  const { said } = proof;
  const others = scene.names.filter((n) => n !== name);
  const about = said.clauses.filter((c) => whose(c, name, others) !== "other").join("\n");
  const own = said.clauses.filter((c) => whose(c, name, others) === "own").join("\n");
  let mode: ItemParts["mode"] = CHARGE_MODES.find((m) => m === raw.mode) ?? "fixed";
  let unit = mode === "measure" ? MEASURE_UNITS.find((u) => u === raw.unit) : undefined;
  let saysUnit = Boolean(unit && UNIT_WORDS[unit].test(about));
  const cents = centsOf(raw.price);
  const find = (fits: (per: Per | undefined) => boolean, value = cents) => {
    const found = moneyFor(said, { name, others, cents: value, fits });
    // a IA deixou em branco e o texto tem um valor ao lado do nome: a loja confirma
    return found && (value == null ? { ...found, confirm: true } : found);
  };

  let packs: ItemParts["packs"];
  let price: Finding["price"];
  if (mode === "qty") {
    const listed = rows(raw.packs).flatMap((p) => (typeof p.units === "number" && (p.units === 1 || said.units.has(p.units)) ? [{ units: p.units, name: label(p.name, 40, { ...proof, digits: new Set([...proof.digits, String(p.units)]) }), cents: centsOf(p.price) }] : []));
    // a IA esqueceu a lista: vale a que está escrita junto do item
    const list = listed.length ? listed : packsIn(own).map((p) => ({ units: p.units, name: "", cents: p.price }));
    const all = [...new Map(list.map((p) => [p.units, p])).values()].slice(0, 8).map((p) => {
      const found = find((per) => per === p.units, p.cents) ?? (p.cents ? find((per) => per === undefined, p.cents) : undefined);
      const loose = found && p.units !== 1 && !said.moneys.some((m) => m.cents === found.cents && m.per === p.units);
      const named = new RegExp(`\\b${p.units}\\b`).test(p.name) ? p.name : packName(p.units);
      return { units: p.units, name: named, ...(found ? { price: found.cents, confirm: found.confirm || loose } : {}) };
    });
    // a avulsa ("sessão 90, pacote de 10 por 800") entra só com o preço dela escrito
    const kept = all.filter((p) => p.units !== 1 || p.price || said.units.has(1));
    packs = kept.some((p) => p.units !== 1) ? kept : all.filter((p) => said.units.has(p.units));
  } else if (mode === "measure" && unit) {
    price = find((per) => per === undefined || sameUnit(per, unit!));
  } else if (mode === "quote") {
    price = cents ? find((per) => per === undefined) : undefined;
    if (price?.confirm) price = undefined;
  } else {
    // "Foto 3x4, 8 unidades por 20": as 8 são o item, não uma quantidade para escolher
    const named = [...packsIn(plain(name)).map((p) => p.units), ...unitsIn(plain(name)), ...unitsIn(plain(String(raw.description ?? "").slice(0, READ))).filter((n) => n !== 50 && n !== 100)];
    price = find((per) => per === undefined || per === 1 || (typeof per === "number" && named.includes(per)));
    // o valor que a IA leu está escrito para o quilo, o metro ou o cento: é esse o jeito de cobrar
    const other = price?.cents !== cents && cents ? said.moneys.find((m) => m.cents === cents && ownerOf(m, name, others) === "own" && (isUnit(m.per) ? !(isGoods(trade) && (m.per === "hora" || m.per === "diaria")) : typeof m.per === "number")) : undefined;
    if (other && isUnit(other.per)) [mode, unit, saysUnit, price] = ["measure", other.per, true, { cents: other.cents, confirm: false }];
    else if (other) [mode, packs] = ["qty", [{ units: other.per as number, name: packName(other.per as number), price: other.cents }]];
  }
  const typed = (n: unknown) => (typeof n === "number" && n > 0 ? n : 0);
  const [minutes, days] = [typed(raw.minutes), typed(raw.leadDays)];
  const section = label(raw.section, MAX.section, proof);
  return makeItem({
    name,
    description: prose(raw.description, MAX.description, proof, "", true),
    section: sections.get(normalize(section)) ?? section,
    why: prose(raw.why, MAX.why, proof),
    trade, mode, unit, price, packs,
    flavors: choicesOf(raw.choices, name, others, about, scene),
    about: own,
    saysUnit,
    saysQty: QTY_WORDS.test(about),
    // "40 minutos" vira 45, que é o que a agenda aceita
    minutes: minutes ? numberFor(said.minutes, (n) => n === minutes || Math.ceil(n / 15) * 15 === minutes, name, others) : undefined,
    leadDays: days ? numberFor(said.days, (n) => n === days, name, others) : undefined,
    exists: existing.has(normalize(name)),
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

function worksOf(raw: unknown, proof: Proof): GuideWork[] {
  const seen = new Set<string>();
  return rows(raw)
    .flatMap((r): GuideWork[] => {
      const title = label(r.title, MAX.title, proof);
      const key = normalize(title);
      if (!key || seen.has(key) || FORBIDDEN.test(plain(title)) || (proof.health && HEALTH_NO.test(plain(title)))) return [];
      seen.add(key);
      const both = r.before_after === true && !proof.health;
      return [{ title, kind: both ? "BEFORE_AFTER" : "GALLERY", tip: prose(r.tip, MAX.tip, proof, both ? TIP_BEFORE_AFTER : TIP) }];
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

/* ------------------------------ a resposta inteira ------------------------------ */

const list = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : (names[0] ?? ""));
/** a IA não disse nada que sirva e não há item: pelo menos o caminho */
const HEARD: Record<GuideLead, string> = { items: "Li o que você contou.", works: "Você tem trabalhos para mostrar.", course: "Você dá aulas com mensalidade.", vehicles: "Você vende veículos.", "on-request": "Você tem muitos produtos." };
const lower = (s: string) => s.charAt(0).toLocaleLowerCase("pt-BR") + s.slice(1);

/** Confere a resposta da IA. null = não serve, e quem chama usa as regras locais */
export function cleanPlan(talk: GuideTalk, store: GuideStore, raw: unknown): GuideReply | null {
  if (!isRaw(raw)) return null;
  const said = readSaid(talk);
  const asked = cleanServiceKind(raw.service);
  const teaches = TEACHES.test(said.text);
  // mensalidade só existe em loja de serviço: sem o ramo, "outros serviços" é o das escolas
  const asService = store.service ? null : (asked ?? (raw.lead === "course" && teaches ? "other" : null));
  const health = store.health || asService === "health";
  const proof: Proof = { said, cents: new Set([...said.moneys, ...said.loose].map((m) => m.cents)), digits: new Set(`${talk.story} ${talk.turns.map((t) => t.answer).join(" ")} ${said.sizes.join(" ")} ${[...said.units].join(" ")}`.match(/\d+/g) ?? []), health };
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
    existing: new Set(store.existing.map(normalize)),
    sections: new Map(store.sections.map((s) => [normalize(s), s])),
  };
  const items = uniqueItems(allowed.map((x) => itemOf(x.r, scene, x.name)), MAX_GUIDE_ITEMS);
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
  const told = prose(raw.advice, MAX.advice, proof, LEAD_ADVICE[lead]);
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
