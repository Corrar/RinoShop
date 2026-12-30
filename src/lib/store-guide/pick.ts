import { isGoods } from "@/components/painel/charge/form";
import { MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, MAX_PACK_UNITS } from "@/lib/cart";
import { parseBuild } from "@/lib/build";
import { CHARGE_MODES, type ChargeTrade } from "@/lib/charge-mode";
import { MAX_MONEY_CENTS } from "@/lib/format";
import { completeFix, fixProduct, isMoreAsk, moreKey, optionAsks, optionKeys, optionsPriced, packKey, type FixData, type FixRow, type ItemAnswers, type ItemAsk, type ItemFix, type MoreGroup } from "@/lib/item-check/types";
import { LEAD_DAYS_MAX } from "@/lib/made-to-order";
import { buildMonthly, cleanMonths, parseMonthly, type Monthly } from "@/lib/monthly";
import { MEASURE_UNITS } from "@/lib/measure";
import { SECTION_MAX } from "@/lib/menu-order";
import { PRODUCT_DESCRIPTION_MAX, cleanMultiline } from "@/lib/multiline";
import { cleanReturnDays } from "@/lib/service-product";
import { cleanDuration } from "@/lib/service-questions";
import { plain } from "@/lib/item-check/suggest";
import { moreAsks } from "./builds";
import { monthlyOn } from "./months";
import type { GuidePick } from "./types";
import { MEDICINE_NAME, isMedicine } from "./words";

/* ==========================================================================
   Do item marcado na tela ao produto. O que vem do navegador é lido campo a
   campo: formato estranho = null. O que falta preencher vira erro do campo.
   ========================================================================== */

const MAX_PACKS = 12;
const MAX_NAME = 80;
/** folga de sobra para uma lista de 20 sabores digitada */
const MAX_TYPED = 1_500;

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
/** letra de controle e metade de emoji (texto cortado no limite) saem: a metade derruba a gravação inteira no banco */
const line = (s: string) => s.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, " ").replace(/\s+/g, " ").trim();
const fold = (s: string) => s.toLocaleLowerCase("pt-BR");
/** nome curto, sem quebra de linha; null = vazio, comprido ou não é texto */
const short = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? line(v) : "";
  return s && s.length <= max ? s : null;
};
const between = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const isPrice = (v: unknown): v is number => between(v, 1, MAX_MONEY_CENTS);

/** Uma lista em que cada peça precisa servir e nenhuma repete; null = alguma não serve */
function every<T>(v: unknown, max: number, read: (x: Raw) => T | null, key: (x: T) => unknown): T[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const out: T[] = [];
  for (const x of v) {
    const item = isRaw(x) ? read(x) : null;
    if (item === null) return null;
    out.push(item);
  }
  return new Set(out.map(key)).size === out.length ? out : null;
}

/** também confere a sugestão que volta da tela (before.ts) */
export function readFix(raw: unknown, trade: ChargeTrade): ItemFix | null {
  if (!isRaw(raw)) return null;
  const mode = CHARGE_MODES.find((m) => m === raw.mode);
  if (!mode) return null;
  const fix: ItemFix = { mode };
  if (raw.price !== undefined && mode !== "qty") {
    if (!isPrice(raw.price)) return null;
    fix.price = raw.price;
  }
  if (mode === "measure") {
    const unit = MEASURE_UNITS.find((u) => u === raw.unit);
    // hora e diária são de quem presta serviço, como no cadastro
    if (!unit || (isGoods(trade) && (unit === "hora" || unit === "diaria"))) return null;
    fix.unit = unit;
  }
  if (mode === "qty") {
    const packs = every(
      raw.packs,
      MAX_PACKS,
      (p) => {
        const name = short(p.name, 60);
        return name && between(p.units, 1, MAX_PACK_UNITS) && (p.price === undefined || isPrice(p.price)) ? { name, units: p.units, ...(p.price !== undefined ? { price: p.price as number } : {}) } : null;
      },
      (p) => p.units,
    );
    if (!packs?.length) return null;
    fix.packs = packs;
  }
  if (raw.flavors !== undefined && mode !== "quote") {
    if (!isRaw(raw.flavors)) return null;
    const title = short(raw.flavors.title, 40);
    const items = every(
      raw.flavors.items,
      MAX_OPTION_CHOICES,
      (i) => {
        const name = short(i.name, 60);
        return name && (i.price === undefined || isPrice(i.price)) ? { name, ...(i.price !== undefined ? { price: i.price as number } : {}) } : null;
      },
      (i) => fold(i.name),
    );
    if (!title || !items || !between(raw.flavors.max, 1, MAX_OPTION_CHOICES)) return null;
    // preço por escolha só no preço fixo e no "a partir de", e só quando todas têm
    const can = (mode === "fixed" || mode === "from") && items.length > 0;
    const priced = can && items.every((i) => i.price != null);
    // falta o preço de alguma: o das outras espera junto
    const each = can && !priced && raw.flavors.each === true;
    fix.flavors = { title, items: priced || each ? items : items.map(({ name }) => ({ name })), max: priced || each ? 1 : raw.flavors.max, ...(each ? { each } : {}) };
  }
  // null = item comum; nos outros jeitos de cobrar não há o que montar
  if (raw.build != null && (mode === "fixed" || mode === "from")) {
    const build = parseBuild(raw.build);
    if (!build) return null;
    fix.build = build;
    if (raw.more !== undefined) {
      const more = every(
        raw.more,
        MAX_OPTION_GROUPS - 1,
        (g): MoreGroup | null => {
          const title = short(g.title, 40);
          const items = every(
            g.items,
            MAX_OPTION_CHOICES,
            (i) => {
              const name = short(i.name, 60);
              return name && (i.price === undefined || i.price === 0 || isPrice(i.price)) ? { name, ...(g.paid === true && i.price !== undefined ? { price: i.price as number } : {}) } : null;
            },
            (i) => fold(i.name),
          );
          // adicional pago com um nome sem preço: a tela pergunta a lista de novo, para nada sair de graça
          const ready = items && (g.paid !== true || items.every((i) => i.price != null)) ? items : [];
          return title && items && between(g.max, 1, MAX_OPTION_CHOICES) ? { title, items: ready, max: g.max, ...(g.paid === true ? { paid: true as const } : {}) } : null;
        },
        (g) => fold(g.title),
      );
      if (!more) return null;
      if (more.length) fix.more = more;
    }
  }
  return fix;
}

