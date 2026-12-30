import { normalize } from "@/lib/utils";
import { MONTHS, cleanMonths, monthsName, type Months, type Monthly } from "@/lib/monthly";
import { MAX_MONEY_CENTS, centsToInput, money, parseMoney } from "@/lib/format";
import { plain } from "@/lib/item-check/suggest";
import type { ItemFix } from "@/lib/item-check/types";
import { readSaid, stems } from "./said";
import type { GuideAsk } from "./types";

/* ==========================================================================
   "Acompanhamento 1 mês 250, 3 meses 600": tira do texto o que é vendido por
   mês, antes de a leitura comum ver "3" e "600" soltos. Na sugestão, o item por
   mês é "por quantidade" (`packs`, com `units` = meses) mais `monthly`; só na
   hora de gravar vira o item por mês do cadastro (lib/monthly.ts).
   ========================================================================== */

/** Este item é por mês? `monthly` só vale enquanto o jeito de cobrar for o das durações */
export function monthlyOn({ fix, monthly }: { fix: ItemFix; monthly?: Monthly | null }): Monthly | null {
  return monthly && fix.mode === "qty" && fix.packs?.length && fix.packs.every((p) => cleanMonths(p.units)) ? monthly : null;
}

/** `prices`: null = falou da duração e não disse o preço. `with`: "com 3 consultas" que não dá para contar por mês */
export type MonthsTold = { /** sem acento; "" = não disse o nome */ name: string; prices: Partial<Record<Months, number | null>>; visits: number | null; with: string; /** "em 3x de R$ 200,00", "R$ 500,00 no Pix" */ pay?: string; /** preço que ela confere na tela: "a partir de 600", "3x de 200" */ check?: Months[]; /** dava para ler de mais de um jeito: ela escolhe com um toque */ doubts?: MonthDoubt[] };
/** `each`: "3 meses, 200 por mês", o valor é de um mês ou dos três? `two`: "3 meses 600 ou 650". `which`: "1, 3 e 6 meses por 250 e 600", de qual duração é cada valor? */
export type MonthDoubt = { kind: "each" | "two" | "which"; months: Months[]; cents: number[] };
/** `odd`: valor de uma duração que não existe (2 meses), ou repetida. Quem lê avisa: número escrito não some */
export type TakenMonths = { text: string; items: MonthsTold[]; odd: { months: number; cents: number }[] };

/** a duração e o preço, na ordem em que aparecem */
const DURATION = /(?<![\d,])(\d{1,2}) ?mes(?:es)?\b/g;
const PRICE = /r\$ ?(\d[\d.]*(?:,\d{1,2})?)|(?<![\d,.])(\d{2,5}(?:,\d{2})?)(?![\d,.]*\d)(?! ?%)(?! ?(?:min\w*|h|hrs?|horas?|x|vez(?:es)?|por cento|mes(?:es)?|dias?|semanas?|anos?|kg|g|m2|ml|cm|consultas|sessoes|visitas|atendimentos|cortes|aulas|treinos|pessoas|pacientes)\b)/g;
/** "atendo há 3 meses", "volta em 3 meses", "bebê de 3 meses": tempo, e não o que ela vende */
const NOT_SOLD = /(?:\b(?:ha|faz|em|depois de|apos|a cada|daqui a|a partir d[eo]|ultim[oa]s|proxim[oa]s|menos de|mais de)(?: (?:uns|umas|mais de|quase))?|\b(?:bebes?|criancas?|filhotes?|gravid\w+|gestantes?|garantia|validade|prazo|experiencia|carencia|volta\w*|retorn\w+)\b[^,\d]*) $/;
const NOT_SOLD_AFTER = /^ (?:de (?:vida|idade|garantia|experiencia|gestacao|gravidez|casad\w+|prazo|formad\w+)|atras|depois|antes)\b/;
const LINK = "a partir d[eo]|por|sai|saem|sao|e|eh|fica|ficam|custa|custam|a|cobro|de|d[oa]|valor|agora|passa|passou|vai|ser|para|pra|virou|ficou|foi|no|na|o|os|=";
const AFTER = new RegExp(String.raw`^[ ,:=-]*(?:(?:${LINK}) )*$`);
/** "3 meses de acompanhamento por 600" */
const AFTER_NAMED = /^ (?:de|do|da) ([a-z][a-z ]{2,40}?)(?: (?:por|sai|fica|custa|a|e))? $/;
const BEFORE = /^ ?(?:(?:o|no|na|por|em|pelos?|para|pra|de|d[oa]|plano|pacote) )*$/;
/** "600 reais o acompanhamento de 3 meses", no começo do trecho */
const BEFORE_NAMED = /^ (?:o|a|no|na|pelo|pela|de) ([a-z][a-z ]{2,40}?)(?: (?:de|por|d[oa]))? $/;
/** dinheiro que não é do que ela vende */
const NOT_SALE = /\b(?:ganh\w+|pag(?:o|amos|ar)|gast\w+|alugue(?:l|is)|fatur\w+|salarios?|receb\w+|meta|parcelas?)\b/;
/** o que fica entre uma duração e a outra do mesmo serviço */
const SAME = /^[ ,]*(?:(?:e|ou|o|a|os|de|d[oa]|por|no|plano|pacote|ja|tambem|mais|r) )*$/;

