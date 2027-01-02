import { z } from "zod";
import { BLOCK_DAYS_AHEAD } from "@/lib/agenda-board";
import { priceOptions } from "@/lib/addons";
import { toMinutes } from "@/lib/booking";
import { pricedOptions } from "@/lib/build";
import { parseOptionGroups } from "@/lib/cart";
import { packUnits, readPacks } from "@/lib/charge-mode";
import { addDays, dayTitle, diffDays, rangeTitle, weekdayOf } from "@/lib/calendar-grid";
import { parseComboItems } from "@/lib/combo";
import { MAX_MONEY_CENTS, money } from "@/lib/format";
import { CLOSED_WEEK, neverOpens, type OpeningHours } from "@/lib/hours";
import { packName } from "@/lib/item-check/build";
import { plain } from "@/lib/item-check/suggest";
import { parseMeasure } from "@/lib/measure";
import { cleanPriceType, requiredExtra } from "@/lib/price-type";
import { cleanDuration, durationText } from "@/lib/service-questions";
import { cleanReturnDays } from "@/lib/service-product";
import { readMonthly } from "@/lib/monthly";
import { normalize } from "@/lib/utils";
import { glueSizes } from "../said";
import { FORBIDDEN, TO_MINORS, isMedicine } from "../words";
import type { Deed, DeedAsk, DeedItem, DeedLine, DeedOption, DeedPlace, MonthPack, PriceLock, Turns, UnitPack } from "./types";

/* ==========================================================================
   A conferência de uma ordem, sem banco. É a mesma para as regras, para a IA,
   para o toque numa pergunta e para o Desfazer: item da própria loja, valor de
   agora igual ao esperado, valor novo que o cadastro aceita. Regras puras.
   ========================================================================== */

export const DEED_KEEP = "Deixar como está";
export const MAX_DEEDS = 14;
/** "aumenta tudo 10%": só troca de preço, com a lista inteira vista antes do toque */
export const MAX_ALL = 150;
/** o mesmo limite do bloqueio da agenda (agenda-blocks.ts, que só roda no servidor) */
export const MAX_CLOSE_DAYS = 60;
/** os pacotes de meses do cadastro */
export const PACK_MONTHS: readonly number[] = [1, 3, 6, 12];
export const ITEMS_HREF = "/painel/produtos";
export const AGENDA_HREF = "/painel/agenda";
const LEN = { name: [2, 80], about: 800 } as const;

const CHANGED = "Isso mudou depois. Deixei como está.";
const GONE = "Esse item não está mais na sua loja.";

/* ------------------------------ o item como as ordens leem ------------------------------ */