const PRICE_ASK: ItemAsk = { key: "price", label: "Qual é o preço?", kind: "money", required: true };
const NAMES_ASK: ItemAsk = { key: "flavors", label: "Quais são as opções?", kind: "names", required: true };

/** O que este conserto precisa para funcionar: não depende do que a tela perguntou */
function needed(fix: ItemFix, asks: readonly ItemAsk[]): ItemAsk[] {
  const each = Boolean(fix.flavors?.each);
  const sent = (key: string) => asks.find((a) => a.key === key);
  const must = [
    ...(fix.mode !== "qty" && fix.mode !== "quote" && fix.price == null && !each && !optionsPriced(fix) ? [PRICE_ASK] : []),
    ...(each ? optionAsks(fix).filter((a) => a.value == null) : []),
    ...(fix.flavors && !fix.flavors.items.length ? [NAMES_ASK] : []),
    ...moreAsks(fix),
    // quantidade que a tela disse que pode ficar em branco pode mesmo: sem preço, ela não entra
    ...(fix.packs ?? []).filter((p) => p.price == null && !sent(packKey(p.units))).map((p): ItemAsk => ({ key: packKey(p.units), label: "Qual é o preço?", kind: "money", required: true })),
  ];
  const keys = new Set(must.map((a) => a.key));
  return [...asks.filter((a) => !keys.has(a.key)), ...must.map((a) => ({ ...(sent(a.key) ?? a), required: true }))];
}

export function readPick(raw: unknown, trade: ChargeTrade): GuidePick | null {
  if (!isRaw(raw)) return null;
  const fix = readFix(raw.fix, trade);
  if (!fix || typeof raw.name !== "string" || raw.name.length > 400) return null;
  const [description, section] = [raw.description ?? "", raw.section ?? ""];
  if (typeof description !== "string" || typeof section !== "string") return null;
  const text = cleanMultiline(description.replace(/[^\P{Cc}\n]|\p{Cf}|\p{Cs}/gu, " "));
  if (text.length > PRODUCT_DESCRIPTION_MAX || line(section).length > SECTION_MAX) return null;

  const keys = new Map<string, ItemAsk["kind"]>([...(fix.mode === "qty" ? [] : [["price", "money"] as const]), ...(fix.flavors ? [["flavors", "names"] as const] : []), ...(fix.flavors?.each ? optionKeys(fix).map((k) => [k, "money"] as const) : []), ...(fix.packs ?? []).map((p) => [packKey(p.units), "money"] as const), ...(fix.more ?? []).map((_, n) => [moreKey(n), "names"] as const)]);
  const asks = every(
    raw.asks ?? [],
    MAX_PACKS + 2 + MAX_OPTION_CHOICES + MAX_OPTION_GROUPS,
    (a): ItemAsk | null => {
      const kind = typeof a.key === "string" ? keys.get(a.key) : undefined;
      if (!kind || a.kind !== kind || (a.value !== undefined && !isPrice(a.value))) return null;
      return { key: a.key as string, label: short(a.label, 200) ?? "Qual é o preço?", kind, ...(a.value !== undefined ? { value: a.value as number } : {}), required: a.required !== false };
    },
    (a) => a.key,
  );
  // por mês é de serviço, e só com as durações que existem
  const monthly = raw.monthly == null ? null : parseMonthly(raw.monthly);
  if (raw.monthly != null && (!monthly || isGoods(trade) || !monthlyOn({ fix, monthly }))) return null;
  const back = typeof raw.returnDays === "number" ? cleanReturnDays(raw.returnDays) : null;
  const typed = raw.answers ?? {};
  if (!asks || !isRaw(typed)) return null;
  const answers: ItemAnswers = {};
  for (const { key } of asks) {
    if (!Object.hasOwn(typed, key)) continue;
    const v = typed[key];
    if (typeof v !== "string" || v.length > MAX_TYPED) return null;
    answers[key] = v;
  }
  return {
    name: line(raw.name),
    description: text,
    section: line(section),
    fix,
    asks,
    answers,
    // o que passa do limite fica em branco: não vale travar o item por isto
    minutes: typeof raw.minutes === "number" ? cleanDuration(raw.minutes) : null,
    leadDays: between(raw.leadDays, 1, LEAD_DAYS_MAX) ? raw.leadDays : null,
    ...(back ? { returnDays: back } : {}),
    ...(monthly ? { monthly } : {}),
  };
}

