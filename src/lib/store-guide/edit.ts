import { isGoods } from "@/components/painel/charge/form";
import { BUILD_MAX, guessBuild } from "@/lib/build";
import { MAX_OPTION_CHOICES } from "@/lib/cart";
import type { ChargeTrade } from "@/lib/charge-mode";
import { MAX_MONEY_CENTS, centsToInput, money, parseMoney } from "@/lib/format";
import { packName } from "@/lib/item-check/build";
import { plain } from "@/lib/item-check/suggest";
import type { ItemAsk, ItemFix } from "@/lib/item-check/types";
import { LEAD_DAYS_MAX, daysText } from "@/lib/made-to-order";
import type { MeasureUnit } from "@/lib/measure";
import { cleanDuration } from "@/lib/service-questions";
import { SECTION_MAX } from "@/lib/menu-order";
import { normalize } from "@/lib/utils";
import { keepItem } from "./before";
import { STARTS_BUILD, STOPS_BUILD, choiceFix, countNotPrice, fitBuild, readBuildAnswer, renameUnits, unitsAsked, wordTitle } from "./builds";
import { askRounds } from "./clean";
import { uniqueItems, type Known } from "./item";
import { MAX_ASKS, MAX_ASK_ROUNDS, MAX_GUIDE_ITEMS } from "./limits";
import { isMonthAsk, monthAnswer, monthPacks, monthQuestion, monthlyOn, oddText, takeMonths, type MonthDoubt, type MonthsTold } from "./months";
import { cleanMonths, monthsName } from "@/lib/monthly";
import { fromLeast, looseIn, readSaid, stem, stems, type SaidMoney } from "./said";
import { SIZE_ADJECTIVE, addOption, byOption, isSizes, isVague, optionsIn, sizeTalk, spread, vagueText, withOptions } from "./sizes";
import { STEP_INFO } from "./steps";
import type { GuideAsk, GuideBefore, GuideBeforeItem, GuideItem, GuidePlan, GuideTalk, GuideTurn, GuideWork } from "./types";
import { FORBIDDEN, MEDICINE_OUT, NOT_ALLOWED, isMedicine } from "./words";

/* ==========================================================================
   Mudança sem IA: parte da sugestão que está na tela e faz só o que o pedido
   manda, um pedido por vez ("tira a torta", "a coxinha agora é 12"). O que não
   entende, ou não sabe de qual item é, fica como estava, e a pessoa é avisada.
   ========================================================================== */

type Kept = { b: GuideBeforeItem; /** perguntas que já vêm com um valor para conferir */ asks?: ItemAsk[] };
/** O que vem de local.ts: montar pela conversa, devolver o acento e a ideia de trabalho */
export type EditTools = {
  /** `sold` false: o "vendo" do texto foi posto aqui, a pessoa escreveu outra coisa */
  plan: (talk: GuideTalk, as?: { sold: boolean; list: boolean }) => GuidePlan;
  spell: (plainName: string) => string;
  work: (title: string, item?: GuideItem) => GuideWork;
  trade: ChargeTrade;
  known: Known;
  /** o item por mês que ela pediu; null = esta loja não vende por mês */
  months: ((told: MonthsTold, spell: (s: string) => string) => Omit<GuideItem, "id">) | null;
  pharmacy: boolean;
  /** a profissão não deixa este item mostrar valor: ele continua sob orçamento */
  hides: (i: GuideBeforeItem) => boolean;
  /** a resposta diz que ela não faz: o item da profissão sai */
  drops: (round: readonly GuideTurn[]) => string[];
};

const REMOVE = /\b(?:tir(?:a|e|ar|em|o)|remov[aeo]r?|apag(?:a|ar|ue)|exclu(?:i|a|ir)|delet(?:a|ar|e)|elimin(?:a|ar|e)|nao (?:faco|fazemos|vendo|vendemos|quero|tenho|trabalho com)(?: mais)?)\b/;
const ADD = /\b(?:(?:quero|queria|pode|poderia|da para|da pra|falta|faltou) )*(?:acrescent(?:a|ar|e)|adicion(?:a|ar|e)|inclu(?:i|a|ir)|coloc(?:a|ar)|coloque|bot(?:a|ar|e)|poe|cadastr(?:a|ar|e)|falta|faltou|faltaram|(?:tambem )?(?:vendo|faco|tenho))\b/;
/** muda o que já existe: não é item novo */
const CHANGE = /\b(?:mud\w+|troc\w+|reajust\w+|alter\w+|corrig\w+|arrum\w+|agora|passou|passa|virou|aument\w+|baix\w+|abaix\w+|sub(?:iu|a|ir)|sobe|diminu\w+|reduz\w*|preco|valor)\b/;
const UP = /\b(?:aument\w+|sob[ea]|sub(?:iu|a|ir)|reajust\w+)\b|\b(?:acrescent|adicion)\w+ (?:mais )?r\$|\b(?:poe|bot\w+|coloc\w+|ponha) mais r\$|\bmais r\$ [\d,]+ (?:em|n[oa]s?)\b/;
const DOWN = /\b(?:baix\w+|abaix\w+|diminu\w+|reduz\w*|desc[ea])\b|\btir\w+ r\$/;
/** "tira a torta, deixa a coxinha": o que fica não é tirado */
const KEEP = /^(?:e )?(?:so )?(?:deix[ae]|mant(?:em|enha)|fica|ficam|conserv[ae]|o resto|os outros|as outras)\b/;
/** "deixa só a coxinha": os outros saem */
const ONLY = /^(?:e )?(?:(?:deix[ae]|fica|ficam|mantem|mantenha|quero|e) )+(?:so|somente|apenas) (.+)$/;
const THANKS = /^(?:(?:muito|obrigad[oa]|valeu|ficou|esta|e|ta|otim[oa]|perfeit[oa]|show|top|legal|lind[oa]|bo[am]|bem|certo|certinho|isso|mesmo|beleza|ok|gostei|amei|adorei|demais|de|mais|bola|assim|pode|ser|agora|sim|tudo|deus|abencoe|,|!|\.)(?: |$|(?=[,.!])) ?)+$/;
const PRAISE = /\b(?:obrigad[oa]|valeu|otim[oa]|perfeit[oa]|show|top|legal|lind[oa]|beleza|ok|gostei|amei|adorei|certo|certinho|bo[am]|isso|sim)\b/;
const EVERY = /\b(?:tudo|todos|todas)\b/;
/** muda a forma do item inteiro: só com a IA, ou item por item */
const REBUILD = /\b(?:separ\w+|divid\w+|junt\w+)\b/;
const RENAME = /\b(?:nome|renome\w+)\b.*\b(?:para|pra|por|=) (.+)$/;
const SWAP = /\b(?:mud|troc|alter)\w+ .+? (?:para|pra|por) ((?!\d|o |a )[a-z].+)$/;
const SECTION = /\b(?:secao|categoria)\b (?:d[eoa]s? )?(.+)$/;
const CHOICE = /\b(sabor(?:es)?|recheios?|cor|cores|tamanhos?|modelos?|opcao|opcoes)\b(?: d[eoa]s?)? (.+)$/;
/** as outras listas do combo que o cliente monta (ItemFix.more) */
const EXTRA = /\b(complementos?|adiciona(?:l|is)|acompanhamentos?|coberturas?|frutas?|ingredientes?)\b(?: d[eoa]s?)? (.+)$/;
const LEAD = /\b(?:encomenda|antecedencia|prazo|dias? antes)\b/;
const READY = /\bpronta entrega\b|\b(?:nao|sem) (?:e |= |precisa |ser )?(?:mais )?(?:de |por |sob )*(?:encomenda|prazo|antecedencia)\b/;
const QUOTE = /\b(?:sob|por|pede|faco) orcamento\b|\ba combinar\b|\bsob consulta\b/;
const PERCENT = /\b(\d{1,2})(?:,(\d))? ?(?:%|por cento)/;
const UNITS: readonly (readonly [RegExp, MeasureUnit])[] = [
  [/\b(?:por|no|o) (?:kg|kilo|quilo)\b/, "kg"], [/\b(?:por|o) (?:m2|metro quadrado)\b/, "m2"], [/\b(?:por|o) metro\b/, "m"], [/\b(?:por|o) litro\b/, "l"], [/\b(?:por|a) hora\b/, "hora"], [/\b(?:por|a) (?:dia|diaria)\b/, "diaria"],
];
/** depois do nome do item, isto já é o pedido e não o resto do nome */
const AFTER = /^(?:agora|hoje|passou|passa|custa|custam|sai|saem|fica|vale|leva|demora|sob|por|para|pra|porque|tambem|era|vai|vou|virou|mudou|aumentou|subiu|cardapio|lista|sugestao|cada|mais|so|somente|precisa|e|=|n[oa]s?|em|r\$|a|o|partir|tem|muda|muito|esta|estao|errad[oa]|cert[oa]|pequen[oa]|medi[oa]|grande|cento|meio|duzia|quilo|kg|sabor|sabores|preco|valor|pp?|m|gg?|xg|\d.*)$/;
/** conversa em volta do pedido */
const CHAT = new Set("favor por pode poderia tambem obrigado obrigada item itens produto produtos lista cardapio sugestao dai aqui quero queria isso esse essa mais".split(" ").map(stem));