type Row = {
  id: string; name: string; price: number; promoPrice: number | null; priceType: string; durationMin: number | null; returnDays: number | null; available: boolean; stock: number | null;
  options: unknown; measure: unknown; course: unknown; comboItems: unknown; build?: unknown; monthly?: unknown; section?: string | null;
};
/** O preço base não é o que o cliente vê (kg, pacote, tamanho, promoção): mudar por aqui mexeria em outra coisa */
function lockOf(p: Row): PriceLock | null {
  if (p.course != null) return "course";
  if (p.monthly != null) return "month";
  if (cleanPriceType(p.priceType) === "QUOTE") return "quote";
  if (parseMeasure(p.measure)) return "measure";
  const options = pricedOptions(p, priceOptions(p.options));
  if (options.some((g) => g.role) || requiredExtra(options) > 0 || (p.price === 0 && options.some((g) => g.choices.some((c) => c.price > 0)))) return "options";
  if (parseComboItems(p.comboItems).length) return "combo";
  return p.promoPrice != null ? "promo" : null;
}
/** O preço de cada duração, em ordem; undefined = não é por mês, ou falta algum preço */
function monthsOf(p: Row): MonthPack[] | undefined {
  const form = p.monthly == null ? null : readMonthly({ price: p.price, options: p.options, monthly: p.monthly });
  const list = Object.entries(form?.prices ?? {}).map(([m, price]) => ({ months: Number(m), price: price ?? 0 })).sort((a, b) => a.months - b.months);
  return list.length && list.every((m) => m.price > 0) ? list : undefined;
}
/** O preço de cada quantidade (unidade, dúzia, cento). Um preço só é a unidade. undefined = tem algo que esta lista não diz: medida, tempo, sabor, promoção, nome próprio, estoque */
function packsOf(p: Row, lock: PriceLock | null): UnitPack[] | undefined {
  if ((lock && lock !== "options") || cleanPriceType(p.priceType) !== "FIXED" || p.build != null || p.durationMin != null || p.stock != null || p.promoPrice != null) return undefined;
  if (!parseOptionGroups(p.options).some((g) => g.role)) return lock || p.price <= 0 ? undefined : [{ units: 1, price: p.price }];
  const form = readPacks(p);
  if (!form || form.flavor || !form.packs.every((q) => !q.minutes && q.price && packUnits(q) !== null && q.name === packName(packUnits(q)!))) return undefined;
  const list = form.packs.map((q) => ({ units: packUnits(q)!, price: q.price! })).sort((a, b) => a.units - b.units);
  return goodPacks(list) && list.length > 1 ? list : undefined;
}
export function deedItem(p: Row): DeedItem {
  const months = monthsOf(p);
  const lock = lockOf(p);
  const packs = packsOf(p, lock);
  return { id: p.id, name: p.name, price: p.price, priceType: cleanPriceType(p.priceType), minutes: p.durationMin, returnDays: p.returnDays, on: p.available, empty: p.stock === 0, section: p.section ?? null, lock, ...(months ? { months } : {}), ...(packs ? { packs } : {}) };
}

const WHY_LOCK: Record<PriceLock, string> = {
  promo: "Ele está em promoção. Mude o preço e a promoção juntos, na tela do item.",
  options: "O preço dele muda com a opção que o cliente escolhe. Mude cada um na tela do item.",
  measure: "Ele é cobrado por medida. Mude o preço na tela do item.",
  course: "Ele é cobrado por mês, com matrícula. Mude o valor na tela do item.",
  month: "Cada duração tem o seu preço. Mude cada um na tela do item.",
  combo: "É um combo. Mude o preço na tela dele, junto com os itens.",
  quote: "Ele está sob orçamento. Para ter preço, mude o jeito de cobrar na tela do item.",
};

/* ------------------------------ horário ------------------------------ */

const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export const isHe = (weekday: number) => weekday === 0 || weekday === 6;
export const weekdayName = (weekday: number) => WEEKDAY[weekday];
export const upper = (s: string) => s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1);
/** "8h", "13h30" */
export const clockText = (minutes: number) => `${Math.floor(minutes / 60)}h${minutes % 60 ? String(minutes % 60).padStart(2, "0") : ""}`;
export const minutesText = (minutes: number) => durationText(minutes).replace("≈ ", "");
export const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export const turnsOf = (hours: OpeningHours, weekday: number): Turns => hours[String(weekday)] ?? [];
export const turnsText = (turns: Turns) => (turns.length ? turns.map(([a, b]) => (a === b ? "24 horas" : `${clockText(toMinutes(a))} às ${clockText(toMinutes(b))}`)).join(" e ") : "Fechado");
/** O horário da semana com um dia trocado, no formato que a tela da loja grava (dia vazio some; todos vazios = fechada, ou sem horário com `blank`) */
export function withDay(hours: OpeningHours, weekday: number, turns: Turns, blank = false): OpeningHours {
  const next = Object.fromEntries(Object.entries({ ...hours, [weekday]: turns }).filter(([, t]) => (t as Turns).length)) as OpeningHours;
  return Object.keys(next).length || blank ? next : CLOSED_WEEK;
}
/** Tira um pedaço do dia: [08-12, 14-18] sem a tarde = [08-12] */
export function cutTurns(turns: Turns, start: number, end: number): Turns {
  const pieces = turns.flatMap(([a, b]): [number, number][] => {
    const from = a === b ? 0 : toMinutes(a);
    const to = a === b ? 1440 : toMinutes(b) <= from ? toMinutes(b) + 1440 : toMinutes(b);
    // o dia inteiro leva junto o fim da noite, que já é do dia seguinte
    const until = end === 1440 ? 2880 : end;
    if (to <= start || from >= until) return [[from, to]];
    return ([[from, start], [until, to]] as [number, number][]).filter(([x, y]) => y > x);
  });
  return pieces.map(([a, b]) => [hhmm(a), hhmm(b)]);
}
const validTurns = (turns: Turns) =>
  turns.length <= 3 &&
  turns.every(([a, b]) => /^([01]\d|2[0-3]):[0-5]\d$/.test(a) && /^([01]\d|2[0-3]):[0-5]\d$/.test(b)) &&
  (turns.length === 1 || turns.every(([a, b], i) => a !== b && (i === 0 || toMinutes(a) >= toMinutes(turns[i - 1][1])) && (i === turns.length - 1 || a < b)));