const VERBS = /^.*\b(?:faco|fazemos|vend(?:o|emos|er)|(?:a|na) venda|anunci\w+|cobro|cobramos|ofereco|oferecemos|oferecer|tenho|temos|tem|trabalho com|dou|atendo com|coloc\w+|adicion\w+|acrescent\w+|cadastr\w+|inclu\w+|poe|bota|quero|mud\w+|troc\w+|aument\w+|baix\w+|agora)\b/;
const LEAD = /^(?:[ ,:-]|(?:e|ou|eu|o|a|os|as|um|uma|meus?|minhas?|tambem|por|de|do|da|no|na|com|mais|ainda|pra|para|valor|preco|pacotes?|planos?|d[oa]s)(?= ))+/;
const TAIL = /(?:[ ,:-]|\b(?:de|do|da|por|em|no|na|para|pra|com|a|e|o|os|pelos?|sai|custa|planos?|pacotes?|cobro|cobrad[oa]|cada))+$/;
/** nome que não diz qual serviço é: vale o da profissão */
const GENERIC = /^(?:planos?|pacotes?|mensalidade|valor|preco|servicos?|periodo|opc\w+|consultorio|atendimento|clientes?|tudo)$/;
/** "consulta e acompanhamento 3 meses 600": por mês é só o último */
const LAST = /^.* e (?=(?:acompanhamento|plano|pacote|assessoria|manutencao|suporte)\b)/;

const WORDS: readonly [RegExp, string][] = [
  [/\b(?:o )?(?:plano |pacote )?trimestr(?:al|ais|e)\b/g, "3 meses"], [/\b(?:o )?(?:plano |pacote )?semestr(?:al|ais|e)\b/g, "6 meses"], [/\b(?:plano |pacote )?(?:anual|anuais)\b/g, "12 meses"],
  [/ ?\/ ?mes\b/g, " 01 mes"], [/\b(?:mensalidade|mensa(?:l|is))\b/g, "01 mes"], [/\b(?:por|ao|cada|todo|do|no|pelo) mes\b/g, "01 mes"], [/\b(?:meio|1\/2) ano\b/g, "6 meses"],
  [/\b1 ano\b/g, "12 meses"],
];
/** o que se vende por período: "programa 90 dias 600", "acompanhamento 3 meses" sem o preço */
const SOLD = String.raw`(?:acompanhamentos?|planos?|pacotes?|programas?|assessoria|consultoria|mentoria|manutencao|suporte)`;
const SOLD_BEFORE = new RegExp(String.raw`\b${SOLD}(?: (?!e |ou |com )[a-z]+){0,2}(?: d[eo]| por)? $`);
const DAYS = new RegExp(String.raw`(\b${SOLD}\b[^;\n]*?\b)(30|60|90|180|360|365) dias\b`);
const daysToMonths = (s: string) => {
  const m = DAYS.exec(s);
  return m && !NOT_SOLD.test(s.slice(0, m.index + m[1].length)) ? s.replace(DAYS, `$1${Math.floor(Number(m[2]) / 30)} meses`) : s;
};
/** "com 1 consulta por mês", "4 cortes no mês", "com 1 visita por semana" */
const VISITS = /,? ?(?:(?:com|sao|inclui|tem|da direito a) )?(\d{1,2}) ([a-z]{4,}) (?:por|ao|no|cada|a cada|todo) mes\b,?/;
const WITH = /,? ?\b(?:com|inclui) (\d{1,2}) ([a-z]{4,})( por semana)?\b,?/;
/** "3 vezes na semana", "uma vez por semana" */
const WEEKLY = /,? ?(?:com )?\b(\d{1,2}|uma|duas|tres) ?(?:x|vez(?:es)?) (?:por|na|a|ao|cada|toda) semana\b,?/;
const WORD_COUNT: Record<string, number> = { uma: 1, duas: 2, tres: 3 };
const PARTS = /,? ?(?:(?:ou|em|e) )*(\d{1,2}) ?x(?: de r\$ (\d[\d.]*(?:,\d{2})?))?(?: sem juros)?(?! (?:por|na|a|ao|cada|toda) semana)(?![a-z0-9])/;
/** "ou 500 no pix" */
const CASH = /,? ?(?:(?:ou|e|por|sai) )*r\$ (\d[\d.]*(?:,\d{2})?) (?:n[oa] |a |em )(pix|vista|dinheiro|debito)\b/;
const CASH_NAME: Record<string, string> = { pix: "no Pix", vista: "à vista", dinheiro: "no dinheiro", debito: "no débito" };
const NOT_VISIT = /^(?:mes|meses|reais|parcelas?|pessoas?|pacientes?|clientes?|minutos?|horas?|dias?)$/;
/** "faço acompanhamento por mês", sem preço: a tela pergunta */
const BLANK = /(?:^|[ ,])((?:acompanhamento|plano|pacote|manutencao|assessoria|suporte|treino)(?: (?!e |com )[a-z]+){0,2}?) (?:por mes|mensal|do mes|todo mes)\b(?![^,]*\d)/;