const VERBS_IN = String.raw`\b(?:mud\w+|troc\w+|reajust\w+|alter\w+|corrig\w+|arrum\w+|agora|pass\w+|vir\w+|preco|valor|coloc\w+|coloque|bot(?:a|ar|e)|poe|cadastr\w+|acrescent\w+|adicion\w+|inclu\w+)\b`;
/** De que tamanho este pedaço fala, e de qual item */
const talkOf = (text: string, list: readonly Kept[], last?: Kept) => sizeTalk(text, list, (k) => k.b, last);
/** "a média é 19" → "a marmita média é 19": com o nome do item, o resto do caminho é um só */
function withName(text: string, list: readonly Kept[], last?: Kept): string {
  const talk = ONLY.test(text) ? null : talkOf(text, list, last);
  if (!talk || isVague(talk)) return text;
  return (talk.named ? text : `${text.slice(0, talk.at)}${plain(talk.item.b.name)} ${text.slice(talk.at)}`).replace(/\btamanhos? (?=[a-z0-9])/, "");
}
/** De quais itens este pedaço fala. Nenhum = não achou; mais de um só quando a pessoa falou no plural */
/** "60", "agora é 60", "a partir de 50": com um item só na lista, é o preço dele */
const BARE_PRICE = /^(?:(?:e|=|agora|quero|custa|fica|muda|coloca|por|para|pra|o|preco) )*(?:a partir d[eao] )?r\$ [\d.,]*\d$/;
/** "coloca corte e barba 60": o nome que ela quer colocar, quando ele não é o de um item da lista. "Coloca 50 no corte" e "coloca o preço do corte" falam do que já existe */
const ADDING = /^(?:(?:e|ai|tambem|quero|queria|pode|poderia|da para|da pra|por favor|agora) )*(?:acrescent(?:a|ar|e)|adicion(?:a|ar|e)|inclu(?:i|a|ir)|coloc(?:a|ar)|coloque|bot(?:a|ar|e)|poe|cadastr(?:a|ar|e)) (?!mais r\$)(.+?)(?:,? (?:(?:e|=|por|a|para|pra|custa|sai|com|agora|a partir d[eao]|preco|valor|de) )*r\$|$)/;
const ASIDE = / (?:mais (?:barat|car|em conta)[oa]?s?|(?:n[oa]|em|com|pro|para o) (?:promoc(?:ao|oes)|oferta|pix|cartao|credito|debito|dinheiro)|a vista|de cabelo|por favor|agora|hoje)\b/g;
function newName(text: string, list: readonly Kept[]): string | null {
  // "o meu corte", "corte no pix", "a barba mais barata": essas palavras não dizem outro serviço
  const name = ADDING.exec(text)?.[1].replace(ASIDE, "").replace(/^(?:(?:tambem|mais|um|uma|o|a|os|as|meus?|minhas?|nossos?|nossas?|nov[oa]s?) )+/, "").trim();
  // "pacote de 4 consultas 700" é uma quantidade do que já existe
  if (!name || /^r\$|\d|\b(?:precos?|valor(?:es)?|tempo|prazo|secao|categoria|foto)\b/.test(name)) return null;
  const words = (t: string) => [...new Set(stems(t))].filter((w) => !CHAT.has(w));
  const own = words(name.split(" ").filter((w) => /^(?:mais|so|cada|medi[oa]|pequen[oa]|grande)$/.test(w) || !AFTER.test(w)).join(" "));
  // com o mesmo nome, ou só o começo dele ("coloca bolo 50"), é o item da lista
  const known = list.some((k) => own.every((w) => words(k.b.name).includes(w)));
  const near = list.some((k) => words(k.b.name).some((w) => own.includes(w)));
  return own.length && !known && near ? name.replace(/ e (?:o|a|os|as) /g, " e ") : null;
}
/** "a pizza de queijo 40", "o meu corte agora é 40 no pix": o que cerca o nome e não diz outro serviço */
const AROUND = new RegExp(`${VERBS_IN}|\\b(?:r\\$ ?[\\d.,]+|reais|real|tabela|cobr\\w+|ficou|ficar|ser|foi|quer\\w+|deix\\w+|dess[ea]|dest[ea]|novo|nova|unidades?|litros?|quilos?|kilos?|metros?|horas?|errad[oa]|cert[oa]|meus?|minhas?|noss[oa]s?|todos?|todas?)\\b`, "g");
/** O nome dito é o do item? "Corte e barba" não é "Corte", e "consulta 150" pode não ser "Consulta infantil": aí o preço não muda sozinho.
    Faltando só uma palavra, "a consulta agora é 150" já fala do que está na lista. "Pequena por 16" também: "marmita" está nas duas */
const KNOWN = /^(?:(?:e|mas) )?(?:os?|as?|n[oa]s?|d[oa]s?) |\b(?:muda|mudar|mude|agora|passou|passa|preco|valor|virou|coloc\w+ (?:os? |as? )?(?:preco |valor )?(?:de )?r\$)\b/;
function saysName(text: string, k: Kept, list: readonly Kept[]): { ok: boolean; name: string } {
  const own = stems(k.b.name);
  const said = stems(text);
  const rest = text.replace(ASIDE, " ").replace(AROUND, " ").replace(/ +/g, " ").trim();
  const extra = stems(rest.split(" ").filter((w) => !AFTER.test(w)).join(" ")).filter((w) => !own.includes(w) && !CHAT.has(w) && !optionsIn(k.b.fix, w).length);
  const name = rest.replace(/^(?:(?:o|a|os|as|e|do|da|de|no|na|um|uma|para|pra) )+/, "").replace(/(?: (?:o|a|e|de|do|da|no|na|por|para|pra|agora|=|custa|sai|fica))+$/, "").trim();
  return { ok: !extra.length && (KNOWN.test(text) || own.every((w) => said.includes(w) || list.some((x) => x !== k && stems(x.b.name).includes(w)))), name };
}
function find(text: string, list: readonly Kept[]): Kept[] {
  const words = text.match(/[a-z0-9$=%,]+/g) ?? [];
  const said = new Set(stems(text));
  const scored = list.flatMap((k) => {
    const own = stems(k.b.name);
    const hits = own.filter((w) => said.has(w));
    if (!hits.length) return [];
    const alike = list.some((x) => x !== k && stems(x.b.name)[0] === own[0]);
    // "pequena por 16" só diz o tamanho: vale quando há outra marmita
    if (hits[0] !== own[0] && !alike) return [];
    // "tira o bolo de chocolate" não fala do bolo de cenoura
    const at = words.findIndex((w) => stem(w) === own[0]);
    const next = at < 0 ? "" : (words.slice(at + 1).find((w) => !/^(?:de|da|do|com)$/.test(w)) ?? "");
    // "a marmita média": só se ela tem o tamanho M, ou se é o nome dela
    if (SIZE_ADJECTIVE.test(next) && !own.includes(stem(next)) && optionsIn(k.b.fix, next).length !== 1) return [];
    // "a pizza broto": o tamanho dela
    if (next && byOption(k.b.fix) && optionsIn(k.b.fix, next).length === 1) return [{ k, hits: hits.length, full: hits.length === own.length }];
    if (next && !AFTER.test(next) && !own.includes(stem(next)) && !CHAT.has(stem(next))) return [];
    return [{ k, hits: hits.length, full: hits.length === own.length }];
  });
  const full = scored.filter((s) => s.full);
  const pool = full.length ? full : scored;
  const most = Math.max(0, ...pool.map((s) => s.hits));
  const best = pool.filter((s) => s.hits === most).map((s) => s.k);
  if (best.length < 2) return best;
  // "tira as marmitas": todas
  const head = stems(best[0].b.name)[0];
  return words.some((w) => w.endsWith("s") && stem(w) === head && !new RegExp(`\\b${w}\\b`).test(plain(best[0].b.name))) ? best : [];
}