const sameTurns = (a: Turns, b: Turns) => JSON.stringify(a) === JSON.stringify(b);

export const realDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && addDays(v, 0) === v;
export const partText = (start: number, end: number) =>
  start === 0 && end === 1440 ? "" : start === 0 ? `até ${clockText(end)}` : end === 1440 ? `a partir das ${clockText(start)}` : `das ${clockText(start)} às ${clockText(end)}`;
export const spanTitle = (day: string, endDay: string) => (day === endDay ? dayTitle(day) : rangeTitle([day, endDay]));

/* ------------------------------ conferir ------------------------------ */

export type Checked = { ok: true; deed: Deed } | { ok: false; ask: DeedAsk } | { ok: false; already: string } | { ok: false; problem: string };
const no = (problem: string): Checked => ({ ok: false, problem });
const ready = (already: string): Checked => ({ ok: false, already });
const good = (deed: Deed): Checked => ({ ok: true, deed });
export const openItem = (i: DeedItem): DeedOption => ({ label: `Abrir ${i.name}`, href: `${ITEMS_HREF}/${i.id}` });
const isMoney = (n: number) => Number.isInteger(n) && n >= 0 && n <= MAX_MONEY_CENTS;
export const priceText = (cents: number) => (cents === 0 ? "grátis" : money(cents));
const shownPrice = (i: Pick<DeedItem, "price" | "priceType">) => (i.priceType === "QUOTE" ? "Sob orçamento" : `${i.priceType === "FROM" ? "a partir de " : ""}${priceText(i.price)}`);
/** O preço novo passa de 3 vezes o antigo ou cai a menos de um terço */
export const bigJump = (from: number, to: number) => from > 0 && (to > from * 3 || to * 3 < from);
export const BIG_JUMP = "A diferença é grande, por isso perguntei.";
const nameKey = (name: string) => normalize(glueSizes(name)) || name;

const MAX_PACKS = 8;
/** cada quantidade uma vez, com preço, e a maior nunca mais barata que a menor */
const goodPacks = (list: readonly UnitPack[]) => list.length > 0 && list.length <= MAX_PACKS && list.every((p, i) => Number.isInteger(p.units) && p.units >= 1 && p.units <= 10_000 && isMoney(p.price) && p.price > 0 && (!i || (p.units > list[i - 1].units && p.price >= list[i - 1].price)));
const NOT_PACKS = "Confira o preço de cada quantidade.";
export const packsText = (list: readonly UnitPack[]) => list.map((p) => `${packName(p.units).toLocaleLowerCase("pt-BR")} ${money(p.price)}`).join(" · ");
const goodMonths = (list: readonly MonthPack[]) => list.length > 0 && new Set(list.map((m) => m.months)).size === list.length && list.every((m) => PACK_MONTHS.includes(m.months) && isMoney(m.price) && m.price > 0);
/** "1 mês R$ 250,00 · 3 meses R$ 600,00" */
export const monthsText = (list: readonly MonthPack[]) => list.map((m) => `${m.months === 1 ? "1 mês" : `${m.months} meses`} ${money(m.price)}`).join(" · ");
const NOT_MONTHS = "O pacote pode ser de 1, 3, 6 ou 12 meses.";