const cut = (s: string, from: number, to: number) => `${s.slice(0, from).trimEnd()} ${s.slice(to).trimStart()}`.trim();
type Pair = { months: number; /** null = a duração ficou sem preço */ cents: number | null; from: number; to: number; named: string; check?: boolean; doubts?: MonthDoubt[] };
/** `each`: "por mês" (marcado como "01 mes"), e não "1 mês" */
type Time = { t: true; at: number; end: number; months: number; each: boolean };
type Price = { t: false; at: number; end: number; cents: number };

/** colado no preço: "200 por mês", "200 no plano de 3 meses". Com vírgula ou "e" já é outra conta */
const TIGHT = /^ ?(?:(?:por|o|a|no|na|de|d[oa]|nos|em|plano|pacote|cada) )*$/;
const PRICES = /^(?: ?, ?| ?\/ ?|,? (?:e|ou) (?:por )?| )$/;
const TWO = /^,? (?:ou|por|agora|a|ate|e agora)(?: (?:por|a))* $/;
const spaced = (gap: string) => `${gap.trimEnd()} `;
/** O que dá para ler de mais de um jeito sai antes da leitura comum, e o mesmo preço nunca serve para duas durações:
    duas listas do mesmo tamanho casam pela ordem; o resto vira pergunta, com o valor escrito nela */