/** De quais itens da lista este nome fala. `exact` false = só lembra: "consulta" com "Consulta infantil" e "Consulta de casal" */
export function itemsNamed(name: string, items: readonly GuideBeforeItem[]): { name: string; exact: boolean }[] {
  const list = items.map((b): Kept => ({ b }));
  const own = find(name, list);
  if (own.length === 1 && saysName(`o ${name}`, own[0], list).ok) return [{ name: own[0].b.name, exact: true }];
  const said = stems(name);
  return list.filter((k) => stems(k.b.name).some((w) => said.includes(w))).map((k) => ({ name: k.b.name, exact: false }));
}

/* ------------------------------ separar os pedidos ------------------------------ */

/** "coxinha 8 torta 50": cada número é do item logo antes dele. null = não é uma lista dessas */
function pairs(p: string, list: readonly Kept[]): string[] | null {
  const marks = [...[...p.matchAll(/r\$ (\d+,\d{2})/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, text: m[0] })), ...looseIn(p).map((m) => ({ at: m.at, end: m.end, text: `r$ ${centsToInput(m.cents)}` }))].sort((a, b) => a.at - b.at);
  if (marks.length < 2) return null;
  const parts = marks.map((m, i) => ({ name: p.slice(i ? marks[i - 1].end : 0, m.at), text: m.text }));
  let last: Kept | undefined;
  const owners = parts.map((x) => {
    const name = withName(x.name, list, last);
    const own = find(name, list);
    if (own.length === 1) last = own[0];
    // "pequena 14 média 17": o mesmo item, com tamanhos diferentes
    return { name, own, key: own.length === 1 ? `${list.indexOf(own[0])} ${optionsIn(own[0].b.fix, name)[0]?.name ?? ""}` : "" };
  });
  if (owners.some((o) => o.own.length !== 1) || new Set(owners.map((o) => o.key)).size < parts.length || p.slice(marks.at(-1)!.end).trim()) return null;
  return parts.map((x, i) => `${owners[i].name.trim()} ${x.text}`);
}

const signal = (t: string) => REMOVE.test(t) || ADD.test(t) || CHANGE.test(t) || /r\$/.test(t) || LEAD.test(t) || READY.test(t) || QUOTE.test(t) || SECTION.test(t) || CHOICE.test(t) || PERCENT.test(t) || UNITS.some(([re]) => re.test(t)) || readSaid({ story: t, turns: [] }).minutes.length > 0;
const VERBS = new RegExp(`${REMOVE.source}|${ADD.source}|${CHANGE.source}`);
/** "tira a torta, muda a coxinha para 7 e acrescenta pudim por 10" → três pedidos */
function requests(text: string, list: readonly Kept[]): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/[\n;!?]+|\.(?!\d)/)) {
    let first = true;
    /** o último pedaço disse o que fica */
    let kept = false;
    /** o item de que a frase falava: "a pizza média é 42 e a grande 55" */
    let last: Kept | undefined;
    const pieces = sentence.replace(/(?<=[a-z0-9]) (?=(?:deix[ae]|mantem|mantenha) )/g, ", ").replace(/ e, /g, ", ").split(/(,(?!\d) ?| e (?!meia\b))/);
    for (let i = 0; i < pieces.length; i += 2) {
      const p = withName(pieces[i].trim(), list, last);
      if (!/[a-z0-9]/.test(p)) continue;
      const prev = first ? undefined : out.at(-1);
      const join = pieces[i - 1]?.includes(",") ? ", " : " e ";
      const about = find(p, list);
      const names = about.length > 0;
      const talk = talkOf(p, list);
      last = about.length === 1 ? about[0] : talk && !isVague(talk) ? talk.item : last;
      const each = VERBS.test(p) ? null : pairs(p, list);
      if (each) {
        out.push(...each);
        first = false;
        continue;
      }
      if (prev && kept) {
        // "deixa só a coxinha e a torta"
        if (ONLY.test(prev) && !VERBS.test(p)) out[out.length - 1] = `${prev} e ${p}`;
        if (!VERBS.test(p)) continue;
      }
      kept = ONLY.test(p) || (Boolean(prev) && REMOVE.test(prev!) && KEEP.test(p));
      if (ONLY.test(p)) {
        out.push(p);
        first = false;
        continue;
      }
      if (prev && REMOVE.test(prev) && KEEP.test(p) && !/r\$|\d/.test(p)) continue;
      // "coloca corte e barba 60", com os dois já na lista: o nome é um só, e o preço é dele
      if (prev && join === " e " && names && !VERBS.test(p) && !/r\$|\d/.test(prev) && /r\$/.test(p) && ADDING.test(prev) && find(prev, list).length) {
        out[out.length - 1] = `${prev} e ${p}`;
        continue;
      }
      // "adiciona corte e barba 60 e sobrancelha 15": são dois
      if (prev && !names && !VERBS.test(p) && /r\$ [\d,]+$/.test(prev) && /r\$/.test(p) && newName(prev, list)) {
        out.push(`${ADD.exec(prev)![0]} ${p}`);
        continue;
      }
      if (!prev) out.push(p);
      else if (VERBS.test(p)) out.push(p);
      // "tira o kibe e a torta": o verbo continua valendo
      else if (REMOVE.test(prev) && !signal(p)) {
        if (stems(p).some((w) => !CHAT.has(w))) out.push(`${REMOVE.exec(prev)![0]} ${p}`);
      }
      // "a coxinha 7 e a torta 45": cada valor é de um
      else if (names && signal(p) && signal(prev)) out.push(p);
      // "a torta é por encomenda, 3 dias antes", "acrescenta pudim e pavê"
      else out[out.length - 1] = `${prev}${join}${p}`;
      first = false;
    }
  }
  return out;
}

/* ------------------------------ mudar um item ------------------------------ */

