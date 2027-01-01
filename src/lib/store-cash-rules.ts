import { addDays, weekdayOf } from "./calendar-grid";
import { MAX_MONEY_CENTS, parseMoney } from "./format";
import { typedMoneyError } from "./typed-money";

/**
 * Caixa da loja (/painel/caixa): o que entrou, o que saiu e o que sobrou no mês. Contas puras, sem servidor; a leitura
 * fica em store-cash.ts. Os pedidos do app entram sozinhos no dia em que foram concluídos, e só o resto é anotado:
 * assim nada conta duas vezes.
 */

export type CashKind = "IN" | "OUT";
/** `amount` em centavos, sempre maior que zero */
export type CashEntry = { id: string; kind: CashKind; amount: number; label: string; day: string };
/** Os pedidos do app concluídos no dia. `unpriced`: os que o app não sabe o valor (sob orçamento) */
export type AppDay = { day: string; orders: number; total: number; unpriced: number };
export type CashDay = { day: string; app: AppDay | null; entries: CashEntry[] };
export type CashTotals = { in: number; out: number; left: number };

export const MAX_CASH = MAX_MONEY_CENTS;
export const LABEL_MAX = 60;
/** só pega erro de digitação no ano */
export const FIRST_DAY = "2020-01-01";

/* ------------------------------ dias e meses ------------------------------ */

export const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && addDays(v, 0) === v;
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

/** O mês do endereço ("AAAA-MM"); o que não serve vira o mês de hoje */
export function monthFrom(raw: unknown, today: string): string {
  const now = today.slice(0, 7);
  return typeof raw === "string" && /^\d{4}-\d{2}$/.test(raw) && isDay(`${raw}-01`) && raw >= FIRST_DAY.slice(0, 7) && raw <= now ? raw : now;
}

/** `prev` e `next`: null quando não há para onde ir. `name` cabe entre as setas; `label` é o nome inteiro */
export type MonthInfo = { month: string; from: string; to: string; prev: string | null; next: string | null; name: string; label: string };
export function monthInfo(month: string, today: string): MonthInfo {
  const from = `${month}-01`;
  const after = addDays(from, 31).slice(0, 7);
  const name = MONTHS[Number(month.slice(5)) - 1];
  const year = month.slice(0, 4);
  return {
    month,
    from,
    to: addDays(`${after}-01`, -1),
    prev: from > FIRST_DAY ? addDays(from, -1).slice(0, 7) : null,
    next: after <= today.slice(0, 7) ? after : null,
    name: year === today.slice(0, 4) ? upper(name) : `${upper(name.length > 4 ? `${name.slice(0, 3)}.` : name)} ${year}`,
    label: `${name} de ${year}`,
  };
}

/** O mês já está no alto da tela: aqui basta o dia */
export function dayTitle(day: string, today: string): string {
  if (day === today) return "Hoje";
  if (day === addDays(today, -1)) return "Ontem";
  return `${WEEKDAYS[weekdayOf(day)]}, ${Number(day.slice(8))}`;
}

/* ------------------------------ contas ------------------------------ */

export function cashTotals(entries: readonly Pick<CashEntry, "kind" | "amount">[], app: readonly Pick<AppDay, "total">[]): CashTotals {
  const sum = (kind: CashKind) => entries.reduce((n, e) => n + (e.kind === kind ? e.amount : 0), 0);
  const came = sum("IN") + app.reduce((n, a) => n + a.total, 0);
  const went = sum("OUT");
  return { in: came, out: went, left: came - went };
}

/** Por dia, do mais novo para o mais antigo; dentro do dia, na ordem em que as anotações vieram */
export function cashDays(entries: readonly CashEntry[], app: readonly AppDay[]): CashDay[] {
  const days = new Map<string, CashDay>();
  const at = (day: string) => days.get(day) ?? days.set(day, { day, app: null, entries: [] }).get(day)!;
  for (const a of app) at(a.day).app = a;
  for (const e of entries) at(e.day).entries.push(e);
  return [...days.values()].sort((a, b) => b.day.localeCompare(a.day));
}

/** "4 pedidos do app" (ou a palavra de quem atende: consulta, encomenda) e, se for o caso, quantos o app não sabe o valor */
export function appText(a: Pick<AppDay, "orders" | "unpriced">, one = "pedido"): { text: string; note: string | null } {
  return {
    text: `${a.orders} ${one}${a.orders === 1 ? "" : "s"} do app`,
    note: !a.unpriced ? null : a.unpriced === a.orders ? "sem valor" : `${a.unpriced} sem valor`,
  };
}

/** Sem nome, a linha diz pelo menos o que foi */
export const entryText = (e: Pick<CashEntry, "kind" | "label">) => e.label || (e.kind === "IN" ? "Entrada" : "Saída");

/* ------------------------------ o que a pessoa escreve ------------------------------ */

/** "12,50" em centavos, ou o que dizer a quem digitou */
export function typedCash(text: string): { cents: number } | { error: string } {
  const cents = parseMoney(text);
  if (!(cents > 0)) return { error: "Escreva o valor. Exemplo: 35,00" };
  const error = typedMoneyError(text, MAX_CASH);
  return error ? { error } : { cents };
}

/** caracteres que não aparecem e embaralham a linha; o que junta emoji (U+200D) fica */
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
export const cleanLabel = (s: string) => s.replace(/\s+/g, " ").replace(HIDDEN, "").replace(/ +/g, " ").trim();

/* ------------------------------ planilha ------------------------------ */

const reais = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
/** aspas quando precisa, e nada que a planilha leia como fórmula */
const cell = (s: string) => {
  const safe = /^\s*[=+\-@＝＋－＠]/.test(s) ? `'${s}` : s;
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** O mês para o Excel em português: ponto e vírgula, vírgula nos centavos e BOM para os acentos */
export function cashFile(m: Pick<MonthInfo, "month">, entries: readonly CashEntry[], app: readonly AppDay[], one?: string): { name: string; text: string } {
  const t = cashTotals(entries, app);
  const rows = cashDays(entries, app)
    .reverse()
    .flatMap(({ day, app: a, entries: list }) => {
      const date = day.split("-").reverse().join("/");
      const said = a && appText(a, one);
      return [
        ...(a && said ? [[date, said.note ? `${said.text}, ${said.note}` : said.text, a.total ? reais(a.total) : "", ""]] : []),
        ...list.map((e) => [date, cell(entryText(e)), ...(e.kind === "IN" ? [reais(e.amount), ""] : ["", reais(e.amount)])]),
      ];
    });
  const table = [["Dia", "O quê", "Entrou", "Saiu"], ...rows, ["", "Total", reais(t.in), reais(t.out)], ["", "Sobrou", reais(t.left), ""]];
  return { name: `caixa-${m.month}.csv`, text: `\uFEFF${table.map((r) => r.join(";")).join("\r\n")}\r\n` };
}