/** Nome que a loja pode usar; null = pode */
export function nameProblem(name: string, place: Pick<DeedPlace, "pharmacy">): string | null {
  const n = plain(name);
  if (name.trim().length < LEN.name[0] || name.length > LEN.name[1]) return "O nome precisa ter de 2 a 80 letras.";
  if (FORBIDDEN.test(n) || TO_MINORS.test(n)) return "Esse nome não pode ser usado no Vitraa.";
  return isMedicine(n, place.pharmacy) ? "Remédio precisa da marca de receita. Use a tela do item." : null;
}

export function checkDeed(deed: Deed, place: DeedPlace): Checked {
  if ("id" in deed) {
    const item = place.items.find((i) => i.id === deed.id);
    return item ? checkItem(deed, item, place) : no(GONE);
  }
  switch (deed.kind) {
    case "add": {
      const bad = nameProblem(deed.name, place);
      if (bad) return no(bad);
      if (place.items.some((i) => nameKey(i.name) === nameKey(deed.name))) return no("Já existe um item com esse nome.");
      if (deed.priceType === "QUOTE" ? deed.price !== 0 || deed.months : !isMoney(deed.price) || deed.price === 0) return no("Falta o preço desse item.");
      if (deed.months && (deed.priceType !== "FIXED" || !place.serves || !goodMonths(deed.months))) return no(NOT_MONTHS);
      if ((deed.minutes != null && (!place.serves || !cleanDuration(deed.minutes))) || (deed.returnDays != null && (!place.serves || !cleanReturnDays(deed.returnDays)))) return no("Confira o tempo e o retorno desse item.");
      return good(deed);
    }
    case "close":
    case "open": {
      const { day, endDay, start, end } = deed;
      if (!realDay(day) || !realDay(endDay) || endDay < day || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 1440 || end <= start) return no("Confira o dia e o horário.");
      if (deed.kind === "open") return good(deed);
      if (!place.agenda) return no("Sua loja não usa agenda. No dia, pause os pedidos no Início.");
      if (endDay < place.today) return no("Esse dia já passou.");
      if (diffDays(day, endDay) + 1 > MAX_CLOSE_DAYS) return no(`Dá para fechar até ${MAX_CLOSE_DAYS} dias de uma vez.`);
      if (endDay > addDays(place.today, BLOCK_DAYS_AHEAD)) return no("Dá para fechar até 1 ano à frente.");
      const w = weekdayOf(day);
      if (day === endDay && Object.keys(place.hours).length) {
        const turns = turnsOf(place.hours, w);
        if (!turns.length) return ready(`${dayTitle(day)}: sua loja já está fechada.`);
        // quem fecha depois da meia-noite ainda atende de madrugada
        const night = turnsOf(place.hours, (w + 6) % 7).some(([a, b]) => b < a);
        if (!night && sameTurns(cutTurns(turns, start, end), turns)) return ready(`${dayTitle(day)}: sua loja já está fechada nesse horário.`);
      }
      return good(day < place.today ? { ...deed, day: place.today } : deed);
    }
    case "hours": {
      if (deed.weekday < 0 || deed.weekday > 6 || !Number.isInteger(deed.weekday)) return no("Confira o dia da semana.");
      if (!validTurns(deed.to)) return no("Confira o horário desse dia.");
      const now = turnsOf(place.hours, deed.weekday);
      const day = upper(weekdayName(deed.weekday));
      if (sameTurns(now, deed.to)) return ready(deed.to.length ? `${day} já está das ${turnsText(deed.to)}.` : `${day} já está ${isHe(deed.weekday) ? "fechado" : "fechada"}.`);
      if (!sameTurns(now, deed.from)) return no(CHANGED);
      if (place.timed && neverOpens(withDay(place.hours, deed.weekday, deed.to, deed.blank))) return no("Assim a loja ficaria sem nenhum horário para o cliente marcar.");
      return good(deed);
    }
    case "about":
      if (deed.to.length > LEN.about) return no("O texto ficou grande demais.");
      return place.about !== deed.from ? no(CHANGED) : good(deed);
  }
}