const valid = (cents: number) => Number.isInteger(cents) && cents > 0 && cents <= MAX_MONEY_CENTS;
/** O conserto com o preço novo. null = não dá para saber qual valor trocar */
function priced(fix: ItemFix, m: SaidMoney, text: string, goods: boolean): ItemFix | null {
  if (!valid(m.cents) || m.per === "mes" || m.per === "pessoa") return null;
  const at = hasSize(fix) ? optionsIn(fix, text) : [];
  if (at.length === 1 && isPlain(fix)) return onSizes(fix, at, () => m.cents);
  if (fix.flavors && byOption(fix)) return null;
  const rest = { flavors: fix.flavors };
  const clean = (f: ItemFix): ItemFix => (f.flavors ? f : { mode: f.mode, ...(f.unit ? { unit: f.unit } : {}), ...(f.price ? { price: f.price } : {}), ...(f.packs ? { packs: f.packs } : {}), ...(f.build ? { build: f.build } : {}) });
  if (typeof m.per === "number" && m.per > 1) {
    const packs = fix.packs ?? (fix.price ? [{ name: packName(1), units: 1, price: fix.price }] : []);
    const old = packs.find((p) => p.units === m.per);
    const units = m.per;
    return clean({ ...rest, mode: "qty", packs: old ? packs.map((p) => (p === old ? { ...p, price: m.cents } : p)) : [...packs, { name: packName(units), units, price: m.cents }].sort((a, b) => a.units - b.units) });
  }
  if (fix.mode === "qty") {
    const packs = fix.packs ?? [];
    const one = m.per === 1 ? packs.find((p) => p.units === 1) : packs.length === 1 ? packs[0] : undefined;
    return one ? { ...fix, packs: packs.map((p) => (p === one ? { ...p, price: m.cents } : p)) } : null;
  }
  const unit = typeof m.per === "string" ? m.per : undefined;
  if (unit && goods && (unit === "hora" || unit === "diaria")) return null;
  if (/\ba partir d[eao]\b/.test(text)) return clean({ ...rest, mode: "from", price: m.cents });
  if (unit) return clean({ ...rest, mode: "measure", unit, price: m.cents });
  if (fix.mode === "quote") return clean({ ...rest, mode: "fixed", price: m.cents });
  return { ...fix, price: m.cents };
}
const isPlain = (fix: ItemFix) => fix.mode === "fixed" || fix.mode === "from";
/** Tudo o que o cliente escolhe no item, em todas as listas */
const listsOf = (fix: ItemFix) => [...(fix.flavors?.items ?? []), ...(fix.more ?? []).flatMap((g) => g.items)];
/** O item tem uma lista em que cada opção pode ter o seu preço? */
const hasSize = (fix: ItemFix) => Boolean(fix.flavors) && (byOption(fix) || isSizes(fix));
/** Só o preço destes tamanhos muda; undefined = fica sem preço, e a tela pergunta */
const onSizes = (fix: ItemFix, at: readonly { name: string }[], by: (old: number | undefined) => number | undefined): ItemFix => withOptions(fix, spread(fix).map((i) => (at.some((o) => o.name === i.name) ? { ...i, price: by(i.price) } : i)));
/** Aumento ou desconto só nos tamanhos ditos; sem tamanho dito, no item todo */
function shiftedAt(fix: ItemFix, text: string, by: (cents: number) => number): ItemFix | null {
  const at = hasSize(fix) && isPlain(fix) ? optionsIn(fix, text) : [];
  if (!at.length) return shifted(fix, by);
  const old = spread(fix).filter((i) => at.some((o) => o.name === i.name));
  return old.every((i) => i.price != null && valid(by(i.price))) ? onSizes(fix, at, (c) => by(c!)) : null;
}
/** Todos os valores do item passam pela mesma conta */
function shifted(fix: ItemFix, by: (cents: number) => number): ItemFix | null {
  let touched = false;
  let bad = false;
  const next = (cents: number) => {
    const n = by(cents);
    touched = true;
    bad ||= !valid(n);
    return n;
  };
  const row = <T extends { price?: number }>(x: T): T => (x.price != null ? { ...x, price: next(x.price) } : x);
  const out: ItemFix = { ...row(fix), ...(fix.packs ? { packs: fix.packs.map(row) } : {}), ...(fix.flavors ? { flavors: { ...fix.flavors, items: fix.flavors.items.map(row) } } : {}) };
  return touched && !bad ? out : null;
}
const andList = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0]);
const titleOf = (word: string) => (/^cor/.test(word) ? "Cor" : /^tamanho/.test(word) ? "Tamanho" : /^modelo/.test(word) ? "Modelo" : /^opc/.test(word) ? "Opção" : "Sabor");

/* ------------------------------ o caminho ------------------------------ */

export const LOST = "Não entendi uma parte do pedido, e ela ficou como estava. Escreva o nome do item e o que muda, por exemplo: a coxinha agora é 8.";
/** "Corte e barba por R$ 60,00: item novo ou mudar Corte?" */
const NEW_OR = /^(.+) por r\$ ([\d.]+,\d{2}): item novo ou mudar (.+)\?$/;
const leadQuestion = (name: string) => `Com quantos dias de antecedência o cliente pede ${name}?`;

