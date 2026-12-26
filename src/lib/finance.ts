import { dayStart, localDayKey } from "./dates";
/**
 * Matemática financeira do caixa da plataforma (funções PURAS, sem banco).
 *
 * Tudo em CENTAVOS (Int). As consultas ao banco ficam em `src/lib/queries/admin.ts`,
 * que busca as linhas e entrega para estas funções — assim dá para testar tudo
 * com fixtures pequenas (veja `scripts/finance-check.ts`).
 *
 * Definições usadas no painel:
 * - Data de competência de uma transação = `paidAt ?? createdAt`.
 * - Receita bruta = Σ amount das transações PAID na janela. Um estorno muda o status
 *   de PAID para REFUNDED, então o valor estornado já sai da receita bruta
 *   automaticamente; ele é exibido à parte em `refunded` (informativo).
 * - Taxas de gateway = Σ fee das transações PAID na janela.
 * - Receita líquida = receita bruta − taxas.
 * - Despesas = Σ amount das Expense com `date` na janela.
 * - Lucro líquido = receita bruta − taxas − despesas.
 * - Margem = lucro líquido ÷ receita bruta (null quando não há receita).
 * - MRR = Σ priceMonthly das assinaturas ACTIVE de planos pagos (price > 0).
 * - Ticket médio por destaque = receita bruta de destaques (AD) ÷ nº de transações AD pagas.
 * - A receber = Σ amount das transações PENDING (saldo em aberto, foto do momento).
 */

export type TxLike = {
  type: string; // AD | SUBSCRIPTION | OTHER
  status: string; // PENDING | PAID | REFUNDED | FAILED | CANCELLED
  amount: number;
  fee: number;
  paidAt: Date | null;
  createdAt: Date;
};

export type ExpenseLike = { amount: number; category: string; date: Date };

export type SubscriptionLike = {
  status: string;
  plan: { priceMonthly: number };
  /** fim do período pago; null = ajuste manual sem data de fim */
  currentPeriodEnd?: Date | null;
  store?: { status: string; deletedAt?: Date | null };
};

/**
 * Dia (AAAA-MM-DD) que pode ser lançado: de 2020 até hoje, no fuso da plataforma. As listas vão até agora,
 * então uma data futura some até o dia chegar; ano menor é digitação pela metade ("0026").
 */
export const isPostingDay = (day: string, now: Date = new Date()) => /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= "2020-01-01" && day <= localDayKey(now);

/** Janela de tempo [start, end). start null = desde sempre. */
export type DateWindow = { start: Date | null; end: Date };

const DAY = 86_400_000;

// ---------------------------------------------------------------------------
// Períodos
// ---------------------------------------------------------------------------

export const PERIOD_KEYS = ["mes", "30d", "90d", "12m", "tudo"] as const;
export type PeriodKey = (typeof PERIOD_KEYS)[number];
export const PERIOD_LABEL: Record<PeriodKey, string> = {
  mes: "Este mês",
  "30d": "30 dias",
  "90d": "90 dias",
  "12m": "12 meses",
  tudo: "Tudo",
};

export type Period = {
  key: PeriodKey;
  label: string;
  current: DateWindow;
  /** período anterior equivalente (null em "Tudo") */
  previous: DateWindow | null;
  compareLabel: string | null;
};

export function isPeriodKey(v: unknown): v is PeriodKey {
  return typeof v === "string" && (PERIOD_KEYS as readonly string[]).includes(v);
}

function addMonths(d: Date, n: number) {
  const x = new Date(d);
  const day = x.getDate();
  x.setDate(1);
  x.setMonth(x.getMonth() + n);
  // evita "31 de fev" virar março
  const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(day, last));
  return x;
}

/**
 * Resolve a aba de período em janelas de data. `end` é exclusivo e fica 1 ms
 * depois de `now` para incluir lançamentos feitos agora.
 * - mes: do dia 1 até agora; compara com o mesmo trecho do mês anterior
 *   (ex.: 1–6/dez vs 1–6/nov).
 * - 30d/90d: últimos N dias vs N dias imediatamente anteriores.
 * - 12m: últimos 12 meses vs 12 meses anteriores.
 * - tudo: sem início e sem comparação.
 */