function checkItem(deed: Extract<Deed, { id: string }>, item: DeedItem, place: DeedPlace): Checked {
  switch (deed.kind) {
    case "price": {
      if (item.lock) return { ok: false, ask: { question: `O preço de ${item.name} se muda na tela dele.`, why: WHY_LOCK[item.lock], options: [openItem(item)] } };
      if (!isMoney(deed.to)) return no("Confira o preço.");
      if (deed.to === 0 && item.priceType === "FROM") return no(`${item.name} é a partir de um valor. Para ficar grátis, mude o jeito de cobrar na tela do item.`);
      if (deed.to === item.price) return ready(`${item.name} já custa ${priceText(item.price)}${item.on ? "." : ", mas está escondido."}`);
      if (deed.from !== item.price) return no(CHANGED);
      if (deed.sure || !bigJump(deed.from, deed.to)) return good(deed);
      // "2990" para quem custa 28,90 é 29,90 sem a vírgula
      const typed = deed.to % 100 === 0 && deed.to / 100 !== deed.from && !bigJump(deed.from, deed.to / 100) ? deed.to / 100 : null;
      return {
        ok: false,
        ask: {
          question: `${item.name} vai de ${priceText(deed.from)} para ${priceText(deed.to)}. É isso mesmo?`,
          why: BIG_JUMP,
          options: [...(typed ? [{ label: `Mudar para ${money(typed)}`, deeds: [{ ...deed, to: typed, sure: true as const }] }] : []), { label: deed.to === 0 ? "Deixar grátis" : `Mudar para ${money(deed.to)}`, deeds: [{ ...deed, sure: true }] }, { label: DEED_KEEP, deeds: [] }],
        },
      };
    }
    case "time":
      if (!place.serves || item.lock === "course" || (deed.to != null && !cleanDuration(deed.to))) return no("O tempo vai de 15 minutos a 8 horas, de 15 em 15.");
      if (deed.to === item.minutes) return ready(deed.to == null ? `${item.name} já está sem tempo.` : `${item.name} já dura ${minutesText(deed.to)}.`);
      return deed.from !== item.minutes ? no(CHANGED) : good(deed);
    case "return":
      if (!place.serves || item.lock === "course" || (deed.to != null && !cleanReturnDays(deed.to))) return no("O retorno pode ser em 15, 20, 30, 45, 60 ou 90 dias.");
      if (deed.to === item.returnDays) return ready(deed.to == null ? `${item.name} já está sem retorno.` : `${item.name} já tem retorno em ${deed.to} dias.`);
      return deed.from !== item.returnDays ? no(CHANGED) : good(deed);
    case "name": {
      const bad = nameProblem(deed.to, place);
      if (bad) return no(bad);
      if (deed.to === item.name) return ready(`${item.name} já tem esse nome.`);
      if (deed.from !== item.name) return no(CHANGED);
      return place.items.some((i) => i.id !== item.id && nameKey(i.name) === nameKey(deed.to)) ? no("Já existe um item com esse nome.") : good(deed);
    }
    case "months":
      if (!goodMonths(deed.to)) return no(NOT_MONTHS);
      if (JSON.stringify(deed.to) === JSON.stringify(item.months)) return ready(`${item.name} já está com esses preços.`);
      return JSON.stringify(deed.from) === JSON.stringify(item.months) ? good(deed) : no(CHANGED);
    case "packs":
      if (!item.packs) return no(NOT_PACKS);
      if (!goodPacks(deed.to)) return no(NOT_PACKS);
      if (JSON.stringify(deed.to) === JSON.stringify(item.packs)) return ready(`${item.name} já está com esses preços.`);
      return JSON.stringify(deed.from) === JSON.stringify(item.packs) ? good(deed) : no(CHANGED);
    case "show":
      if (deed.to === item.on) return ready(`${item.name} já está ${item.on ? "à mostra" : "escondido"}.`);
      if (deed.from !== item.on) return no(CHANGED);
      if (deed.to && item.empty) return { ok: false, ask: { question: `${item.name} está com o estoque zerado.`, why: "Diga quantos tem para ele voltar à venda.", options: [openItem(item)] } };
      return good(deed);
  }
}