/** O último pedido, feito na sugestão da tela. `changed` false = nada foi entendido, e está tudo como estava */
export function editPlan(talk: GuideTalk & { before: GuideBefore }, tools: EditTools, /** ela já respondeu se é item novo ou mudança */ sure?: "new" | "change"): { plan: GuidePlan; changed: boolean } {
  const { trade, spell } = tools;
  const goods = isGoods(trade);
  let list: Kept[] = talk.before.items.map((b) => ({ b }));
  const done: string[] = [];
  const notes = new Set<string>();
  const asks: GuideAsk[] = [];
  const lose = () => void notes.add(LOST);
  /** o que dava para entender de dois jeitos não muda nada: vira pergunta, com o valor escrito. Sem vaga para perguntar, o aviso do fim diz o valor */
  const ask = (a: Omit<GuideAsk, "id">) => {
    if (askRounds(talk.turns) < MAX_ASK_ROUNDS && asks.length < MAX_ASKS && !asks.some((x) => x.question === a.question)) asks.push({ id: `ask-mudanca-${asks.length + 1}`, ...a });
  };
  const put = (k: Kept, over: Partial<GuideBeforeItem>) => {
    list = list.map((x) => (x === k ? { b: { ...k.b, ...over } } : x));
  };
  // "o corte fica entre 40 e 80" muda para "a partir de 40"
  const text = fromLeast(readSaid({ story: "", turns: talk.turns.slice(-1) }).text.trim());

  const at0 = (t: string) => find(t, list).length > 0;
  /** escreveu "3 reais": é preço mesmo */
  const paid = /r\$|\b(?:reais|real|contos?|pilas?)\b/i.test(talk.turns.at(-1)?.answer ?? "");
  /** quantos vêm no combo, e se o cliente monta cada um. true = o pedido era este */
  const builds = (typed: string, prices: readonly SaidMoney[]): boolean => {
    const own = find(typed, list);
    const sets = (own.length ? own : list).filter((k) => k.b.fix.build);
    if (!goods) return false;
    const t = paid || sets.length !== 1 ? typed : countNotPrice(typed, sets[0].b.fix.price);
    const moneys = t === typed ? prices : [];
    const having = list.filter((k) => k.b.fix.build && (own.length ? own.includes(k) : unitsAsked(t, k.b.fix.build.name) || STOPS_BUILD.test(t)));
    if (having.length === 1) {
      const k = having[0];
      const build = k.b.fix.build!;
      const n = unitsAsked(t, build.name);
      const cost = moneys.at(-1);
      const fix = cost ? priced(k.b.fix, { ...cost, per: undefined }, t, goods) : k.b.fix;
      if (!fix) return false;
      if (STOPS_BUILD.test(t) || n === 1) {
        const common = { ...fix };
        delete common.build;
        put(k, { fix: common });
        done.push(`Em ${k.b.name}, o cliente não monta mais cada um.`);
        return true;
      }
      if (!n || (n === build.units && !cost)) return false;
      if (n > BUILD_MAX) {
        notes.add(`O cliente monta no máximo ${BUILD_MAX} por item. ${k.b.name} ficou com ${build.units}.`);
        return true;
      }
      if (n === build.units) return false;
      const name = renameUnits(k.b.name, build.units, n);
      put(k, { name: list.some((x) => x !== k && normalize(x.b.name) === normalize(name)) ? k.b.name : name, fix: { ...fix, build: { ...build, units: n } } });
      done.push(`Agora são ${n} em ${name}, e o cliente monta cada um.${cost ? ` O preço do conjunto é ${money(cost.cents)}.` : ""}`);
      return true;
    }
    /* "o cliente monta cada um", num combo que ainda era item comum */
    if (having.length || !STARTS_BUILD.test(t) || moneys.length) return false;
    const could = (own.length ? own : list).flatMap((k) => {
      const build = isPlain(k.b.fix) && !k.b.fix.build ? guessBuild({ name: k.b.name, description: k.b.description }) : null;
      return build ? [{ k, build }] : [];
    });
    if (could.length !== 1) return false;
    const [{ k, build }] = could;
    const choice = readBuildAnswer(t, build)!;
    const { main, more } = choiceFix(choice, spell);
    const flavors = k.b.fix.flavors ?? (main ? { title: main.title, items: main.names.map((n) => ({ name: spell(n) })), max: Math.max(1, main.max) } : undefined);
    const rest = more.filter((g) => g.title !== flavors?.title);
    put(k, { fix: { ...k.b.fix, flavors, build, ...(rest.length ? { more: rest } : {}) } });
    done.push(`Em ${k.b.name}, o cliente monta cada um.${flavors?.items.length ? "" : " Escreva o que ele escolhe."}`);
    return true;
  };
  const apply = (t: string) => {
    if (FORBIDDEN.test(t)) return void notes.add(NOT_ALLOWED);
    const only = ONLY.exec(t);
    if (only) {
      const parts = only[1].split(/, | e /).map((x) => find(x, list));
      const stay = [...new Set(parts.flat())];
      const words = new Set(stay.flatMap((k) => stems(k.b.name)));
      // "deixa só o preço da coxinha" fala de outra coisa
      if (parts.some((x) => x.length !== 1) || !stems(only[1]).every((w) => words.has(w) || CHAT.has(w))) return lose();
      list = stay.length ? list.filter((k) => stay.includes(k)) : list;
      return void done.push(`Deixei só ${andList(stay.map((k) => k.b.name))}.`);
    }
    const size = talkOf(t, list);
    if (size && isVague(size)) return void notes.add(vagueText(size));
    const said = readSaid({ story: t, turns: [] });
    const cost = said.moneys.at(-1);
    const removes = REMOVE.test(t) && !/\btir\w+ r\$/.test(t);
    const choice = CHOICE.exec(t);

    /* tamanho que ainda não está na lista: só entra quando ela diz que tem */
    if (size && !size.options.length) {
      const { b } = size.item;
      const old = spread(b.fix);
      const name = spell(size.fresh).slice(0, 60);
      if (removes || !(ADD.test(t) || /\btem\b/.test(t)) || !isSizes(b.fix) || !isPlain(b.fix) || said.moneys.length > 1 || (cost && !valid(cost.cents)) || old.length >= MAX_OPTION_CHOICES) return lose();
      // sem preço dito, a camiseta de um preço só continua com ele
      const next = cost ? { name, price: cost.cents } : { name };
      put(size.item, { fix: cost || byOption(b.fix) ? withOptions(b.fix, addOption(old, next)) : { ...b.fix, flavors: { ...b.fix.flavors!, items: [...b.fix.flavors!.items, next] } } });
      return void done.push(`Coloquei ${name} em ${b.name}${cost ? `, por ${money(cost.cents)}` : ". Escreva o preço"}.`);
    }

    if (removes) {
      const rest = t.replace(REMOVE, " ");
      if (/\b(?:precos?|valor(?:es)?)\b/.test(rest)) {
        const at = EVERY.test(rest) ? list : find(rest, list);
        const only = at.length === 1 && hasSize(at[0].b.fix) && isPlain(at[0].b.fix) ? optionsIn(at[0].b.fix, rest) : [];
        if (only.length) {
          put(at[0], { fix: onSizes(at[0].b.fix, only, () => undefined) });
          return void done.push(`Tirei o preço de ${at[0].b.name} ${andList(only.map((o) => o.name))}.`);
        }
        for (const k of at) if (shifted(k.b.fix, (c) => c)) put(k, { fix: { ...k.b.fix, price: undefined, ...(k.b.fix.packs ? { packs: k.b.fix.packs.map((p) => ({ ...p, price: undefined })) } : {}), ...(k.b.fix.flavors ? { flavors: { ...k.b.fix.flavors, items: k.b.fix.flavors.items.map(({ name }) => ({ name })) } } : {}) } });
        return at.length ? void done.push(`Tirei o preço de ${andList(at.map((k) => k.b.name))}.`) : lose();
      }
      if (LEAD.test(rest)) {
        const at = find(rest, list);
        at.forEach((k) => put(k, { leadDays: null }));
        return at.length ? void done.push(`${andList(at.map((k) => k.b.name))} não é mais por encomenda.`) : lose();
      }
      const found = choice ? [] : find(rest, list);
      // "tira a marmita grande" quando a marmita tem P, M e G: sai só o tamanho
      const own = found.length === 1 && (SIZE_ADJECTIVE.test(rest) || (hasSize(found[0].b.fix) && optionsIn(found[0].b.fix, rest).length === 1)) && !SIZE_ADJECTIVE.test(plain(found[0].b.name)) ? found[0] : undefined;
      if (own) {
        const out = optionsIn(own.b.fix, rest);
        const flavors = own.b.fix.flavors;
        if (out.length !== 1 || !flavors || flavors.items.length < 2) return lose();
        const left = flavors.items.filter((x) => x !== out[0]);
        put(own, { fix: withOptions(own.b.fix, left) });
        return void done.push(`Tirei ${out[0].name} de ${own.b.name}.`);
      }
      const at = found;
      // "tira a granola do combo": sai a granola, e não o combo
      const inside = at.length === 1 && listsOf(at[0].b.fix).some((i) => stems(i.name).length > 0 && stems(i.name).every((w) => stems(rest).includes(w)) && !stems(i.name).every((w) => stems(at[0].b.name).includes(w)));
      if (at.length && !inside) {
        list = list.filter((k) => !at.includes(k));
        return void done.push(`Tirei ${andList(at.map((k) => k.b.name))}.`);
      }
      // "tira o sabor queijo da coxinha", "tira o queijo"
      const words = new Set(stems(rest));
      const from = find(rest.replace(/^.*\b(?=d[eoa]s? [a-z]+(?: [a-z]+)*$)/, ""), list);
      const hits = (from.length ? from : list).flatMap((k) => listsOf(k.b.fix).filter((i) => stems(i.name).length > 0 && stems(i.name).every((w) => words.has(w))).map((i) => ({ k, i })));
      if (hits.length !== 1) return lose();
      const { k, i } = hits[0];
      const { flavors, ...fix } = k.b.fix;
      if (!flavors?.items.includes(i)) {
        const more = fix.more!.map((g) => ({ ...g, items: g.items.filter((x) => x !== i) })).filter((g) => g.items.length);
        put(k, { fix: fitBuild({ ...k.b.fix, more: more.length ? more.map((g) => ({ ...g, max: Math.min(g.max, g.items.length) })) : undefined }, goods) });
        return void done.push(`Tirei ${i.name} de ${k.b.name}.`);
      }
      const left = flavors!.items.filter((x) => x !== i);
      put(k, { fix: left.length ? { ...fix, flavors: { ...flavors!, items: left, max: Math.min(flavors!.max, left.length) } } : fitBuild(fix, goods) });
      return void done.push(`Tirei ${i.name} de ${k.b.name}.`);
    }

    if (builds(t, said.moneys)) return;

    // "a marmita G é 25 e a P 16": cada valor é de um tamanho dela
    const [many, more] = find(t, list);
    if (many && !more && said.moneys.length > 1 && many.b.fix.flavors && byOption(many.b.fix)) {
      let from = 0;
      const each = [...t.matchAll(/r\$ (\d+,\d{2})/g)].map((m) => {
        const at = optionsIn(many.b.fix, t.slice(from, m.index));
        from = m.index + m[0].length;
        return { at, cents: parseMoney(m[1]) };
      });
      const all = each.map((x) => x.at[0]);
      if (each.every((x) => x.at.length === 1 && valid(x.cents)) && new Set(all).size === all.length) {
        put(many, { fix: { ...many.b.fix, flavors: { ...many.b.fix.flavors, items: many.b.fix.flavors.items.map((i) => ({ ...i, price: each[all.indexOf(i)]?.cents ?? i.price })) } } });
        return void done.push(`${each.map((x) => `${many.b.name} ${x.at[0].name} agora custa ${money(x.cents)}`).join(". ")}.`);
      }
    }
    // "grande 50 e broto 30": dois valores para um item só. "De 6 para 8" é um
    if (REBUILD.test(t) || (at0(t) && said.moneys.length + said.loose.length > 1 && !/r\$ [\d,]+ (?:para|pra|por) r\$/.test(t))) return lose();
    const swap = !cost && !LEAD.test(t) && !QUOTE.test(t) && !UNITS.some(([re]) => re.test(t)) ? SWAP.exec(t) : null;
    const name = RENAME.exec(t) ?? (swap && find(t.slice(0, t.lastIndexOf(swap[1])), list).length ? swap : null);
    if (name) {
      const [k, two] = find(t.slice(0, t.lastIndexOf(name[1])), list);
      const next = spell(name[1].replace(/^(?:a|o) /, "").trim()).slice(0, 80);
      if (!k || two || next.length < 2 || isMedicine(plain(next), tools.pharmacy) || list.some((x) => x !== k && normalize(x.b.name) === normalize(next))) return lose();
      // "troca a média por família": muda o tamanho, e o item continua
      const sized = hasSize(k.b.fix) ? optionsIn(k.b.fix, t.slice(0, t.lastIndexOf(name[1]))) : [];
      if (sized.length) {
        if (sized.length > 1 || next.length > 60 || optionsIn(k.b.fix, name[1]).length) return lose();
        const other = /\btroc/.test(t);
        put(k, { fix: withOptions(k.b.fix, k.b.fix.flavors!.items.map((i) => (i !== sized[0] ? i : other ? { name: next } : { ...i, name: next }))) });
        return void done.push(`Em ${k.b.name}, ${sized[0].name} agora é ${next}.`);
      }
      // "troca a coxinha por kibe": é outro item, e o preço dele ninguém disse
      put(k, name === swap && /\btroc/.test(t) ? { name: next, description: "", fix: { mode: "fixed" }, minutes: null, leadDays: null } : { name: next });
      return void done.push(name === swap && /\btroc/.test(t) ? `Troquei ${k.b.name} por ${next}.` : `${k.b.name} agora se chama ${next}.`);
    }
    const section = SECTION.exec(t);
    if (section) {
      const at = EVERY.test(t) ? list : find(t.slice(0, section.index), list);
      const next = spell(section[1].trim()).slice(0, SECTION_MAX);
      if (!at.length || next.length < 2) return lose();
      at.forEach((k) => put(k, { section: next }));
      return void done.push(`Coloquei ${andList(at.map((k) => k.b.name))} em ${next}.`);
    }
    // "coloca o complemento paçoca no combo": entra na lista dele
    const extra = ADD.test(t) ? EXTRA.exec(t) : null;
    if (extra) {
      const cut = /^(.*?)(?: (?:n[oa]s?|para|pra|em) (?:[oa]s? )?(.+))?$/.exec(extra[2])!;
      const at = find(cut[2] ?? t.slice(0, extra.index), list);
      const k = at.length === 1 ? at[0] : list.length === 1 ? list[0] : undefined;
      const g = k?.b.fix.more?.find((x) => x.title === wordTitle(extra[1]) || normalize(x.title) === extra[1].replace(/s$/, ""));
      if (k && g) {
        const names = cut[1].replace(/ ?(?:por )?r\$ [\d,]+/g, "").split(/, | e /).map((n) => spell(n.trim())).filter((n) => /[a-z0-9]/i.test(n) && n.length <= 60 && !g.items.some((i) => normalize(i.name) === normalize(n)));
        // adicional pago só entra com o preço dele
        if (!names.length || (g.paid && !cost) || g.items.length + names.length > MAX_OPTION_CHOICES) return lose();
        put(k, { fix: { ...k.b.fix, more: k.b.fix.more!.map((x) => (x !== g ? x : { ...g, items: [...g.items, ...names.map((name) => ({ name, ...(g.paid ? { price: cost!.cents } : {}) }))] })) } });
        return void done.push(`Coloquei ${andList(names)} em ${k.b.name}.`);
      }
    }
    // "o suco tamanho m custa 10" muda o preço do que já existe
    if (choice && !(cost && list.some((k) => priced(k.b.fix, cost, t, goods) && k.b.fix.flavors && find(t, list).includes(k)))) {
      const cut = /^(.*?)(?: (?:n[oa]s?|para|pra|em) (?:[oa]s? )?(.+))?$/.exec(choice[2])!;
      const at = find(cut[2] ?? t.slice(0, choice.index), list);
      const k = at.length === 1 ? at[0] : list.length === 1 ? list[0] : undefined;
      const names = cut[1].replace(/ ?(?:por )?r\$ [\d,]+/g, "").split(/, | e /).map((n) => spell(n.replace(/^(?:de|o|a|mais) /, "").replace(/ tambem$/, "").trim())).filter((n) => /[a-z0-9]/i.test(n) && n.length <= 60);
      const old = k?.b.fix.flavors;
      const withPrice = k ? byOption(k.b.fix) : false;
      const fresh = names.filter((n) => !old?.items.some((i) => normalize(i.name) === normalize(n)));
      if (!k || !fresh.length || (withPrice && !cost) || (old?.items.length ?? 0) + fresh.length > MAX_OPTION_CHOICES) return lose();
      put(k, { fix: { ...k.b.fix, flavors: { title: old?.title ?? titleOf(choice[1]), max: old?.max ?? 1, items: [...(old?.items ?? []), ...fresh.map((n) => ({ name: n, ...(withPrice ? { price: cost!.cents } : {}) }))] } } });
      return void done.push(`Coloquei ${andList(fresh)} em ${k.b.name}.`);
    }

    const called = !cost || sure === "change" ? null : sure ? (ADDING.exec(t)?.[1].replace(/ por$/, "") ?? null) : newName(t, list);
    const at = EVERY.test(t) || (list.length === 1 && BARE_PRICE.test(t)) ? list : called ? [] : find(t, list);
    const names = andList(at.map((k) => k.b.name));

    /* aumento e desconto, em reais ou em porcentagem */
    const percent = PERCENT.exec(t);
    const sign = UP.test(t) ? 1 : DOWN.test(t) ? -1 : 0;
    if (sign && (percent || (cost && !/\b(?:para|pra|por) r\$/.test(t)))) {
      const rate = percent ? Number(`${percent[1]}.${percent[2] ?? 0}`) / 100 : 0;
      const next = at.map((k) => ({ k, fix: shiftedAt(k.b.fix, t, (c) => (percent ? Math.round(c * (1 + sign * rate)) : c + sign * cost!.cents)) }));
      const good = next.filter((x) => x.fix);
      // um só que ficaria sem valor: não muda nenhum pela metade
      if (!good.length || next.some((x) => !x.fix && shifted(x.k.b.fix, (c) => c))) return lose();
      good.forEach((x) => put(x.k, { fix: x.fix! }));
      const only = at.length === 1 && hasSize(at[0].b.fix) ? optionsIn(at[0].b.fix, t).map((o) => o.name) : [];
      return void done.push(`${sign > 0 ? "Aumentei" : "Baixei"} o preço de ${EVERY.test(t) ? "todos os itens" : names}${only.length ? ` ${andList(only)}` : ""}.`);
    }

    if (at.length) {
      let used = false;
      const one = at[0];
      const now = () => list.find((k) => normalize(k.b.name) === normalize(one.b.name))!;
      if (READY.test(t)) {
        at.forEach((k) => put(k, { leadDays: null }));
        return void done.push(`${names} não é mais por encomenda.`);
      }
      if (cost && at.length === 1 && !sure && !BARE_PRICE.test(t)) {
        const said = saysName(t, one, list);
        if (!said.ok && said.name) return ask({ question: `${spell(said.name).charAt(0).toLocaleUpperCase("pt-BR")}${spell(said.name).slice(1, 60)} por ${money(cost.cents)}: item novo ou mudar ${one.b.name}?`, options: ["Item novo", `Mudar ${one.b.name}`] });
      }
      // no item por mês, o valor precisa de uma duração, mesmo quando só há uma
      if (cost && at.length === 1 && monthlyOn(one.b)) return ask(monthQuestion(one.b.name, { kind: "which", months: one.b.fix.packs!.flatMap((p) => cleanMonths(p.units) ?? []), cents: [cost.cents] }));
      if (cost) {
        const next = at.map((k) => ({ k, fix: priced(k.b.fix, cost, t, goods) }));
        if (next.some((x) => !x.fix)) return lose();
        next.forEach((x) => put(x.k, { fix: x.fix! }));
        const size = hasSize(one.b.fix) ? ` ${optionsIn(one.b.fix, t)[0]?.name ?? ""}`.trimEnd() : "";
        // na profissão que não divulga valor, o atendimento volta a ficar sob orçamento (mindful): a frase não pode dizer outra coisa
        const kept = at.filter((k) => tools.hides(k.b));
        const shown = at.filter((k) => !kept.includes(k));
        const who = andList(shown.map((k) => k.b.name));
        if (kept.length) done.push(`${andList(kept.map((k) => k.b.name))} ${kept.length > 1 ? "continuam" : "continua"} sob orçamento.`);
        if (shown.length) done.push(typeof cost.per === "number" && cost.per > 1 ? `${cost.per} unidades de ${who} agora custam ${money(cost.cents)}.` : `${who}${shown.length > 1 ? "" : size} agora ${shown.length > 1 ? "custam" : "custa"} ${/\ba partir d[eao] r\$/.test(t) ? "a partir de " : ""}${money(cost.cents)}.`);
        used = true;
      } else if (QUOTE.test(t)) {
        at.forEach((k) => put(k, { fix: { mode: "quote", ...(k.b.fix.flavors ? { flavors: { ...k.b.fix.flavors, items: k.b.fix.flavors.items.map(({ name: n }) => ({ name: n })) } } : {}) } }));
        done.push(`${names} agora é sob orçamento.`);
        used = true;
      } else {
        const unit = UNITS.find(([re]) => re.test(t))?.[1];
        if (unit && one.b.fix.unit !== unit && !(goods && (unit === "hora" || unit === "diaria"))) {
          // o preço de antes era do item inteiro: a tela pergunta o novo
          at.forEach((k) => put(k, { fix: { mode: "measure", unit } }));
          done.push(`${names} agora sai por medida. Escreva o preço.`);
          used = true;
        }
      }
      if (at.length === 1 && LEAD.test(t) && goods) {
        const days = said.days[0]?.value;
        if (days && days <= LEAD_DAYS_MAX) {
          put(now(), { leadDays: days });
          done.push(`${one.b.name} agora é por encomenda, com ${daysText(days)} de antecedência.`);
          used = true;
        } else if (askRounds(talk.turns) < MAX_ASK_ROUNDS && !asks.length) {
          asks.push({ id: "ask-prazo", question: leadQuestion(one.b.name), options: ["1", "3", "7"] });
          return void done.push(`Falta o prazo de ${one.b.name}.`);
        }
      }
      const minutes = said.minutes[0]?.value;
      if (at.length === 1 && minutes && !goods) {
        const time = cleanDuration(Math.ceil(minutes / 15) * 15);
        if (time) {
          put(now(), { minutes: time });
          done.push(`${one.b.name} agora leva ${time} minutos.`);
          used = true;
        }
      }
      // "a barba 30 45 min": o tempo mudou, e o número que pode ser o preço não some calado
      if (!cost && used) for (const m of said.loose) notes.add(`O preço de ${names} continua igual. Se agora é ${money(m.cents)}, escreva “${plain(one.b.name)} ${money(m.cents)}”.`);
      if (used) return;
      return ADD.test(t) && stems(t.replace(ADD, " ")).every((w) => CHAT.has(w) || at.some((k) => stems(k.b.name).includes(w))) ? void notes.add(`${names} já está na lista.`) : lose();
    }

    /* item novo */
    if (isMedicine(t, tools.pharmacy)) return void notes.add(MEDICINE_OUT);
    if (!ADD.test(t) && (!cost || CHANGE.test(t) || list.some((k) => stems(t).includes(stems(k.b.name)[0])))) return lose();
    const story = t.replace(ADD, "vendo ").replace(/^.*?vendo +(?:tambem |mais )?(?:(?:o|a|os|as|um|uma) )?/, "vendo ");
    // "corte e barba 60" é um item só, com o nome que ela escreveu
    const whole = called && !/\bhoras?\b|,/.test(called) && cost!.per == null && called.split(" ").length <= 6 ? called : null;
    const made = tools.plan({ story: whole ? `vendo ${whole.replace(/ e /g, " + ")} ${/\ba partir d[eao] r\$/.test(t) ? "a partir de " : ""}${t.slice(t.indexOf("r$"))}` : ADD.test(t) ? story : `vendo ${t}`, turns: [] }, { sold: /\bvend(?:o|emos)\b/.test(t), list: false }).items;
    const fresh = (whole && made.length === 1 ? [{ ...made[0], name: spell(whole) }] : made).filter((i) => !list.some((k) => normalize(k.b.name) === normalize(i.name)));
    if (!fresh.length) return lose();
    const room = fresh.slice(0, Math.max(0, MAX_GUIDE_ITEMS - list.length));
    if (room.length < fresh.length) notes.add(`A lista já tem ${MAX_GUIDE_ITEMS} itens, que é o máximo por vez. Coloque estes na loja e depois conte o resto.`);
    if (!room.length) return;
    const added = room.map((i): Kept => ({ b: { name: spell(plain(i.name)), description: i.description, section: i.section, fix: i.fix, minutes: i.minutes, leadDays: i.leadDays, ...(i.returnDays ? { returnDays: i.returnDays } : {}), ...(i.common ? { common: true } : {}), ...(i.monthly ? { monthly: i.monthly } : {}), on: true }, asks: i.asks }));
    list = [...list, ...added];
    done.push(`Coloquei ${andList(added.map((k) => k.b.name))}.`);
  };
  /** O que o pedido diz de duração e preço, e o resto dele. Só com o preço novo inteiro: "aumenta 50 nos 3 meses" não vira 50 */
  const byMonth = (all: string): string => {
    if (!tools.months || !/\bmes(?:es)?\b|mensa|trimestr|semestr|anua|\b(?:1|meio) ano\b|\b(?:30|60|90|180|360|365) dias\b/.test(all)) return all;
    const mine = () => list.filter((k) => monthlyOn(k.b));
    const sums = /\b(?:aument|baix|abaix|reduz|diminu|descont|sub[aei]|sob[ea]|acrescim|mais r\$|menos r\$)|%/.test(all) && !/\b(?:para|pra|por) (?:r\$ )?\d/.test(all);
    if (sums) {
      if (!/\d ?mes(?:es)?\b/.test(all) || !mine().length) return all;
      notes.add("Escreva o preço novo de cada duração, por exemplo: 3 meses 650.");
      return "";
    }
    const out = REMOVE.test(all) ? /\b(\d{1,2}) ?mes(?:es)?\b/.exec(all) : null;
    if (out) {
      const at = mine().filter((k) => k.b.fix.packs!.some((p) => p.units === Number(out[1])));
      const named = at.filter((k) => stems(k.b.name).some((w) => stems(all).includes(w)));
      const k = named.length === 1 ? named[0] : at.length === 1 ? at[0] : undefined;
      if (!k || k.b.fix.packs!.length < 2) return all;
      put(k, { fix: { ...k.b.fix, packs: k.b.fix.packs!.filter((p) => p.units !== Number(out[1])) } });
      done.push(`Tirei ${monthsName(Number(out[1]))} de ${k.b.name}.`);
      return "";
    }
    const { text: rest, items, odd } = takeMonths(all);
    // dava para ler de dois jeitos: nada muda, e a pergunta mostra o valor
    const doubt = (name: string, doubts: readonly MonthDoubt[] = []) => {
      for (const d of doubts) ask(monthQuestion(name, d));
    };
    for (const told of items) {
      const words = stems(told.name);
      const at = mine().filter((k) => !words.length || words.every((w) => stems(k.b.name).includes(w)));
      if (at.length > 1) {
        notes.add(`Diga de qual serviço são os ${monthPacks(told.prices).map((p) => p.name).join(" e ")}.`);
        continue;
      }
      if (at[0]) {
        const old = at[0].b.fix.packs!;
        doubt(at[0].b.name, told.doubts);
        const said = monthPacks(told.prices).filter((p) => p.price || !told.doubts?.some((d) => (d.months as number[]).includes(p.units)));
        if (told.doubts?.length && !said.length) continue;
        const packs = monthPacks(Object.fromEntries([...old, ...said].map((p) => [p.units, p.price ?? old.find((o) => o.units === p.units)?.price ?? null])));
        const next = said.filter((p) => p.price);
        const visits = told.visits ?? at[0].b.monthly!.visits;
        if (!next.length && visits === at[0].b.monthly!.visits) {
          notes.add(`${at[0].b.name} já é por mês. Escreva o preço de cada duração.`);
          continue;
        }
        put(at[0], { fix: { ...at[0].b.fix, packs }, monthly: { visits } });
        done.push(next.length ? `Em ${at[0].b.name}: ${next.map((p) => `${p.name} por ${money(p.price!)}`).join(" e ")}.` : `${at[0].b.name} agora tem ${visits} por mês.`);
        continue;
      }
      const made = tools.months(told, spell);
      if (isMedicine(plain(made.name), tools.pharmacy) || FORBIDDEN.test(plain(made.name))) return all;
      if (list.length >= MAX_GUIDE_ITEMS) {
        notes.add(`A lista já tem ${MAX_GUIDE_ITEMS} itens, que é o máximo por vez. Coloque estes na loja e depois conte o resto.`);
        continue;
      }
      const name = list.some((k) => normalize(k.b.name) === normalize(made.name)) ? `${made.name} por mês` : made.name;
      list = [...list, { b: { name, description: made.description, section: made.section, fix: made.fix, minutes: null, leadDays: null, monthly: made.monthly, on: true }, asks: made.asks }];
      done.push(`Coloquei ${name}.`);
      doubt(name, told.doubts);
    }
    const lost = oddText(odd);
    if (lost) notes.add(lost);
    if (!items.length) return all;
    // "coloca", "muda", "agora": o que sobrou era só o verbo do pedido
    return stems(rest.replace(ADD, " ").replace(CHANGE, " ")).every((w) => CHAT.has(w)) && !/\d/.test(rest) ? "" : rest;
  };
  if (THANKS.test(text) && PRAISE.test(text)) return { plan: finish(talk, tools, list, { advice: "Que bom! Confira a lista e coloque na loja. Se quiser mudar algo depois, é só escrever.", asks, heard: "Deixei tudo como estava." }), changed: false };
  const left = byMonth(text);
  if (left) requests(left, list).forEach(apply);

  if (!done.length && !notes.size && !asks.length) lose();
  const advice = [...done, ...notes, done.length && !asks.length && !done.some((x) => x.startsWith("Deixei só")) ? "O resto ficou igual." : ""].filter(Boolean).join(" ");
  return { plan: finish(talk, tools, list, { advice, asks, heard: done.length ? "Mudei só o que você pediu." : asks.length ? "Só falta confirmar com você." : "Deixei tudo como estava." }), changed: done.length > 0 };
}