export function resolvePeriod(key: string | undefined | null, now: Date = new Date()): Period {
  const k: PeriodKey = isPeriodKey(key) ? key : "mes";
  const end = new Date(now.getTime() + 1);
  switch (k) {
    case "mes": {
      // meses no fuso de Rinópolis (o servidor roda em UTC: às 22h do dia 30 já seria "dezembro")
      const { y, m } = localYM(now);
      const start = localMonthStart(y, m);
      const prevStart = localMonthStart(y, m - 1);
      const elapsed = end.getTime() - start.getTime();
      const prevEnd = new Date(Math.min(prevStart.getTime() + elapsed, start.getTime()));
      return {
        key: k,
        label: PERIOD_LABEL[k],
        current: { start, end },
        previous: { start: prevStart, end: prevEnd },
        compareLabel: "vs. mesmo período do mês anterior",
      };
    }
    case "30d":
    case "90d": {
      const n = k === "30d" ? 30 : 90;
      const start = new Date(end.getTime() - n * DAY);
      return {
        key: k,
        label: PERIOD_LABEL[k],
        current: { start, end },
        previous: { start: new Date(start.getTime() - n * DAY), end: start },
        compareLabel: `vs. ${n} dias anteriores`,
      };
    }
    case "12m": {
      const start = addMonths(end, -12);
      return {
        key: k,
        label: PERIOD_LABEL[k],
        current: { start, end },
        previous: { start: addMonths(end, -24), end: start },
        compareLabel: "vs. 12 meses anteriores",
      };
    }
    default:
      return { key: "tudo", label: PERIOD_LABEL.tudo, current: { start: null, end }, previous: null, compareLabel: null };
  }
}

export function inWindow(d: Date, w: DateWindow): boolean {
  const t = d.getTime();
  return (w.start == null || t >= w.start.getTime()) && t < w.end.getTime();
}

/** Data de competência da transação */
export const txDate = (t: Pick<TxLike, "paidAt" | "createdAt">) => t.paidAt ?? t.createdAt;

// ---------------------------------------------------------------------------
// Somatórios
// ---------------------------------------------------------------------------

export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Lucro líquido = receita bruta − taxas − despesas */
export function netProfit(gross: number, fees: number, expenses: number): number {
  return gross - fees - expenses;
}

/** Margem líquida = lucro ÷ receita bruta. null quando não há receita. */
export function margin(profit: number, gross: number): number | null {
  if (gross <= 0) return null;
  return profit / gross;
}

/**
 * Variação percentual vs. período anterior: (atual − anterior) ÷ |anterior|.
 * null quando o anterior é 0 e o atual não (variação "infinita" — mostramos "novo").
 */
export function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return (current - previous) / Math.abs(previous);
}

export type Comparison = { current: number; previous: number | null; change: number | null };

export function compare(current: number, previous: number | null | undefined): Comparison {
  if (previous == null) return { current, previous: null, change: null };
  return { current, previous, change: pctChange(current, previous) };
}

/**
 * Assinatura paga em dia: ACTIVE, plano pago, período ainda correndo (nada marca PAST_DUE
 * sozinho quando vence) e loja no ar (suspensa ou excluída não paga mais).
 */
export function payingSubscription(s: SubscriptionLike, now: Date = new Date()): boolean {
  if (s.status !== "ACTIVE" || s.plan.priceMonthly <= 0) return false;
  if (s.currentPeriodEnd && s.currentPeriodEnd.getTime() <= now.getTime()) return false;
  if (s.store && (s.store.status !== "ACTIVE" || s.store.deletedAt)) return false;
  return true;
}

/** MRR = Σ preço mensal das assinaturas pagas em dia (payingSubscription) */
export function mrr(subs: SubscriptionLike[], now: Date = new Date()): number {
  return sum(subs.filter((s) => payingSubscription(s, now)).map((s) => s.plan.priceMonthly));
}

