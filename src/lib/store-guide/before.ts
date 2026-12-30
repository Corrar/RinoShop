import { isGoods } from "@/components/painel/charge/form";
import { parseBuild } from "@/lib/build";
import type { ChargeTrade } from "@/lib/charge-mode";
import { MAX_MONEY_CENTS, centsToInput } from "@/lib/format";
import { isMoreAsk, isOptionAsk, moreKey, optionsPriced, packKey, type ItemFix } from "@/lib/item-check/types";
import { plain } from "@/lib/item-check/suggest";
import { LEAD_DAYS_MAX } from "@/lib/made-to-order";
import { SECTION_MAX } from "@/lib/menu-order";
import { parseMonthly } from "@/lib/monthly";
import { cleanReturnDays } from "@/lib/service-product";
import { cleanDuration } from "@/lib/service-questions";
import { normalize } from "@/lib/utils";
import { fitBuild } from "./builds";
import { makeItem, type Known } from "./item";
import { MAX_BEFORE_TEXT, MAX_GUIDE_ITEMS, MAX_GUIDE_STEPS, MAX_GUIDE_WORKS } from "./limits";
import { monthlyOn } from "./months";
import { readFix } from "./pick";
import { stems, unshort } from "./said";
import { GUIDE_LEADS, GUIDE_STEPS, type GuideBefore, type GuideBeforeItem, type GuideItem } from "./types";

/* ==========================================================================
   A sugestão que está na tela na hora do pedido de mudança. Vem do navegador
   do próprio lojista: aqui ela é lida campo a campo, com teto em tudo, e o que
   não serve fica de fora. Depois vale como escrito por ele: quem muda uma
   parte (IA ou regras) devolve o resto igual.
   ========================================================================== */

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const line = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max * 4).replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max).replace(/\p{Cs}$/u, "").trim() : "");
const rows = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

const isPrice = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_MONEY_CENTS;
/** valor que não serve sai sozinho: o item continua e a tela pergunta de novo */
const dropPrice = (v: unknown): unknown => (isRaw(v) && "price" in v && !isPrice(v.price) ? { ...v, price: undefined } : v);
function fixOf(raw: unknown): ItemFix | null {
  const fix = dropPrice(raw);
  if (!isRaw(fix)) return null;
  // o ramo só se sabe depois; hora e diária em loja de produto são acertadas em makeItem
  return readFix({ ...fix, build: parseBuild(fix.build) ?? undefined, ...(Array.isArray(fix.packs) ? { packs: fix.packs.map(dropPrice) } : {}), ...(isRaw(fix.flavors) ? { flavors: { ...fix.flavors, items: rows(fix.flavors.items, 100).map(dropPrice) } } : {}), more: Array.isArray(fix.more) ? fix.more : undefined }, "other");
}

/** undefined = não veio, ou não há nada que sirva: a sugestão é refeita pela conversa, como antes */
export function readBefore(raw: unknown): GuideBefore | undefined {
  if (!isRaw(raw)) return undefined;
  const names = new Set<string>();
  const items = rows(raw.items, 60).flatMap((x): GuideBeforeItem[] => {
    const name = isRaw(x) ? line(x.name, 80) : "";
    const fix = isRaw(x) && name.length > 1 && !names.has(normalize(name)) ? fixOf(x.fix) : null;
    if (!isRaw(x) || !fix) return [];
    names.add(normalize(name));
    const monthly = monthlyOn({ fix, monthly: parseMonthly(x.monthly) });
    const days = x.leadDays;
    const back = typeof x.returnDays === "number" ? cleanReturnDays(x.returnDays) : null;
    return [
      {
        name,
        description: line(x.description, MAX_BEFORE_TEXT),
        section: line(x.section, SECTION_MAX),
        fix,
        minutes: typeof x.minutes === "number" && cleanDuration(x.minutes) === x.minutes ? x.minutes : null,
        leadDays: typeof days === "number" && Number.isInteger(days) && days >= 1 && days <= LEAD_DAYS_MAX ? days : null,
        ...(back ? { returnDays: back } : {}),
        ...(x.common === true ? { common: true } : {}),
        ...(monthly ? { monthly } : {}),
        on: x.on !== false,
      },
    ];
  });
  const works = [...new Map(rows(raw.works, 60).map((w) => line(w, 60)).filter(Boolean).map((w) => [normalize(w), w])).values()];
  const steps = GUIDE_STEPS.filter((s) => rows(raw.steps, 60).includes(s)).sort((a, b) => rows(raw.steps, 60).indexOf(a) - rows(raw.steps, 60).indexOf(b));
  if (!items.length && !works.length && !steps.length) return undefined;
  return { lead: GUIDE_LEADS.find((l) => l === raw.lead) ?? "items", items: items.slice(0, MAX_GUIDE_ITEMS), works: works.slice(0, MAX_GUIDE_WORKS), steps: steps.slice(0, MAX_GUIDE_STEPS) };
}

/* ------------------------------ para a IA ------------------------------ */