/** A loja depois da ordem: a próxima da mesma frase já conta com ela */
export function applyDeed(place: DeedPlace, deed: Deed, id = ""): DeedPlace {
  const change = (key: string, patch: Partial<DeedItem>) => ({ ...place, items: place.items.map((i) => (i.id === key ? { ...i, ...patch } : i)) });
  switch (deed.kind) {
    case "price": return change(deed.id, { price: deed.to });
    case "time": return change(deed.id, { minutes: deed.to });
    case "return": return change(deed.id, { returnDays: deed.to });
    case "name": return change(deed.id, { name: deed.to });
    case "show": return change(deed.id, { on: deed.to });
    case "months": return change(deed.id, { months: deed.to, price: Math.min(...deed.to.map((m) => m.price)) });
    case "packs": return change(deed.id, { packs: deed.to, price: Math.min(...deed.to.map((p) => p.price)), lock: deed.to.length > 1 || deed.to[0].units > 1 ? "options" : null });
    case "add": return { ...place, items: [...place.items, { id, name: deed.name, price: deed.price, priceType: deed.priceType, minutes: deed.minutes, returnDays: deed.returnDays, on: true, empty: false, lock: deed.months ? "month" : deed.priceType === "QUOTE" ? "quote" : null, ...(deed.months ? { months: deed.months } : {}) }] };
    case "hours": return { ...place, hours: withDay(place.hours, deed.weekday, deed.to, deed.blank) };
    case "about": return { ...place, about: deed.to };
    default: return place;
  }
}

/** A ordem contrária. `made`: o id do que acabou de nascer (item ou bloqueio). `before`: a loja antes da ordem. null = é ela mesma um desfazer */
export function undoOf(deed: Deed, made: string | null, before?: Pick<DeedPlace, "hours">): Deed | null {
  switch (deed.kind) {
    case "price": return { kind: "price", id: deed.id, from: deed.to, to: deed.from, sure: true };
    case "time": case "return": return { kind: deed.kind, id: deed.id, from: deed.to, to: deed.from };
    case "name": return { kind: "name", id: deed.id, from: deed.to, to: deed.from };
    case "show": return { kind: "show", id: deed.id, from: deed.to, to: deed.from };
    case "months": return { kind: "months", id: deed.id, from: deed.to, to: deed.from };
    case "packs": return { kind: "packs", id: deed.id, from: deed.to, to: deed.from };
    case "hours": return { kind: "hours", weekday: deed.weekday, from: deed.to, to: deed.from, ...(before && !Object.keys(before.hours).length ? { blank: true as const } : {}) };
    case "about": return { kind: "about", from: deed.to, to: deed.from };
    // nada é apagado: o item que acabou de entrar fica escondido
    case "add": return made ? { kind: "show", id: made, from: true, to: false, born: true } : null;
    case "close": return made ? { kind: "open", block: made, day: deed.day, endDay: deed.endDay, start: deed.start, end: deed.end } : null;
    case "open": return null;
  }
}

