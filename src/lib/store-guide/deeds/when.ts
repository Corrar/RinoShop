import { addDays, diffDays, shiftMonth, weekOf, weekdayOf } from "@/lib/calendar-grid";
import { realDay } from "./check";

/* ==========================================================================
   Dia e hora como se escreve: "dia 5", "de 10 a 20 de janeiro", "sexta que vem
   à tarde", "das 8 às 12 e das 14 às 18". O texto chega sem acento e com "pra"
   já virado em "para". Regras puras.
   ========================================================================== */

const MONTHS = ["jan(?:eiro)?", "fev(?:ereiro)?", "mar(?:co)?", "abr(?:il)?", "mai(?:o)?", "jun(?:ho)?", "jul(?:ho)?", "ago(?:sto)?", "set(?:embro)?", "out(?:ubro)?", "nov(?:embro)?", "dez(?:embro)?"];
const MONTH = MONTHS.join("|");
const DAY_OF = String.raw`(\d{1,2})(?!\d|:| ?h\b| ?horas?\b| ?(?:min|reais|%))(?: ?\/ ?(\d{1,2})(?:\/(\d{2,4}))?| (?:de |do )?(${MONTH})\b(?: de (\d{4}))?)?`;
const WD = ["domingos?", "segundas?(?:-feiras?| feiras?)?", "tercas?(?:-feiras?| feiras?)?", "quartas?(?:-feiras?| feiras?)?", "quintas?(?:-feiras?| feiras?)?", "sextas?(?:-feiras?| feiras?)?", "sabados?"];
const ANY_WD = WD.join("|");
const wdOf = (w: string) => WD.findIndex((re) => new RegExp(`^(?:${re})$`).test(w));
const FEASTS: readonly (readonly [RegExp, number, number])[] = [
  [/\bvespera de natal\b/, 12, 24], [/\bnatal\b/, 12, 25], [/\bvespera de ano novo\b|\breveillon\b/, 12, 31], [/\bano novo\b/, 1, 1], [/\btiradentes\b/, 4, 21], [/\bdia do trabalho\b/, 5, 1],
];

export type Span = { day: string; endDay: string };
export type When =
  | { kind: "dates"; spans: Span[] }
  /** scope: "one" = este que vem, com o dia em `day`; "all" = toda semana; "?" = não disse. `range`: "segunda a sexta" */
  | { kind: "week"; days: number[]; scope: "one" | "all" | "?"; day: string; range?: true }
  /** disse um dia que não existe ou não deu para saber qual */
  | { kind: "bad" };
/**
 * O pedaço do dia, em minutos. `turns`: disse começo e fim. Sem nada = o dia inteiro. `loose`: "às 8", sem dizer se é da
 * manhã. `at`: "às 14h", que pode ser só aquela hora
 */
export type Clock = { turns: [number, number][]; from: number | null; until: number | null; period: "manha" | "tarde" | "noite" | null; loose?: true; at?: true };

/* ------------------------------ horas ------------------------------ */

const HOUR = String.raw`(?:\d{1,2}(?:(?::| ?h ?)[0-5]\d)?(?: ?(?:h|hs|hrs?|horas?)\b)?|meio[- ]dia|meia[- ]noite)`;
const NOON = String.raw`(?: (?:da|de|a) (manha|tarde|noite)\b)?`;
const RANGE = new RegExp(String.raw`(?:\b(?:das?|de|entre|entre as|para|=|as) )?(?<!\bdias? )(?<![\d/])\b(${HOUR})${NOON} ?(?:as|a|ate|ate as|ao|ate o|e as|-) ?(${HOUR})${NOON}(?!\d| ?(?:de (?:${MONTH})|\/|reais|minutos|dias|%))`, "g");
const FROM = new RegExp(String.raw`\b(?:a partir d[aeo]s?|depois d[aeo]s?|apos as?|as|ao) (${HOUR})${NOON}|(?<=(?:SHUT|OPEN).*)\b(meio[- ]dia)\b`);
const UNTIL = new RegExp(String.raw`\b(?:ate(?: as| o| a)?|antes d[aeo]s?) (${HOUR})${NOON}(?!\d| ?(?:de (?:${MONTH})|\/))`);
const PERIOD = /\b(?:de|a|na|pela|no periodo da|so de|so a|toda) (manha|tarde|noite)\b|\b(manha|tarde|noite)\b(?= toda| inteira|$)/;