/** "Ninho, Morango e Uva": o "e" separa só a última, e só se nenhuma outra usa "e" ("Queijo e presunto") */
function lastAnd(text: string): string {
  const cut = Math.max(text.lastIndexOf(","), text.lastIndexOf(";"), text.lastIndexOf("\n")) + 1;
  return /\se\s/i.test(text.slice(0, cut)) ? text : text.slice(0, cut) + text.slice(cut).replace(/\s+e\s+/gi, ", ");
}

/** O produto novo, ainda sem nada: o conserto preenche */
const EMPTY = { price: 0, priceType: "FIXED", promoPrice: null, measure: null, options: [], questions: [], serves: null, stock: null };

export type PickedProduct = FixData & { name: string; description: string; section: string; durationMin: number | null; leadTimeDays: number | null; returnDays: number | null; /** por mês; null = item comum */ monthly: Monthly | null };

/** `pharmacy`: na farmácia, só entra o que com certeza não é remédio */
export function pickProduct(pick: GuidePick, trade: ChargeTrade, { pharmacy = false }: { pharmacy?: boolean } = {}): { ok: true; data: PickedProduct } | { ok: false; errors: Record<string, string> } {
  const { name, description, section, fix } = pick;
  const errors: Record<string, string> = {};
  if (name.length < 2) errors.name = "Dê um nome para este item.";
  else if (name.length > MAX_NAME) errors.name = `Use no máximo ${MAX_NAME} letras.`;
  else if (isMedicine(plain(name), pharmacy)) errors.name = MEDICINE_NAME;
  const answers = Object.fromEntries(Object.entries(pick.answers).map(([k, v]) => [k, k === "flavors" || isMoreAsk({ key: k }) ? lastAnd(v) : v]));
  const done = completeFix(fix, needed(fix, pick.asks), answers);
  if (!done.ok) Object.assign(errors, done.errors);
  if (!done.ok || errors.name) return { ok: false, errors };

  // o corte dos nomes digitados pode parar no meio de um emoji; remédio na lista de escolha também não entra
  const ready: ItemFix = done.fix.flavors ? { ...done.fix, flavors: { ...done.fix.flavors, items: done.fix.flavors.items.map((i) => ({ ...i, name: line(i.name) })).filter((i) => i.name) } } : done.fix;
  if (ready.more) ready.more = ready.more.map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, name: line(i.name) })).filter((i) => i.name) }));
  if ([...(ready.flavors?.items ?? []), ...(ready.more ?? []).flatMap((g) => g.items)].some((i) => isMedicine(plain(i.name)))) return { ok: false, errors: { name: MEDICINE_NAME } };

  const goods = isGoods(trade);
  if (pick.monthly) {
    // o preço de cada duração vai para o mesmo formato do cadastro; a que ficou em branco não entra
    const prices = Object.fromEntries((ready.packs ?? []).flatMap((p) => (p.price != null && cleanMonths(p.units) ? [[p.units, p.price]] : [])));
    const month = buildMonthly({ prices, visits: pick.monthly.visits, rest: [] });
    if (!month) return { ok: false, errors: { [packKey(fix.packs![0].units)]: "Coloque o preço de pelo menos uma duração." } };
    return { ok: true, data: { priceType: "FIXED", promoPrice: null, measure: null, questions: [], serves: null, stock: null, build: null, ...month, name, description, section, durationMin: pick.minutes, leadTimeDays: null, returnDays: pick.returnDays ?? null } };
  }
  const row: FixRow = { ...EMPTY, name, description, leadTimeDays: goods ? pick.leadDays : null };
  const made = fixProduct(row, ready, trade);
  if (!made.ok) return { ok: false, errors: { [fix.packs?.length ? packKey(fix.packs[0].units) : "price"]: made.message } };
  // por hora ou diária, o tempo é o que o cliente pede
  const byTime = made.data.measure?.unit === "hora" || made.data.measure?.unit === "diaria";
  return { ok: true, data: { ...made.data, monthly: null, name, description, section, durationMin: goods || byTime ? null : pick.minutes, returnDays: goods ? null : (pick.returnDays ?? null) } };
}