export const beforeOf = (p: GuidePlan): GuideBefore => ({
  lead: p.lead,
  items: p.items.map((i) => ({ name: i.name, description: i.description, section: i.section, fix: i.fix, minutes: i.minutes, leadDays: i.leadDays, returnDays: i.returnDays, monthly: i.monthly, common: i.common, on: !i.off })),
  works: p.works.map((w) => w.title),
  steps: p.steps.map((s) => s.id),
});
/** A rodada foi de respostas às perguntas: elas completam o que está na tela, e nada mais muda */
export function answerPlan(talk: GuideTalk & { before: GuideBefore }, tools: EditTools): GuidePlan {
  let from = talk.turns.length;
  while (from > 0 && talk.turns[from - 1].question.trim()) from--;
  // "Item novo" ou "Mudar Corte": o pedido de antes, agora sem dúvida
  const picks = talk.turns.slice(from).flatMap((t) => {
    const m = NEW_OR.exec(plain(t.question));
    const a = plain(t.answer);
    const sure = /\bnovo\b|\boutro\b/.test(a) ? "new" : /\bmud|\btroc|\bmesmo\b/.test(a) ? "change" : null;
    return m && sure ? [{ t, sure, text: sure === "new" ? `coloca ${m[1]} por r$ ${m[2]}` : `${m[3]} agora = r$ ${m[2]}` } as const] : [];
  });
  if (picks.length) {
    const others = talk.turns.slice(from).filter((t) => t.answer.trim() && !picks.some((p) => p.t === t));
    let done = others.length ? answerPlan({ ...talk, turns: [...talk.turns.slice(0, from), ...others] }, tools) : null;
    let before = done ? beforeOf(done) : talk.before;
    for (const p of picks) {
      done = editPlan({ ...talk, turns: [...talk.turns.slice(0, from), { question: "", answer: p.text }], before }, tools, p.sure).plan;
      before = beforeOf(done);
    }
    return done!;
  }
  const round = talk.turns.slice(from).filter((t) => t.answer.trim());
  const [was, now] = [tools.plan({ story: talk.story, turns: talk.turns.slice(0, from) }), tools.plan({ story: talk.story, turns: talk.turns })];
  const same = (a: { name: string }) => (b: { name: string }) => normalize(a.name) === normalize(b.name);
  let changed = false;
  const out = tools.drops(round).map(normalize);
  const list = talk.before.items.filter((b) => !out.includes(normalize(b.name))).map((b): Kept => {
    const month = monthlyOn(b) ? round.flatMap((t) => monthAnswer(t) ?? []).filter((m) => normalize(m.name) === normalize(b.name).slice(0, 60)) : [];
    if (month.length) {
      changed = true;
      const prices = Object.fromEntries([...b.fix.packs!.map((p) => [p.units, p.price ?? null]), ...month.flatMap((m) => Object.entries(m.prices))]);
      return { b: { ...b, fix: { ...b.fix, packs: monthPacks(prices) } } };
    }
    const days = round.filter((t) => normalize(t.question) === normalize(leadQuestion(b.name))).map((t) => Number(/\d{1,3}/.exec(readSaid({ story: `${t.answer} dias`, turns: [] }).text)?.[0]))[0];
    if (days && days <= LEAD_DAYS_MAX) {
      changed = true;
      return { b: { ...b, leadDays: days } };
    }
    const [old, next] = [was.items.find(same(b)), now.items.find(same(b))];
    if (!next || JSON.stringify(old) === JSON.stringify(next)) return { b };
    // o valor que ela digitou na tela só muda quando a pergunta era deste item
    const about = round.some((t) => stems(b.name).every((w) => stems(t.question).includes(w)));
    const empty = !shifted(b.fix, (c) => c);
    // a descrição que a própria lista escreveu acompanha a resposta ("Atendimento online.")
    const description = !b.description || b.description === old?.description ? next.description : b.description;
    if (!about && !empty) {
      changed ||= description !== b.description;
      return { b: { ...b, description } };
    }
    changed = true;
    return { b: { ...b, fix: next.fix, monthly: next.monthly, description, minutes: b.minutes ?? next.minutes, leadDays: b.leadDays ?? next.leadDays }, asks: next.asks };
  });
  changed ||= list.length < talk.before.items.length;
  // "o que você vende?" pode trazer item novo
  const fresh = now.items.filter((i) => !was.items.some(same(i)) && !list.some((k) => same(i)(k.b)));
  for (const i of fresh.slice(0, MAX_GUIDE_ITEMS - list.length)) list.push({ b: { name: i.name, description: i.description, section: i.section, fix: i.fix, minutes: i.minutes, leadDays: i.leadDays, returnDays: i.returnDays, common: i.common, monthly: i.monthly, on: true }, asks: i.asks });
  const more = changed || fresh.length > 0;
  // a dúvida de duração que uma mudança já resolveu não volta
  const asks = now.asks.filter((a) => !isMonthAsk(a.question) || list.some(({ b }) => monthlyOn(b) && normalize(a.question).startsWith(normalize(`Em ${b.name.slice(0, 60)}`)) && b.fix.packs!.some((p) => !p.price)));
  return finish(talk, tools, list, { heard: more ? "Completei com a sua resposta." : "Deixei tudo como estava.", advice: more ? "O resto ficou igual." : now.advice, asks });
}

function finish({ before }: { before: GuideBefore }, { trade, known, work }: EditTools, list: readonly Kept[], text: Pick<GuidePlan, "heard" | "advice" | "asks">): GuidePlan {
  const items = uniqueItems(list.map(({ b, asks }) => ({ ...keepItem(b, trade, known), ...(asks ? { asks } : {}) })), MAX_GUIDE_ITEMS);
  // o trabalho do item que saiu sai com ele
  const gone = before.items.filter((b) => !list.some((k) => normalize(k.b.name) === normalize(b.name))).map((b) => normalize(b.name));
  return {
    ...text,
    lead: before.lead === "items" && !items.length ? "works" : before.lead,
    items,
    works: before.works.filter((w) => !gone.includes(normalize(w))).map((w) => work(w, items.find((i) => normalize(i.name) === normalize(w)))),
    steps: before.steps.map((id) => ({ id, why: STEP_INFO[id].why })),
    asService: null,
    source: "rules",
  };
}
