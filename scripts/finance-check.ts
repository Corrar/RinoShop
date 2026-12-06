/**
 * Verificação das funções financeiras do painel admin.
 *
 *   npx tsx scripts/finance-check.ts
 *
 * 1) Testa as funções puras de src/lib/finance.ts com fixtures pequenas.
 * 2) Cruza os totais do dashboard (getOverview / getDre) com somas brutas do
 *    Prisma no banco semeado (consultas independentes, escritas aqui).
 */
import { PrismaClient } from "@prisma/client";
import {
  breakdown,
  compare,
  dre,
  margin,
  monthlySeries,
  mrr,
  netProfit,
  pctChange,
  resolvePeriod,
  summarize,
  billingProjection,
  type ExpenseLike,
  type TxLike,
} from "../src/lib/finance";
import { getDre, getOverview } from "../src/lib/queries/admin";
import { db } from "../src/lib/db";

let passed = 0;
let failed = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const ok =
    typeof actual === "number" && typeof expected === "number"
      ? Math.abs(actual - expected) < 1e-9
      : JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}\n      esperado: ${JSON.stringify(expected)}\n      obtido:   ${JSON.stringify(actual)}`);
  }
}

// ---------------------------------------------------------------------------
// 1) Fixtures
// ---------------------------------------------------------------------------
console.log("\n1) Funções puras (fixtures)");

const now = new Date(2026, 11, 15, 12, 0, 0); // 15/dez/2026 12:00
const d = (m: number, day: number) => new Date(2026, m, day, 10, 0, 0);
const tx = (p: Partial<TxLike> & { amount: number; at: Date }): TxLike => ({
  type: p.type ?? "AD",
  status: p.status ?? "PAID",
  amount: p.amount,
  fee: p.fee ?? 0,
  paidAt: p.status && p.status !== "PAID" && p.status !== "REFUNDED" ? null : p.at,
  createdAt: p.at,
});

const txs: TxLike[] = [
  tx({ amount: 10_000, fee: 100, at: d(11, 2) }), // dez: AD 100,00
  tx({ amount: 5_000, fee: 50, at: d(11, 10), type: "SUBSCRIPTION" }), // dez: assinatura 50,00
  tx({ amount: 3_000, fee: 30, at: d(11, 12), status: "REFUNDED" }), // dez: estornada (fora da receita)
  tx({ amount: 7_000, at: d(11, 14), status: "PENDING" }), // a receber
  tx({ amount: 8_000, fee: 80, at: d(10, 5) }), // nov 05: AD 80,00 (dentro do "mesmo período" do mês anterior)
  tx({ amount: 2_000, fee: 20, at: d(10, 20) }), // nov 20: fora da comparação "mes"
  tx({ amount: 1_000, at: d(11, 16) }), // futuro (depois de now): fora
];
const expenses: ExpenseLike[] = [
  { amount: 4_000, category: "INFRA", date: d(11, 5) },
  { amount: 1_500, category: "MARKETING", date: d(11, 9) },
  { amount: 2_500, category: "INFRA", date: d(10, 3) },
];

check("netProfit(1000, 10, 300) = 690", netProfit(1000, 10, 300), 690);
check("margin(690, 1000) = 0.69", margin(690, 1000), 0.69);
check("margin sem receita = null", margin(-50, 0), null);
check("pctChange(150, 100) = +50%", pctChange(150, 100), 0.5);
check("pctChange(50, 100) = −50%", pctChange(50, 100), -0.5);
check("pctChange(0, 0) = 0", pctChange(0, 0), 0);
check("pctChange(10, 0) = null (novo)", pctChange(10, 0), null);
check("pctChange com anterior negativo usa |anterior|", pctChange(-50, -100), 0.5);
check("compare sem anterior", compare(10, null), { current: 10, previous: null, change: null });

check(
  "mrr soma só ACTIVE pagas",
  mrr([
    { status: "ACTIVE", plan: { priceMonthly: 4990 } },
    { status: "ACTIVE", plan: { priceMonthly: 9990 } },
    { status: "TRIAL", plan: { priceMonthly: 4990 } },
    { status: "PAST_DUE", plan: { priceMonthly: 9990 } },
    { status: "ACTIVE", plan: { priceMonthly: 0 } },
    { status: "FREE", plan: { priceMonthly: 0 } },
  ]),
  14_980,
);

const period = resolvePeriod("mes", now);
check("mes: início = 1º/dez", period.current.start?.toISOString(), new Date(2026, 11, 1).toISOString());
check("mes: anterior começa 1º/nov", period.previous?.start?.toISOString(), new Date(2026, 10, 1).toISOString());
check(
  "mes: anterior termina no mesmo ponto de novembro (15/nov 12:00:00.001)",
  period.previous?.end.toISOString(),
  new Date(2026, 10, 15, 12, 0, 0, 1).toISOString(),
);
const p30 = resolvePeriod("30d", now);
check("30d: janela de 30 dias", (p30.current.end.getTime() - p30.current.start!.getTime()) / 86_400_000, 30);
check("30d: anterior encosta no atual", p30.previous?.end.toISOString(), p30.current.start?.toISOString());
check("tudo: sem início nem comparação", [resolvePeriod("tudo", now).current.start, resolvePeriod("tudo", now).previous], [null, null]);
check("chave inválida cai em 'mes'", resolvePeriod("xyz", now).key, "mes");

const cur = summarize(txs, expenses, period.current);
check("receita bruta dez = 150,00 (estorno/pendente/futuro fora)", cur.gross, 15_000);
check("taxas dez = 1,50", cur.fees, 150);
check("despesas dez = 55,00", cur.expenses, 5_500);
check("lucro dez = 150 − 1,50 − 55 = 93,50", cur.profit, 9_350);
check("margem dez = 93,5/150", cur.margin, 9_350 / 15_000);
check("estornado dez = 30,00", cur.refunded, 3_000);
check("ticket médio destaque dez = 100,00", cur.avgAdTicket, 10_000);

const prev = summarize(txs, expenses, period.previous!);
check("receita mesmo período nov = 80,00 (20/nov fora)", prev.gross, 8_000);
check("variação receita dez vs nov = +87,5%", compare(cur.gross, prev.gross).change, 0.875);
check("lucro nov = 80 − 0,80 − 25 = 54,20", prev.profit, 5_420);

const src = breakdown(
  txs.filter((t) => t.status === "PAID" && t.createdAt >= period.current.start! && t.createdAt < period.current.end),
  (t) => t.type,
  (t) => t.amount,
  ["AD", "SUBSCRIPTION", "OTHER"],
);
check("breakdown: participações somam 1", src.reduce((a, b) => a + b.share, 0), 1);
check("breakdown: AD = 2/3", src.find((s) => s.key === "AD")?.share, 10_000 / 15_000);
check("breakdown: OTHER aparece com zero", src.find((s) => s.key === "OTHER"), { key: "OTHER", count: 0, amount: 0, share: 0 });

const series = monthlySeries(txs, expenses, 12, now);
check("série: 12 meses", series.length, 12);
check("série: dez = receita 150 + 10 (16/dez cai no mês inteiro)", series[11].revenue, 16_000);
check("série: nov = 100,00", series[10].revenue, 10_000);
const dr = dre(txs, expenses, ["INFRA", "MARKETING", "OUTROS"], 12, now);
check("DRE total receita = soma da série", dr.total.gross, series.reduce((a, b) => a + b.revenue, 0));
check("DRE INFRA total = 65,00", dr.total.expensesByCategory.INFRA, 6_500);
check("DRE lucro total = receita − taxas − despesas", dr.total.profit, dr.total.gross - dr.total.fees - dr.total.expenses);
check("projeção 10 lojas × 49,90 × 50%", billingProjection(10, 4990, 0.5), { paying: 5, monthly: 24_950, yearly: 299_400 });

// ---------------------------------------------------------------------------
// 2) Banco semeado: dashboard × somas brutas do Prisma
// ---------------------------------------------------------------------------
async function dbChecks() {
  console.log("\n2) Dashboard × somas brutas do Prisma (banco atual)");
  const prisma = new PrismaClient();
  const nowDb = new Date();

  /** soma independente: transações por data de competência */
  async function rawTx(status: string, start: Date | null, end: Date) {
    const range = { lt: end, ...(start ? { gte: start } : {}) };
    const r = await prisma.transaction.aggregate({
      where: { status, OR: [{ paidAt: range }, { paidAt: null, createdAt: range }] },
      _sum: { amount: true, fee: true },
      _count: true,
    });
    return { amount: r._sum.amount ?? 0, fee: r._sum.fee ?? 0, count: r._count };
  }
  async function rawExp(start: Date | null, end: Date) {
    const r = await prisma.expense.aggregate({ where: { date: { lt: end, ...(start ? { gte: start } : {}) } }, _sum: { amount: true } });
    return r._sum.amount ?? 0;
  }

  for (const key of ["mes", "30d", "90d", "12m", "tudo"]) {
    const o = await getOverview(key, nowDb);
    const w = o.period.current;
    const paid = await rawTx("PAID", w.start, w.end);
    const exp = await rawExp(w.start, w.end);
    check(`[${key}] receita bruta = Σ PAID (${paid.amount})`, o.summary.gross, paid.amount);
    check(`[${key}] taxas = Σ fee PAID`, o.summary.fees, paid.fee);
    check(`[${key}] despesas = Σ Expense`, o.summary.expenses, exp);
    check(`[${key}] lucro = receita − taxas − despesas`, o.summary.profit, paid.amount - paid.fee - exp);
    check(
      `[${key}] receita por origem soma a receita bruta`,
      o.bySource.reduce((a, b) => a + b.amount, 0),
      paid.amount,
    );
    if (o.period.previous) {
      const pw = o.period.previous;
      const pp = await rawTx("PAID", pw.start, pw.end);
      check(`[${key}] receita do período anterior = Σ PAID`, o.previous?.gross, pp.amount);
    }
  }

  const o = await getOverview("tudo", nowDb);
  const subs = await prisma.subscription.findMany({ where: { status: "ACTIVE" }, include: { plan: true } });
  check("MRR = Σ preço das assinaturas ACTIVE", o.mrr, subs.reduce((a, s) => a + s.plan.priceMonthly, 0));
  const pend = await prisma.transaction.aggregate({ where: { status: "PENDING" }, _sum: { amount: true } });
  check("A receber = Σ PENDING", o.receivable.amount, pend._sum.amount ?? 0);
  const adPaid = await prisma.transaction.aggregate({ where: { status: "PAID", type: "AD" }, _sum: { amount: true }, _count: true });
  check(
    "Ticket médio destaque (tudo) = Σ AD PAID ÷ nº",
    o.summary.avgAdTicket,
    adPaid._count ? Math.round((adPaid._sum.amount ?? 0) / adPaid._count) : null,
  );

  // série de 12 meses e DRE contra somas por mês
  const dreDb = await getDre(nowDb);
  for (const m of dreDb.months.slice(-3)) {
    const [y, mm] = m.key.split("-").map(Number);
    const start = new Date(y, mm - 1, 1);
    const end = new Date(y, mm, 1);
    const p = await rawTx("PAID", start, end);
    const e = await rawExp(start, end);
    check(`DRE ${m.key}: receita`, m.gross, p.amount);
    check(`DRE ${m.key}: despesas`, m.expenses, e);
    check(`DRE ${m.key}: lucro`, m.profit, p.amount - p.fee - e);
  }
  const seriesTotal = o.series.reduce((a, b) => a + b.revenue, 0);
  const firstMonth = new Date(nowDb.getFullYear(), nowDb.getMonth() - 11, 1);
  const twelve = await rawTx("PAID", firstMonth, new Date(nowDb.getTime() + 1));
  check("Gráfico 12 meses: Σ receita = Σ PAID desde o 1º mês", seriesTotal, twelve.amount);

  await prisma.$disconnect();
  await db.$disconnect();
}

dbChecks()
  .catch((e) => {
    failed++;
    console.error(e);
  })
  .finally(() => {
    console.log(`\n${passed} ok, ${failed} falha(s)`);
    process.exit(failed ? 1 : 0);
  });