function hourOf(text: string, half = ""): number | null {
  if (/^meio/.test(text)) return 720;
  if (/^meia/.test(text)) return 1440;
  const m = /^(\d{1,2})(?:(?::| ?h ?)([0-5]\d))?/.exec(text)!;
  const h = Number(m[1]) + ((half === "tarde" || half === "noite") && Number(m[1]) < 12 ? 12 : 0);
  return h > 24 ? null : h * 60 + Number(m[2] ?? 0);
}

/** "5", "5h30": pode ser da manhã ou da tarde. "05:00", "17" e "meio-dia" não */
const loosely = (text: string, half?: string) => !half && /^[1-9](?!\d)|^1[01](?!\d)/.test(text);
/** "das 8 às 5" é até as 17h; "das 2 às 6" é de tarde; "das 18 às 2" vira a noite mesmo */
function asSaid(start: number, end: number, looseStart: boolean, looseEnd: boolean): [number, number] {
  if (looseStart && start < 300) {
    if (looseEnd && end > start) return [start + 720, end + 720];
    if (start + 720 < end) return [start + 720, end];
  }
  return looseEnd && end <= start && end + 720 > start && !(start >= 1020 && end <= 300) ? [start, end + 720] : [start, end];
}

/** Lê as horas e devolve o texto sem elas, para o que sobrar de número ser dia. `loose`: "de 8 a 12" sem "às" também é hora */
export function readClock(t: string, loose = false): { clock: Clock; rest: string } {
  const clock: Clock = { turns: [], from: null, until: null, period: null };
  let rest = t.replace(RANGE, (all: string, a: string, halfA: string | undefined, b: string, halfB: string | undefined) => {
    // "de 10 a 20" e "dia 5 a 7" são dias; hora tem "às", "h", ":" ou "meio-dia"
    if (!loose && !/\b(?:das|as)\b|\dh|\d ?h|:|meio|meia|horas?/.test(all)) return all;
    const end = hourOf(b, halfB);
    const start = hourOf(a, halfA ?? (halfB && Number(/^\d+/.exec(a)?.[0] ?? 12) < Number(/^\d+/.exec(b)?.[0] ?? 0) ? halfB : ""));
    if (start == null || end == null) return all;
    clock.turns.push(asSaid(start, end, loosely(a, halfA), loosely(b, halfB)));
    return " ";
  });
  const one = (re: RegExp, key: "from" | "until") => {
    const m = re.exec(rest);
    const at = m && hourOf(m[1] ?? m[3], m[2]);
    if (at == null || clock.turns.length) return;
    // ninguém fecha às 5 da manhã nem abre às 2: é da tarde
    const loose = m![1] != null && loosely(m![1], m![2]);
    const late = loose && at < ((key === "from") === /\bSHUT\b/.test(t) ? 480 : 300);
    clock[key] = late ? at + 720 : at;
    if (loose && !late) clock.loose = true;
    if (key === "from" && /^(?:as|ao) /.test(m![0])) clock.at = true;
    rest = rest.replace(m![0], " ");
  };
  one(UNTIL, "until");
  one(FROM, "from");
  if (!clock.turns.length && clock.from == null && clock.until == null) {
    const m = PERIOD.exec(rest);
    if (m) {
      clock.period = (m[1] ?? m[2]) as Clock["period"];
      rest = rest.replace(m[0], " ");
    }
  }
  return { clock, rest: rest.replace(/ +/g, " ").trim() };
}

/* ------------------------------ dias ------------------------------ */