const daysText = (n: number | null) => (n == null ? "Sem retorno" : `${n} dias`);
/** A linha do cartão. `place` é a loja antes da ordem */
export function lineOf(deed: Deed, place: DeedPlace): DeedLine {
  const item = "id" in deed ? place.items.find((i) => i.id === deed.id) : undefined;
  const title = item?.name ?? "";
  switch (deed.kind) {
    case "price": return { title, what: "Preço", before: shownPrice({ price: deed.from, priceType: item?.priceType ?? "FIXED" }), after: shownPrice({ price: deed.to, priceType: item?.priceType ?? "FIXED" }) };
    case "time": return { title, what: "Tempo", before: deed.from == null ? "Sem tempo" : minutesText(deed.from), after: deed.to == null ? "Sem tempo" : minutesText(deed.to) };
    case "return": return { title, what: "Retorno", before: daysText(deed.from), after: daysText(deed.to) };
    case "name": return { title: "Nome do item", what: "Nome", before: deed.from, after: deed.to };
    case "months": return { title, what: "Preços", before: monthsText(deed.from), after: monthsText(deed.to) };
    case "packs": return { title, what: "Preços", before: packsText(deed.from), after: packsText(deed.to) };
    case "show":
      if (deed.born) return { title, what: "Item novo", before: null, after: "Escondi o item", note: "Não apaguei: o cliente não vê, e você pode mostrar de novo." };
      return { title, what: "Na loja", before: deed.from ? "À mostra" : "Escondido", after: deed.to ? "À mostra" : "Escondido", ...(deed.erase ? { note: "Eu não apago nada. O item ficou escondido: o cliente não vê, e você pode mostrar de novo." } : {}) };
    case "add": {
      const price = deed.months ? monthsText(deed.months) : shownPrice(deed);
      return { title: deed.name, what: "Item novo", before: null, after: [price, deed.minutes && minutesText(deed.minutes), deed.returnDays && `volta em ${deed.returnDays} dias`].filter(Boolean).join(" · ") };
    }
    case "close": case "open": {
      const part = partText(deed.start, deed.end);
      const [was, now] = deed.kind === "close" ? ["Aberto", "Fechado"] : ["Fechado", "Aberto"];
      return { title: spanTitle(deed.day, deed.endDay), what: "Agenda", before: was, after: part ? `${now} ${part}` : now };
    }
    case "hours": return { title: upper(weekdayName(deed.weekday)), what: "Horário da semana", before: turnsText(deed.from), after: turnsText(deed.to) };
    case "about": return { title: "Texto da loja", what: "Texto", before: deed.to && deed.from ? deed.from : null, after: deed.to || "Voltou a ficar vazio" };
  }
}

/* ------------------------------ o que chega de fora ------------------------------ */

const id = z.string().min(1).max(40);
const cents = z.number().int().min(0).max(MAX_MONEY_CENTS);
const minute = z.number().int().min(0).max(1440);
const count = z.number().int().min(1).max(480).nullable();
const date = z.string().refine(realDay);
const turns = z.array(z.tuple([z.string().max(5), z.string().max(5)])).max(3);
const sure = z.literal(true).optional();
const packs = z.array(z.object({ months: z.number().int(), price: cents })).max(4);
const units = z.array(z.object({ units: z.number().int(), price: cents })).max(MAX_PACKS);
const span = { day: date, endDay: date, start: minute, end: minute };
const schema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("price"), id, from: cents, to: cents, sure }),
  z.object({ kind: z.literal("time"), id, from: count, to: count }),
  z.object({ kind: z.literal("return"), id, from: count, to: count }),
  z.object({ kind: z.literal("name"), id, from: z.string().max(200), to: z.string().trim().max(80) }),
  z.object({ kind: z.literal("show"), id, from: z.boolean(), to: z.boolean(), erase: sure, born: sure }),
  z.object({ kind: z.literal("months"), id, from: packs, to: packs }),
  z.object({ kind: z.literal("packs"), id, from: units, to: units }),
  z.object({ kind: z.literal("add"), name: z.string().trim().max(80), price: cents, priceType: z.enum(["FIXED", "FROM", "QUOTE"]), minutes: count, returnDays: count, months: packs.nullable() }),
  z.object({ kind: z.literal("close"), ...span, sure }),
  z.object({ kind: z.literal("open"), block: id, ...span }),
  z.object({ kind: z.literal("hours"), weekday: z.number().int().min(0).max(6), from: turns, to: turns, sure, blank: z.literal(true).optional() }),
  z.object({ kind: z.literal("about"), from: z.string().max(5000), to: z.string().max(800) }),
]);
/** O que o navegador mandou, no formato certo. null = não é uma lista de ordens */
export function parseDeeds(raw: unknown): Deed[] | null {
  const p = z.array(schema).min(1).max(MAX_ALL).safeParse(raw);
  if (!p.success) return null;
  // lista comprida: um preço por item, já visto pela pessoa
  const seen = new Set(p.data.flatMap((d) => (d.kind === "price" && d.sure ? [d.id] : [])));
  return p.data.length <= MAX_DEEDS || seen.size === p.data.length ? p.data : null;
}