const price = (cents: number | undefined) => (cents ? centsToInput(cents) : "");
/** Com os nomes dos campos da ferramenta: devolver igual é só copiar */
export const beforeData = ({ lead, items, works, steps }: GuideBefore) => ({
  lead,
  items: items.map(({ name, description, section, fix, minutes, leadDays, on }) => ({
    name, description, section,
    mode: fix.mode,
    unit: fix.unit ?? "",
    price: price(fix.price),
    packs: (fix.packs ?? []).map((p) => ({ name: p.name, units: p.units, price: price(p.price) })),
    choices: fix.flavors ? { title: fix.flavors.title, max: fix.flavors.max, items: fix.flavors.items.map((i) => ({ name: i.name, price: price(i.price) })) } : null,
    build: fix.build ?? null,
    minutes: minutes ?? 0,
    leadDays: leadDays ?? 0,
    ...(on ? {} : { desmarcado: true }),
  })),
  works, steps,
});

/* ------------------------------ de volta para a tela ------------------------------ */

/** Este valor do conserto já está respondido? */
function answered(fix: ItemFix, key: string): boolean {
  if (key === "price") return fix.price != null || optionsPriced(fix);
  if (key === "flavors") return Boolean(fix.flavors?.items.length);
  if (isMoreAsk({ key })) return (fix.more ?? []).some((g, n) => moreKey(n) === key && g.items.length > 0);
  // o que já foi dito vem escrito no campo, junto dos que faltam
  if (isOptionAsk({ key })) return false;
  return (fix.packs ?? []).some((p) => packKey(p.units) === key && p.price != null);
}

/** O item da tela como item da sugestão: igual ao que estava, só com as perguntas do que ainda falta */
export function keepItem(b: GuideBeforeItem, trade: ChargeTrade, known: Known): Omit<GuideItem, "id"> {
  const { name, description, section } = b;
  // com o preço de todas as opções não falta mais nada
  const { each, ...flavors } = b.fix.flavors ?? {};
  const fix = fitBuild(each && optionsPriced(b.fix) ? { ...b.fix, flavors: flavors as ItemFix["flavors"] } : b.fix, isGoods(trade));
  const made = makeItem({
    name, description, section,
    why: "",
    trade,
    mode: fix.mode,
    unit: fix.unit,
    price: fix.price ? { cents: fix.price, confirm: false } : undefined,
    packs: fix.packs?.map((p) => ({ ...p })),
    flavors: fix.flavors,
    build: fix.build,
    more: fix.more,
    monthly: monthlyOn(b),
    about: plain(`${name}\n${description}`),
    saysUnit: true,
    saysQty: true,
    // está sob orçamento na tela porque ela quis
    sure: fix.mode === "quote",
    known,
  });
  const some = fix.packs?.some((p) => p.price != null);
  // jeito que o ramo não aceita (a pessoa mudou de ramo no meio): vale o que makeItem acertou
  const same = made.fix.mode === fix.mode && made.fix.unit === fix.unit;
  return {
    ...made,
    ...(same ? { fix, asks: made.asks.filter((a) => !answered(fix, a.key)).map((a) => (a.key.startsWith("pack:") && (some || a.key === packKey(50)) ? { ...a, required: false } : a)) } : {}),
    // o prazo e o tempo que ela já disse, no que o ramo tem
    minutes: isGoods(trade) ? null : b.minutes,
    leadDays: isGoods(trade) ? b.leadDays : null,
    ...(!isGoods(trade) && b.returnDays ? { returnDays: b.returnDays } : {}),
    ...(!isGoods(trade) && b.common ? { common: true } : {}),
  };
}

/* ------------------------------ o que o pedido mudou ------------------------------ */

/** tira, junta ou refaz: o que sumiu foi de propósito */
const TAKES = /\b(?:tir\w+|remov\w+|apag\w+|exclu\w+|delet\w+|junt\w+|separ\w+|divid\w+|troc\w+|substitu\w+|refa[zc]\w*|recome\w+|comec\w+|esquec\w+|sem|so|somente|apenas|menos|nao (?:faco|vendo|quero|tenho|trabalho)|num item|um item so|em vez|no lugar)\b/;
/** refaz a lista, ou fala de um grupo ("tira os doces"): não dá para saber quais saíram de propósito */
const BROAD = /\b(?:junt\w+|separ\w+|divid\w+|refa[zc]\w*|recome\w+|comec\w+|esquec\w+|so|somente|apenas|num item|um item so|em vez|no lugar|resto|outr[oa]s|doces|salgados|bebidas|comidas|lanches|roupas|servicos|massas|sobremesas|sem preco)\b/;
/** fala de todos os itens */
const ALL = /\b(?:tudo|todos|todas|cada|os itens|os produtos|os servicos|os precos|os nomes|as descricoes|descricao|as secoes|secao|ordem|primeiro|jeito)\b/;

export type Change = {
  /** o pedido fala deste item, ou de todos? */
  touches: (name: string) => boolean;
  /** pode ter tirado itens de propósito */
  takes: boolean;
  /** o pedido vale para mais do que os itens de que ele diz o nome */
  broad: boolean;
};
/** O último pedido livre. null = a rodada foi de respostas às perguntas: qualquer item pode mudar */
export function changeOf(talk: { turns: readonly { question: string; answer: string }[] }): Change | null {
  const last = talk.turns.at(-1);
  if (!last || last.question.trim() || !last.answer.trim()) return null;
  // vários pedidos seguidos numa rodada só não existem: a tela manda um por vez
  const text = plain(unshort(last.answer.normalize("NFC")));
  const words = new Set(stems(text));
  const all = ALL.test(text);
  return { touches: (name) => all || stems(name).some((w) => words.has(w)), takes: TAKES.test(text), broad: BROAD.test(text) };
}