type Said = { d: number; m: number | null; y: number | null };
const said = (d: string, m?: string, y?: string, word?: string, y2?: string): Said => ({
  d: Number(d),
  m: m ? Number(m) : word ? MONTHS.findIndex((re) => new RegExp(`^(?:${re})$`).test(word)) + 1 : null,
  y: y || y2 ? Number((y ?? y2)!.length === 2 ? `20${y ?? y2}` : (y ?? y2)) : null,
});
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
/** O próximo dia que serve, de `after` em diante. null = não existe ("31 de fevereiro") */
function dateOf({ d, m, y }: Said, after: string): string | null {
  const [year, month, day] = after.split("-").map(Number);
  if (m) {
    const at = iso(y ?? year, m, d);
    if (!realDay(at)) return null;
    return y || at >= after ? at : iso(year + 1, m, d);
  }
  const start = `${after.slice(0, 8)}01`;
  const base = d >= day ? start : shiftMonth(start, 1);
  const [yy, mm] = d >= day ? [year, month] : base.split("-").map(Number);
  const at = iso(yy, mm, d);
  // "dia 31" num mês de 30: o mês seguinte tem
  return realDay(at) ? at : d >= 1 && d <= 31 ? iso(...(shiftMonth(`${iso(yy, mm, 1)}`, 1).split("-").slice(0, 2).map(Number) as [number, number]), d) : null;
}

/** "dia 29/12", dito no dia 30: passou agora há pouco, e não é o do ano que vem */
const gone = (s: Said, day: string, today: string) => s.m != null && s.y == null && diffDays(today, day) > 334;

const SPAN = new RegExp(String.raw`\b(?:(?:de|do|entre(?: o)?|d[oe]s?) )?(?:dia )?${DAY_OF} (?:a|ao|ate|ate o) (?:o )?(?:dia )?${DAY_OF}`);
const LIST = new RegExp(String.raw`(?:\bdias? |(?<![\d/]))${DAY_OF}(?:(?:, ?| e |, e )(?:o )?(?:dia )?${DAY_OF})*`, "g");
const LONE = new RegExp(String.raw`(?<![\d/])${DAY_OF}`, "g");

function datesIn(t: string, today: string): Span[] | "bad" | null {
  const month = /\b(?:do|no|de) (?:mes que vem|proximo mes)\b/.test(t) ? Number(shiftMonth(`${today.slice(0, 8)}01`, 1).slice(5, 7)) : null;
  const withMonth = (s: Said): Said => ({ ...s, m: s.m ?? month });
  const span = SPAN.exec(t.replace(/\bentre (.*?\d[^,]*?) e (?=(?:o )?(?:dia )?\d)/, "de $1 a "));
  // "de 10 a 20" sozinho só é data quando a frase fala de dia, mês ou viagem
  if (span && (span[2] || span[4] || span[7] || span[9] || /\bdias?\b|viaj|ferias|folga|fora/.test(t))) {
    const b = withMonth(said(span[6], span[7], span[8], span[9], span[10]));
    let a = withMonth(said(span[1], span[2], span[3], span[4], span[5]));
    // "de 28 a 3 de janeiro": o primeiro é do mês anterior
    if (a.m == null && b.m != null) a = { ...a, m: a.d <= b.d ? b.m : b.m === 1 ? 12 : b.m - 1, y: b.y };
    let day = dateOf(a, today);
    // já começou: "de 24/12 a 3/1", dito no dia 30
    const began = a.m && !a.y ? iso(Number(today.slice(0, 4)), a.m, a.d) : null;
    const over = began && realDay(began) && began < today ? dateOf(b, began) : null;
    if (began && over && over >= today && diffDays(began, over) <= 92) day = began;
    const endDay = day && dateOf(b, day);
    return day && endDay && !gone(a, day, today) ? [{ day, endDay }] : "bad";
  }
  const found: Said[] = [];
  let stray = false;
  for (const m of t.matchAll(LIST)) {
    const all = [...m[0].matchAll(LONE)].map((x) => said(x[1], x[2], x[3], x[4], x[5]));
    // "dias 5, 6 e 7 de janeiro": o mês do fim vale para todos
    const last = all.at(-1)?.m ?? null;
    // número sem "dia" nem mês pode ser outra coisa
    if (!m[0].startsWith("dia") && last == null) {
      stray = true;
      continue;
    }
    found.push(...all.map((s) => withMonth({ ...s, m: s.m ?? last })));
  }
  if (!found.length || stray) return found.length || stray ? "bad" : null;
  const days = found.map((s) => dateOf(s, today));
  if (days.some((d, i) => !d || gone(found[i], d, today))) return "bad";
  return joined((days as string[]).map((day) => ({ day, endDay: day })));
}
/** Dias seguidos viram um período só */
function joined(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of [...spans].sort((a, b) => a.day.localeCompare(b.day))) {
    const before = out.at(-1);
    if (before && addDays(before.endDay, 1) >= s.day) before.endDay = s.endDay > before.endDay ? s.endDay : before.endDay;
    else out.push({ ...s });
  }
  return out;
}