function doubtful(s: string, times: readonly Time[], prices: readonly Price[]): { pairs: Pair[]; done: Set<Time | Price> } {
  const all: (Time | Price)[] = [...times, ...prices].sort((a, b) => a.at - b.at);
  const gap = (i: number) => (all[i] && all[i + 1] ? s.slice(all[i].end, all[i + 1].at) : "#");
  const pairs: Pair[] = [];
  const done = new Set<Time | Price>();
  const good = (n: number): n is Months => cleanMonths(n) !== null;
  const ask = (part: readonly (Time | Price)[], own: readonly Time[], doubts: MonthDoubt[]) => {
    part.forEach((x) => done.add(x));
    const [from, to] = [part[0].at, part.at(-1)!.end];
    own.forEach((d, i) => pairs.push({ months: d.months, cents: null, from, to, named: "", ...(i ? {} : { doubts }) }));
  };
  const each = (part: readonly (Time | Price)[], own: readonly Time[], cents: number) => ask(part, own, own.flatMap((d) => (good(d.months) ? [{ kind: "each" as const, months: [d.months], cents: [cents] }] : [])));
  const after = (g: string) => AFTER.test(g) || AFTER_NAMED.test(g);
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    if (done.has(a)) continue;
    if (!a.t) {
      // "250, 600 e 1000 por 1, 3 e 6 meses"
      let [p, d] = [i, 0];
      while (all[p + 1] && !all[p + 1].t && PRICES.test(gap(p))) p++;
      d = p;
      if (p > i && all[p + 1]?.t && BEFORE.test(gap(p))) for (d = p + 1; all[d + 1]?.t && SAME.test(spaced(gap(d))); ) d++;
      if (d > p + 1 && !(all[d + 1] && !all[d + 1].t && after(gap(d))) && d - p === p - i + 1) {
        for (let n = 0; i + n <= p; n++) {
          const [price, time] = [all[i + n] as Price, all[p + 1 + n] as Time];
          pairs.push({ months: time.months, cents: price.cents, from: price.at, to: time.end, named: "" });
          done.add(price).add(time);
        }
        i = d;
        continue;
      }
      // "200 por mês no plano de 3 meses"
      const [e, t] = [all[i + 1], all[i + 2]];
      if (e?.t && e.each && t?.t && !t.each && t.months > 1 && TIGHT.test(gap(i)) && TIGHT.test(gap(i + 1)) && !(all[i + 3] && !all[i + 3].t && after(gap(i + 2)))) {
        each([a, e, t], [t], a.cents);
        i += 2;
      }
      continue;
    }
    let d = i;
    while (all[d + 1]?.t && SAME.test(spaced(gap(d)))) d++;
    if (!all[d + 1] || all[d + 1].t || !after(gap(d))) {
      i = d;
      continue;
    }
    let p = d + 1;
    while (all[p + 1] && !all[p + 1].t && PRICES.test(gap(p))) p++;
    let run = all.slice(i, d + 1) as Time[];
    const list = all.slice(d + 1, p + 1) as Price[];
    // o que vem logo antes já tem dono: "600 3 meses, 1000 6 meses"
    if (i && !all[i - 1].t && !done.has(all[i - 1]) && BEFORE.test(gap(i - 1))) continue;
    // "acompanhamento por mês, 3 meses 600": o começo só diz que é por mês
    if (run.length > 1 && run.length !== list.length && run[0].each && !/ (?:e|ou) /.test(gap(i))) run = run.slice(1);
    const next = all[p + 1];
    const monthly = next?.t && next.each && TIGHT.test(gap(p)) && !(all[p + 2] && !all[p + 2].t && AFTER.test(gap(p + 1)) && !gap(p + 1).includes(","));
    const long = run.filter((x) => !x.each && x.months > 1);
    if (list.length === 1 && monthly && long.length && long.length === run.length) {
      each([...run, ...list, next!], run, list[0].cents);
      i = p + 1;
    } else if (run.length > 1 && run.length === list.length && !(next?.t && TIGHT.test(gap(p)))) {
      run.forEach((x, n) => pairs.push({ months: x.months, cents: list[n].cents, from: x.at, to: list[n].end, named: "" }));
      [...run, ...list].forEach((x) => done.add(x));
      i = p;
    } else if (run.length > 1 && list.length === 1 && long.length === run.length - 1 && !run[0].each && run.some((x) => x.each)) {
      // "3 meses, mensal 200"
      each([...run, ...list], long, list[0].cents);
      i = p;
    } else if (run.length > 1) {
      const months = run.map((x) => x.months).filter(good);
      ask([...run, ...list], run, months.length ? list.map((x) => ({ kind: "which", months, cents: [x.cents] })) : []);
      i = p;
    } else {
      // "3 meses 600 ou 650", "3 meses de 750 por 600"
      const other = all[d + 2];
      if (other && !other.t && TWO.test(gap(d + 1)) && good(run[0].months) && !(all[d + 3]?.t && TIGHT.test(gap(d + 2))) && other.cents !== list[0].cents) {
        ask([run[0], list[0], other], run, [{ kind: "two", months: [run[0].months], cents: [list[0].cents, other.cents] }]);
        i = d + 2;
      }
    }
  }
  return { pairs, done };
}