/** Ticket médio (centavos) — null se não houver vendas */
export function averageTicket(total: number, count: number): number | null {
  return count > 0 ? Math.round(total / count) : null;
}

export type FinanceSummary = {
  gross: number;
  fees: number;
  netRevenue: number;
  expenses: number;
  profit: number;
  margin: number | null;
  refunded: number;
  refundedCount: number;
  paidCount: number;
  adGross: number;
  adCount: number;
  avgAdTicket: number | null;
};

/** Resumo financeiro de uma janela de tempo. */
export function summarize(txs: TxLike[], expenses: ExpenseLike[], w: DateWindow): FinanceSummary {
  const tx = txs.filter((t) => inWindow(txDate(t), w));
  const paid = tx.filter((t) => t.status === "PAID");
  const refundedTx = tx.filter((t) => t.status === "REFUNDED");
  const ads = paid.filter((t) => t.type === "AD");
  const gross = sum(paid.map((t) => t.amount));
  const fees = sum(paid.map((t) => t.fee));
  const exp = sum(expenses.filter((e) => inWindow(e.date, w)).map((e) => e.amount));
  const profit = netProfit(gross, fees, exp);
  const adGross = sum(ads.map((t) => t.amount));
  return {
    gross,
    fees,
    netRevenue: gross - fees,
    expenses: exp,
    profit,
    margin: margin(profit, gross),
    refunded: sum(refundedTx.map((t) => t.amount)),
    refundedCount: refundedTx.length,
    paidCount: paid.length,
    adGross,
    adCount: ads.length,
    avgAdTicket: averageTicket(adGross, ads.length),
  };
}

/** Saldo a receber (PENDING), independente de período */
export function receivable(txs: TxLike[]): { amount: number; count: number } {
  const p = txs.filter((t) => t.status === "PENDING");
  return { amount: sum(p.map((t) => t.amount)), count: p.length };
}

export type SourceBreakdown = { key: string; count: number; amount: number; share: number };

/**
 * Agrupa itens por chave somando valores; `share` = fatia do total (0..1).
 * Ordena por valor desc. `keys` garante que chaves sem itens apareçam com zero.
 */