const RELATIVE: readonly (readonly [RegExp, (today: string) => Span])[] = [
  [/\bdepois de amanha\b/, (t) => ({ day: addDays(t, 2), endDay: addDays(t, 2) })],
  [/\bamanha\b/, (t) => ({ day: addDays(t, 1), endDay: addDays(t, 1) })],
  [/\bhoje\b/, (t) => ({ day: t, endDay: t })],
  [/\bn?es[ts]a semana\b/, (t) => ({ day: t, endDay: addDays(t, (7 - weekdayOf(t)) % 7) })],
  // a semana de quem trabalha começa na segunda
  [/\b(?:semana que vem|proxima semana)\b/, (t) => {
    const monday = addDays(weekOf(weekdayOf(t) === 0 ? addDays(t, -1) : t)[0], 8);
    return { day: monday, endDay: addDays(monday, 6) };
  }],
];
/** "não atendo natal e ano novo", "entre natal e ano novo" */
function feastsIn(t: string, today: string): Span[] | null {
  let left = t;
  const found: { at: number; m: number; d: number }[] = [];
  for (const [re, m, d] of FEASTS) {
    const at = re.exec(left);
    if (!at) continue;
    found.push({ at: at.index, m, d });
    left = left.replace(at[0], (x) => "·".repeat(x.length));
  }
  if (!found.length) return null;
  const [a, b] = found.sort((x, y) => x.at - y.at);
  if (b && /\bentre\b|\bde (?:vespera|natal)\b.* (?:a|ate|ao) /.test(t)) {
    const endDay = dateOf({ d: b.d, m: b.m, y: null }, today)!;
    return [{ day: dateOf({ d: a.d, m: a.m, y: null }, addDays(endDay, -364))!, endDay }];
  }
  return found.map((f) => dateOf({ d: f.d, m: f.m, y: null }, today)!).map((day) => ({ day, endDay: day }));
}
const next = (weekday: number, today: string) => addDays(today, (weekday - weekdayOf(today) + 7) % 7);

/** "hoje e amanhã": os dois. "Depois de amanhã" é um só */
function nearIn(t: string, today: string): Span[] {
  let left = t;
  return RELATIVE.flatMap(([re, span]) => {
    if (!re.test(left)) return [];
    left = left.replace(re, " ");
    return [span(today)];
  });
}