function pairsIn(s: string): Pair[] {
  const cost: Price[] = [...s.matchAll(PRICE)].map((m) => ({ t: false as const, at: m.index, end: m.index + m[0].length, cents: parseMoney(m[1] ?? m[2]) })).filter((p) => p.cents > 0 && p.cents <= MAX_MONEY_CENTS);
  const time: Time[] = [...s.matchAll(DURATION)].map((m) => ({ t: true as const, at: m.index, end: m.index + m[0].length, months: Number(m[1]), each: m[1] === "01" })).filter((d) => !NOT_SOLD.test(s.slice(0, d.at)) && !NOT_SOLD_AFTER.test(s.slice(d.end)));
  const about = (p: Pair) => s.slice(s.lastIndexOf(",", p.from) + 1, p.to);
  const first = doubtful(s, time, cost.filter((p) => !NOT_SALE.test(s.slice(s.lastIndexOf(",", p.at) + 1, p.end))));
  const [times, prices] = [time.filter((d) => !first.done.has(d)), cost.filter((p) => !first.done.has(p))];
  const pair = (d: Time, p: Price, named = ""): Pair & { price: number } => ({ months: d.months, cents: p.cents, from: Math.min(d.at, p.at), to: Math.max(d.end, p.end), named, price: p.at, ...(/\ba partir d[eo] $/.test(s.slice(0, p.at)) ? { check: true } : {}) });
  const clear = (from: number, to: number) => ![...first.done].some((x) => x.at >= from && x.at < to);
  const touches = times.map((d) => prices.some((x) => x.end <= d.at && BEFORE.test(s.slice(x.end, d.at))));
  const after = times.map((d, i) => {
    const p = prices.find((x) => x.at >= d.end);
    const gap = p && clear(d.end, p.at) ? s.slice(d.end, p.at) : undefined;
    // "300 por mês e 450": o "e" já é outra conta
    if (gap && touches[i] && /^,? ?(?:e|ou) /.test(gap)) return null;
    const named = gap ? AFTER_NAMED.exec(gap)?.[1] : undefined;
    return p && gap && (AFTER.test(gap) || named) ? pair(d, p, named && !AFTER.test(gap) ? named : "") : null;
  });
  const before = times.map((d) => {
    const p = prices.findLast((x) => x.end <= d.at);
    if (!p || !clear(p.end, d.at)) return null;
    const gap = s.slice(p.end, d.at);
    if (BEFORE.test(gap)) return pair(d, p);
    const named = /(?:^|,)[^a-z]*$/.test(s.slice(0, p.at)) ? BEFORE_NAMED.exec(gap)?.[1] : undefined;
    return named ? pair(d, p, named) : null;
  });
  // "600 3 meses, 1000 6 meses": o preço vem antes em todos
  const list = after.every(Boolean) ? after : before.every(Boolean) ? before : after.map((a, i) => a ?? before[i]);
  // o mesmo preço não serve para duas durações
  const used = new Set<number>();
  const got: Pair[] = [...first.pairs, ...list.flatMap((p) => (p && !NOT_SALE.test(about(p)) && !used.has(p.price) && used.add(p.price) ? [p] : []))];
  // "consulta 180 e acompanhamento 3 meses": falou da duração e não disse o preço
  for (const d of times) {
    if (d.each || got.some((p) => p.from <= d.at && p.to >= d.end)) continue;
    const near = got.some((p) => (p.to <= d.at && SAME.test(spaced(s.slice(p.to, d.at)))) || (p.from >= d.end && SAME.test(spaced(s.slice(d.end, p.from)))));
    if (near || SOLD_BEFORE.test(s.slice(0, d.at))) got.push({ months: d.months, cents: null, from: d.at, to: d.end, named: "" });
  }
  return got.sort((a, b) => a.from - b.from || a.to - b.to);
}

/** "treino 2x por semana 300 por mês e 3x por semana 400 por mês": um item por frequência, com ela no nome */
function byWeek(whole: string): TakenMonths | null {
  const pieces = whole.split(/,(?!\d)| e (?=.*semana)/);
  if (pieces.length < 2 || !pieces.every((p) => WEEKLY.test(p))) return null;
  // "2x por semana 300 por mês e 3x por semana 400": o segundo também é do mês
  const one = pieces.some((p) => /\bmes\b|mensa/.test(p));
  const got = pieces.map((p) => takeFrom(one && !/\bmes(?:es)?\b|mensa|trimestr|semestr|anua/.test(p) ? `${p} por mes` : p));
  if (!got.every((g) => g.items.length === 1)) return null;
  let base = "";
  const items = got.map(({ items: [i] }) => {
    base = i.name || base;
    return { ...i, name: `${base || "plano"} ${i.with}`, with: "" };
  });
  return { text: got.map((g) => g.text).filter(Boolean).join(", "), items, odd: got.flatMap((g) => g.odd) };
}