export function breakdown<T>(
  items: T[],
  keyOf: (t: T) => string,
  amountOf: (t: T) => number,
  keys: readonly string[] = [],
): SourceBreakdown[] {
  const map = new Map<string, { count: number; amount: number }>();
  for (const k of keys) map.set(k, { count: 0, amount: 0 });
  for (const it of items) {
    const k = keyOf(it);
    const cur = map.get(k) ?? { count: 0, amount: 0 };
    cur.count += 1;
    cur.amount += amountOf(it);
    map.set(k, cur);
  }
  const total = sum([...map.values()].map((v) => v.amount));
  return [...map.entries()]
    .map(([key, v]) => ({ key, ...v, share: total > 0 ? v.amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

/** Receita PAID por tipo (AD / SUBSCRIPTION / OTHER) na janela */
export function revenueBySource(txs: TxLike[], w: DateWindow, keys: readonly string[]) {
  const paid = txs.filter((t) => t.status === "PAID" && inWindow(txDate(t), w));
  return breakdown(paid, (t) => t.type, (t) => t.amount, keys);
}

// ---------------------------------------------------------------------------
// Séries mensais e DRE
// ---------------------------------------------------------------------------

const monthFmt = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "America/Sao_Paulo" });

/** ano e mês (0–11) no fuso de Rinópolis */
export function localYM(d: Date) {
  const [y, m] = localDayKey(d).split("-").map(Number);
  return { y, m: m - 1 };
}

/** meia-noite (fuso de Rinópolis) do dia 1 do mês `m` (0–11; aceita fora da faixa: -1 = dezembro anterior) */
export function localMonthStart(y: number, m: number) {
  const first = new Date(Date.UTC(y, m, 1));
  return dayStart(first.toISOString().slice(0, 10));
}

export const monthKey = (d: Date) => localDayKey(d).slice(0, 7);

export type MonthBucket = { key: string; label: string; start: Date; end: Date };

/** Os últimos `n` meses-calendário (inclui o atual), do mais antigo ao mais novo. */
export function lastMonths(n: number, now: Date = new Date()): MonthBucket[] {
  const out: MonthBucket[] = [];
  const { y, m } = localYM(now);
  for (let i = n - 1; i >= 0; i--) {
    const start = localMonthStart(y, m - i);
    const end = localMonthStart(y, m - i + 1);
    const lbl = monthFmt.format(start).replace(".", "");
    const sy = localYM(start).y;
    const label = `${lbl}${sy !== y ? `/${String(sy).slice(2)}` : ""}`;
    out.push({ key: monthKey(start), label, start, end });
  }
  return out;
}

export type MonthlyPoint = {
  key: string;
  label: string;
  revenue: number;
  fees: number;
  expenses: number;
  profit: number;
};

/** Série mensal: receita bruta, taxas, despesas e lucro dos últimos `n` meses. */
export function monthlySeries(txs: TxLike[], expenses: ExpenseLike[], n = 12, now: Date = new Date()): MonthlyPoint[] {
  return lastMonths(n, now).map((m) => {
    const s = summarize(txs, expenses, { start: m.start, end: m.end });
    return { key: m.key, label: m.label, revenue: s.gross, fees: s.fees, expenses: s.expenses, profit: s.profit };
  });
}

export type DreColumn = {
  key: string;
  label: string;
  gross: number;
  fees: number;
  netRevenue: number;
  expensesByCategory: Record<string, number>;
  expenses: number;
  profit: number;
  margin: number | null;
};

/** DRE simplificada mês a mês + coluna total. */
export function dre(
  txs: TxLike[],
  expenses: ExpenseLike[],
  categories: readonly string[],
  n = 12,
  now: Date = new Date(),
): { months: DreColumn[]; total: DreColumn } {
  const months = lastMonths(n, now).map((m) => {
    const w = { start: m.start, end: m.end };
    const s = summarize(txs, expenses, w);
    const byCat: Record<string, number> = Object.fromEntries(categories.map((c) => [c, 0]));
    for (const e of expenses) if (inWindow(e.date, w)) byCat[e.category] = (byCat[e.category] ?? 0) + e.amount;
    return {
      key: m.key,
      label: m.label,
      gross: s.gross,
      fees: s.fees,
      netRevenue: s.netRevenue,
      expensesByCategory: byCat,
      expenses: s.expenses,
      profit: s.profit,
      margin: s.margin,
    };
  });
  const byCat: Record<string, number> = Object.fromEntries(categories.map((c) => [c, 0]));
  for (const m of months) for (const [c, v] of Object.entries(m.expensesByCategory)) byCat[c] = (byCat[c] ?? 0) + v;
  const gross = sum(months.map((m) => m.gross));
  const fees = sum(months.map((m) => m.fees));
  const exp = sum(months.map((m) => m.expenses));
  const profit = netProfit(gross, fees, exp);
  return {
    months,
    total: {
      key: "total",
      label: "Total",
      gross,
      fees,
      netRevenue: gross - fees,
      expensesByCategory: byCat,
      expenses: exp,
      profit,
      margin: margin(profit, gross),
    },
  };
}

// ---------------------------------------------------------------------------
// Planos
// ---------------------------------------------------------------------------

/** Projeção de receita recorrente se N lojas pagassem `price` (com taxa de conversão). */
export function billingProjection(stores: number, priceMonthly: number, conversion = 1) {
  const paying = Math.round(stores * conversion);
  return { paying, monthly: paying * priceMonthly, yearly: paying * priceMonthly * 12 };
}

/** Ocupação de vagas (0..1) */
export function occupancy(used: number, max: number): number {
  return max > 0 ? Math.min(1, used / max) : 0;
}