/** De que dia a frase fala? `t` já sem as horas. null = de nenhum */
export function readWhen(said: string, today: string): When | null {
  // "todos os dias menos domingo"
  const but = /^(.*)\b(?:menos|exceto) (.+)$/.exec(said);
  if (but) {
    const [all, out] = [readWhen(but[1], today), readWhen(but[2], today)];
    const days = all?.kind === "week" && out?.kind === "week" ? all.days.filter((d) => !out.days.includes(d)) : [];
    return all?.kind === "week" && days.length ? { ...all, days, day: next(days[0], all.day) } : { kind: "bad" };
  }
  const t = said.replace(/\ba partir de (?:hoje|agora)\b/g, " ");
  const dates = datesIn(t, today);
  if (dates === "bad") return { kind: "bad" };
  const near = nearIn(t, today);
  const named = [...t.matchAll(new RegExp(`\\b(?:${ANY_WD})\\b`, "g"))].map((m) => wdOf(m[0]));
  // "até sexta", "até dia 10": de hoje (ou de amanhã) até lá
  const last = /\bate (?:[oa] )?(?:(?:proxim[ao]|est[ae]) )?(?:dia )?([a-z]+|\d)/.exec(t);
  const until = !last ? null : /\d/.test(last[1]) ? (dates?.length === 1 && dates[0].day === dates[0].endDay ? dates[0].day : null) : named.length === 1 && wdOf(last[1]) >= 0 ? next(named[0], dates?.[0].day ?? today) : null;
  if (until) {
    const day = near[0]?.day ?? (/\d/.test(last![1]) ? today : (dates?.[0].day ?? today));
    return until < day ? { kind: "bad" } : { kind: "dates", spans: [{ day, endDay: until }] };
  }
  const feasts = feastsIn(t, today);
  if (dates || feasts || (near.length && named.length && /\b(?:hoje|amanha)\b/.test(t))) {
    const spans = joined([...(dates ?? []), ...(feasts ?? []), ...near]);
    // "sexta, dia 8" é o mesmo dia; "dia 5 e sábado" são dois, e só ela sabe qual sábado
    const same = spans.some((s) => s.day !== s.endDay) || named.every((w) => spans.some((s) => weekdayOf(s.day) === w));
    return same ? { kind: "dates", spans } : { kind: "bad" };
  }
  const always = /\b(?:tod[ao]s?|sempre|cada)\b|\bmais\b(?! cedo| tarde)/.test(t);
  if (/\b(?:todos os dias|todo dia|a semana (?:toda|inteira))\b/.test(t)) return { kind: "week", days: [1, 2, 3, 4, 5, 6, 0], scope: "all", day: today };
  const range = new RegExp(String.raw`\b(${ANY_WD}) (?:a|ate|ate a) (${ANY_WD})\b`).exec(t);
  if (range) {
    const [a, b] = [wdOf(range[1]), wdOf(range[2])];
    return { kind: "week", days: Array.from({ length: ((b - a + 7) % 7) + 1 }, (_, i) => (a + i) % 7), ...scopeOf(t, next(a, today), today, always), range: true };
  }
  const weekend = /\b(?:fim de semana|final de semana|fins de semana|finais de semana)\b/.test(t);
  const words = weekend ? [] : [...t.matchAll(new RegExp(`\\b(?:${ANY_WD})\\b`, "g"))].map((m) => m[0]);
  if (weekend || words.length) {
    const days = weekend ? [6, 0] : [...new Set(words.map(wdOf))];
    const day = next(days[0], today);
    return { kind: "week", days, ...scopeOf(t, day, today, always || words.some((w) => /s(?:-| |$)/.test(w)) || /\bfins|finais\b/.test(t)) };
  }
  return near.length ? { kind: "dates", spans: joined(near) } : null;
}
/** Só desta vez, toda semana ou não disse. `day`: o primeiro dia que serve */
function scopeOf(t: string, day: string, today: string, always: boolean): { scope: "one" | "all" | "?"; day: string } {
  if (always) return { scope: "all", day };
  // "sexta que vem", dita antes de sexta, é a da outra semana
  if (/\bque vem\b/.test(t)) return { scope: "one", day: weekdayOf(today) === 0 || addDays(weekOf(today)[0], 6) < day ? day : addDays(day, 7) };
  return { scope: /\b(?:n?est[ae]|n?ess[ae]|proxim[ao])\b|\b(?:sexta|segunda|terca|quarta|quinta|sabado|domingo) agora\b(?! OPEN)/.test(t) ? "one" : "?", day };
}