/** Uma frase: o que sai por mês nela, e o resto dela */
function takeFrom(whole: string): TakenMonths {
  const weeks = byWeek(whole);
  if (weeks) return weeks;
  const none: TakenMonths = { text: whole, items: [], odd: [] };
  let s = daysToMonths(whole);
  let visits: number | null = null;
  let extra = "";
  const per = VISITS.exec(s);
  if (per && !NOT_VISIT.test(per[2])) [visits, s] = [Number(per[1]), cut(s, per.index, per.index + per[0].length)];
  for (const [re, to] of WORDS) s = s.replace(re, to);
  // "4 sessões por mês 500": a conta e a duração vieram juntas
  const next = per && !/^,? ?(?:com|sao|inclui|tem|da)\b/.test(per[0]) && PRICE.exec(whole.slice(per.index + per[0].length));
  PRICE.lastIndex = 0;
  if (visits && (!s.match(DURATION) || (next && next.index <= 1))) s = `${s.slice(0, per!.index)} 01 mes ${s.slice(per!.index)}`.replace(/ +/g, " ").trim();
  const week = WEEKLY.exec(s);
  if (week) {
    const n = WORD_COUNT[week[1]] ?? Number(week[1]);
    [extra, s] = [`${n} ${n === 1 ? "vez" : "vezes"} por semana`, cut(s, week.index, week.index + week[0].length)];
  }
  const inside = week ? null : WITH.exec(s);
  if (inside && !NOT_VISIT.test(inside[2])) [extra, s] = [`${inside[1]} ${inside[2]}${inside[3] ?? ""}`, cut(s, inside.index, inside.index + inside[0].length)];

  // "600 ou 3x de 200": é o jeito de pagar, e não outro item
  const parts = DURATION.test(s) ? PARTS.exec(s) : null;
  DURATION.lastIndex = 0;
  if (parts) {
    const rest = cut(s, parts.index, parts.index + parts[0].length);
    // "3 meses 3x de 200": o total é a conta, e ela confere
    s = parts[2] && !pairsIn(rest).some((p) => p.cents || p.doubts) && pairsIn(rest).length < 2 ? `${s.slice(0, parts.index)} a partir de r$ ${centsToInput(parseMoney(parts[2]) * Number(parts[1]))} ${s.slice(parts.index + parts[0].length).trimStart()}`.trim() : rest;
  }
  const cash = [...s.matchAll(PRICE)].length > 1 ? CASH.exec(s) : null;
  if (cash) s = cut(s, cash.index, cash.index + cash[0].length);
  // "600 à vista ou 3x de 220": é o jeito de pagar deste preço
  s = s.replace(/(\d) (?:a vista|no (?:pix|dinheiro|debito))\b/g, "$1");
  const pairs = pairsIn(s);
  if (!pairs.length) {
    const blank = BLANK.exec(whole);
    if (!blank) return none;
    const name = blank[1].replace(TAIL, "").trim();
    return { text: cut(whole, blank.index, blank.index + blank[0].length), items: [{ name: GENERIC.test(name) ? "" : name, prices: { 1: null, 3: null, 6: null }, visits: null, with: "" }], odd: [] };
  }
  const items: MonthsTold[] = [];
  const odd: TakenMonths["odd"] = [];
  const spans: { from: number; to: number }[] = [];
  for (const p of pairs) {
    const last = spans.at(-1);
    if (!last || !SAME.test(`${s.slice(last.to, p.from).trimEnd()} `)) {
      // o nome é o que vem depois do último preço de outro item
      const start = Math.max(last?.to ?? 0, ...[...s.slice(0, p.from).matchAll(PRICE)].map((m) => m.index + m[0].length));
      const region = s.slice(start, p.from);
      const parts = region.split(",");
      const bare = (x: string) => {
        if (/^ ?(?:sou|somos|trabalho como|atuo como)\b/.test(x)) return { skip: 0, name: "" };
        const verb = VERBS.exec(x)?.[0].length ?? 0;
        const and = LAST.exec(x.slice(verb))?.[0].length ?? 0;
        const said = LEAD.exec(x.slice(verb + and))?.[0] ?? "";
        const name = x.slice(verb + and + said.length).replace(TAIL, "");
        // "pacote emagrecimento": a palavra é do nome. "Pacote de emagrecimento": o nome é o que vem depois. Nos dois, ela não sobra como outro item
        const kind = /\b(?:pacotes?|planos?) (?:d[eoa]s? )?$/.exec(said);
        return { skip: verb + and + (kind?.index ?? said.length), name: kind && !/ d[eoa]s? $/.test(kind[0]) && name.trim() && !GENERIC.test(name.trim()) && !/^acompanhamento/.test(name) ? `${kind[0]}${name}` : name };
      };
      const n = parts.findLastIndex((x) => bare(x).name.trim());
      const { skip, name } = n < 0 ? { skip: 0, name: "" } : bare(parts[n]);
      const ok = /[a-z]{3}/.test(name) && !/\d/.test(name) && name.trim().split(" ").length <= 5;
      const from = ok ? start + parts.slice(0, n).reduce((sum, x) => sum + x.length + 1, 0) + skip : start + region.replace(TAIL, "").length;
      const called = ok ? name.trim() : p.named;
      items.push({ name: GENERIC.test(called) ? "" : called, prices: {}, visits: null, with: "" });
      spans.push({ from, to: p.to });
    } else last.to = Math.max(last.to, p.to);
    const item = items.at(-1)!;
    const months = cleanMonths(p.months);
    if (p.doubts?.length) item.doubts = [...(item.doubts ?? []), ...p.doubts];
    if (months && item.prices[months] == null) {
      item.prices[months] = p.cents;
      if (p.check && p.cents) item.check = [...(item.check ?? []), months];
    } else if (p.cents) odd.push({ months: p.months, cents: p.cents });
  }
  if (items.length > 1 && (visits || extra)) {
    // de qual dos dois? o que ela escreveu fica no texto do primeiro
    items[0].with = extra || `${visits} por mes`;
  } else if (visits || extra) {
    const only = Object.keys(items[0].prices).join() === "1";
    const count = extra && !/semana/.test(extra) && only ? Number(extra.split(" ")[0]) : null;
    items[0].visits = visits ?? count;
    items[0].with = count === null || visits ? extra : "";
  }
  const pay = [parts && `em ${parts[1]}x${parts[2] ? ` de ${money(parseMoney(parts[2]))}` : ""}`, cash && `${money(parseMoney(cash[1]))} ${CASH_NAME[cash[2]]}`].filter(Boolean);
  if (pay.length) items[0].pay = pay.join(" ou ");
  if (items.some((i) => i.visits !== null && (i.visits < 1 || i.visits > 31))) return none;
  let text = s;
  for (const x of [...spans].reverse()) text = cut(text, x.from, x.to);
  // só tinha duração que não existe: a tela mostra as que existem, para ela pôr o preço
  for (const i of items) if (!Object.keys(i.prices).length) i.prices = { 1: null, 3: null };
  return { text: text.replace(/\b01 mes\b/g, "por mes").replace(/^[ ,]+|(?:[ ,]|(?<![a-z])(?:e|ou|com|mais|o|a|de))+$/g, ""), items, odd };
}

/** O que é vendido por mês neste texto já normalizado (readSaid), e o que sobra dele */
export function takeMonths(text: string): TakenMonths {
  const out: TakenMonths = { text: "", items: [], odd: [] };
  for (const part of text.split(/([;\n!?]|\.(?!\d))/)) {
    const got = /mes|mensa|trimestr|semestr|anua|\b1 ano\b/.test(part) || DAYS.test(part) ? takeFrom(part) : { text: part, items: [], odd: [] };
    out.text += got.items.length && out.text ? ` ${got.text}` : got.text;
    out.odd.push(...got.odd);
    for (const i of got.items) {
      // "Acompanhamento por mês. 1 mês 250, 3 meses 600"
      const same = out.items.find((x) => normalize(x.name) === normalize(i.name) || !i.name);
      if (!same) out.items.push(i);
      else {
        const set = Object.entries(i.prices).filter(([, v]) => v != null);
        const had = Object.values(same.prices).some((v) => v != null);
        // a mesma duração com dois preços: fica o primeiro, e o outro é dito
        for (const [n, v] of set) {
          const old = same.prices[Number(n) as Months];
          if (old && old !== v) out.odd.push({ months: Number(n), cents: v! });
        }
        same.prices = set.length && !had ? i.prices : { ...Object.fromEntries(set), ...Object.fromEntries(Object.entries(same.prices).filter(([, v]) => v != null)) };
        same.visits ??= i.visits;
        same.with ||= i.with;
        same.pay ??= i.pay;
        same.check = [...(same.check ?? []), ...(i.check ?? [])];
        same.doubts = [...(same.doubts ?? []), ...(i.doubts ?? [])].filter((d) => d.months.some((n) => same.prices[n] == null));
      }
    }
  }
  return out;
}

/** O valor que não teve onde entrar, dito com todas as letras */
export function oddText(odd: TakenMonths["odd"]): string {
  if (!odd.length) return "";
  const known = odd.every((o) => cleanMonths(o.months));
  const list = odd.map((o) => `${monthsName(o.months)} por ${money(o.cents)}`).join(" e ");
  return known ? `Achei dois preços para a mesma duração. Ficou de fora: ${list}.` : `Por mês dá para vender 1, 3, 6 ou 12 meses. Ficou de fora: ${list}.`;
}

/** As durações como `packs` da sugestão, da menor para a maior. `check`: a loja confere o preço antes de gravar */
export const monthPacks = (prices: MonthsTold["prices"], check: readonly Months[] = []) => MONTHS.flatMap((n) => (prices[n] === undefined ? [] : [{ units: n as number, name: monthsName(n), ...(prices[n] ? { price: prices[n]!, ...(check.includes(n) ? { confirm: true } : {}) } : {}) }]));

/* ------------------------------ a pergunta e a resposta ------------------------------ */

const saysPrice = (n: Months, cents: number) => `${monthsName(n)} por ${money(cents)}`;
/** a pergunta diz de qual item é, e cada resposta traz a duração e o preço inteiros: é o que a rodada seguinte lê */
const ASKED = /^em (.+?), (?:sao r\$|r\$ [\d.,]+ e de qual duracao|\d+ mes(?:es)? custam? r\$|qual duracao)/;
export function monthQuestion(name: string, { kind, months, cents }: MonthDoubt): Omit<GuideAsk, "id"> {
  const about = `Em ${name.slice(0, 60)},`;
  const [n, v] = [months[0], cents[0]];
  if (kind === "each") return { question: `${about} são ${money(v)} por mês ou pelos ${monthsName(n)}?`, options: [saysPrice(n, v * n), saysPrice(n, v)] };
  if (kind === "two") return { question: `${about} ${monthsName(n)} ${n === 1 ? "custa" : "custam"} ${cents.map((c) => money(c)).join(" ou ")}?`, options: cents.map((c) => saysPrice(n, c)) };
  return { question: `${about} ${money(v)} é de qual duração?`, options: months.slice(0, 4).map((m) => saysPrice(m, v)) };
}
export const isMonthAsk = (question: string) => ASKED.test(plain(question));
/** Os preços que a dúvida admite para esta duração: "3 meses, 200 por mês" pode ser 600 ou 200 */
export const doubtPrices = (doubts: readonly MonthDoubt[] = [], n: Months): number[] => doubts.filter((d) => d.months.includes(n)).flatMap((d) => (d.kind === "each" ? d.cents.flatMap((c) => [c * n, c]) : d.cents));
const PER_WEEK = /\b(\d{1,2}|uma|duas|tres) ?(?:x|vez(?:es)?)\b(?: (?:por|na|a|ao|cada|toda))?(?: semana)?/;
const VAGUE = /\b(?:por mes|do mes|mensa(?:l|is)|planos?|pacotes?)\b/g;
/** O nome fala deste item por mês? "Treino 2x por semana" e "treino 2 vezes por semana" são o mesmo; com 3x, é outro */
export function sameMonthly(name: string, m: MonthsTold): "same" | "near" | null {
  const read = (t: string) => {
    const p = plain(t);
    const [all, count] = PER_WEEK.exec(p) ?? [];
    return { week: count ? (WORD_COUNT[count] ?? Number(count)) : null, words: stems((all ? p.replace(all, " ") : p).replace(VAGUE, " ")) };
  };
  const [a, b] = [read(name), read(m.name)];
  const week = b.week ?? read(m.with).week;
  if (a.week !== null && week !== null && a.week !== week) return null;
  const hits = b.words.filter((w) => a.words.includes(w)).length;
  if (!hits) return null;
  return hits === a.words.length && hits === b.words.length && (a.week === b.week || a.week === week) ? "same" : "near";
}
/** O que ela respondeu a uma destas perguntas; null = não é uma delas, ou não deu para ler */
export function monthAnswer({ question, answer }: { question: string; answer: string }): MonthsTold | null {
  const name = ASKED.exec(plain(question))?.[1];
  if (!name || !answer.trim()) return null;
  // "por mês", escrito em vez de tocado
  const asked = /sao r\$ ([\d.,]+) por mes ou pelos (\d+) meses/.exec(plain(question));
  const word = plain(answer);
  const typed = asked && !/\d/.test(word) ? (/\bpor mes\b|\bcada mes\b/.test(word) ? Number(asked[2]) : /\bpel[oa]s?\b|\btotal\b|\btod[oa]s?\b/.test(word) ? 1 : 0) : 0;
  const text = typed ? `${asked![2]} meses r$ ${centsToInput(parseMoney(asked![1]) * typed)}` : readSaid({ story: answer, turns: [] }).text;
  const [got] = takeMonths(text).items;
  return got && Object.values(got.prices).some(Boolean) ? { ...got, name } : null;
}
/** As respostas dela entram no que o texto já dizia. `nameOf`: o nome que a tela mostra */
export function withMonthAnswers(items: readonly MonthsTold[], turns: readonly { question: string; answer: string }[], nameOf: (m: MonthsTold) => string): MonthsTold[] {
  const out = items.map((m) => ({ ...m, prices: { ...m.prices } }));
  for (const got of turns.flatMap((t) => monthAnswer(t) ?? [])) {
    const own = out.find((m) => normalize(nameOf(m)).slice(0, 60) === normalize(got.name));
    if (!own) continue;
    Object.assign(own.prices, got.prices);
    const said = Object.values(got.prices);
    own.doubts = own.doubts?.filter((d) => (d.kind === "which" ? !d.cents.some((c) => said.includes(c)) : d.months.some((n) => own.prices[n] == null)));
  }
  return out;
}
