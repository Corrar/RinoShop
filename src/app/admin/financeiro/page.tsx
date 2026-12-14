import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUp, Pencil, Plus, Repeat } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { ActionButton } from "@/components/admin/action-form";
import { Attach, ChipBar, ChipLink, Composer, Feed, Line, Msg, Pill, Pills, SPEAKERS, pillClass } from "@/components/admin/chat";
import { Pager, StatusBadge, qs, sp } from "@/components/admin/bits";
import { DonutChart } from "@/components/admin/charts";
import { DeleteExpense, ExpenseForm, ManualRevenueForm } from "@/components/admin/finance-forms";
import { Input } from "@/components/ui/field";
import { getDre, listExpenses, listTransactions, type TxFilters } from "@/lib/queries/admin";
import { PERIOD_KEYS, PERIOD_LABEL } from "@/lib/finance";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABEL,
  PAYMENT_METHODS,
  TRANSACTION_STATUS,
  TRANSACTION_STATUS_LABEL,
  TRANSACTION_TYPES,
  TRANSACTION_TYPE_LABEL,
  type ExpenseCategory,
  type TransactionStatus,
  type TransactionType,
} from "@/lib/constants";
import { date, dateTime, money, number, percent } from "@/lib/format";
import { db } from "@/lib/db";
import { pixReference } from "@/lib/payments";
import { cn } from "@/lib/utils";
import {
  cancelTransaction,
  createManualRevenue,
  deleteExpense,
  markTransactionPaid,
  refundTransaction,
  saveExpense,
} from "./actions";
import { PALETTE } from "@/components/painel/ui";

export const metadata: Metadata = { title: "Financeiro" };

const TABS = [
  { key: "receitas", label: "Receitas", emoji: "📈" },
  { key: "despesas", label: "Despesas", emoji: "📉" },
  { key: "dre", label: "DRE", emoji: "📊" },
] as const;

const METHOD_LABEL: Record<string, string> = { PIX: "PIX", CARD: "Cartão", BOLETO: "Boleto", MANUAL: "Manual" };

const EXPENSE_COLORS: Record<string, string> = {
  INFRA: PALETTE.sky,
  MARKETING: PALETTE.pink,
  PESSOAL: PALETTE.lavender,
  TAXAS: PALETTE.amber,
  IMPOSTOS: PALETTE.coral,
  OUTROS: PALETTE.bone,
};

const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;

function periodIn(key: string) {
  if (key === "mes") return "neste mês";
  if (key === "30d") return "em 30 dias";
  if (key === "90d") return "em 90 dias";
  if (key === "12m") return "em 12 meses";
  return "desde o início";
}

/**
 * Financeiro no jeito da sala do time (o mesmo do Caixa): chips das abas no
 * topo, cada assunto contado numa fala com balão cinza, o extrato e as tabelas
 * como anexos claros, filtros em pílulas e a busca do extrato embaixo.
 */
export default async function FinancePage({ searchParams }: PageProps<"/admin/financeiro">) {
  const params = await searchParams;
  const tab = TABS.find((t) => t.key === sp(params.tab))?.key ?? "receitas";

  return (
    <div className="mx-auto grid w-full max-w-[880px] grid-cols-[minmax(0,1fr)]">
      <h1 className="sr-only">Financeiro</h1>
      <ChipBar label="Seções do financeiro">
        {TABS.map((t) => (
          <ChipLink key={t.key} href={`/admin/financeiro?tab=${t.key}`} emoji={t.emoji} active={tab === t.key}>
            {t.label}
          </ChipLink>
        ))}
      </ChipBar>
      {tab === "receitas" && <Revenues params={params} />}
      {tab === "despesas" && <Expenses params={params} />}
      {tab === "dre" && <Dre />}
    </div>
  );
}

type Params = Record<string, string | string[] | undefined>;

/** PIX manual: cobranças em que o lojista já avisou "Já paguei" — conferir no extrato e liberar */
async function AwaitingPix({ d }: { d: number }) {
  const rows = await db.transaction.findMany({
    where: { status: "PENDING", claimedAt: { not: null } },
    orderBy: { claimedAt: "asc" },
    take: 50,
    include: { store: { select: { id: true, name: true } } },
  });
  if (rows.length === 0) return null;
  return (
    <Msg id="conferencia" who={SPEAKERS.conferencia} d={d} wide>
      <p>
        <b className="font-semibold">{plural(rows.length, "PIX esperando conferência", "PIX esperando conferência")}.</b> O lojista avisou que pagou:
        confira no extrato do banco o valor e o identificador antes de confirmar.
      </p>
      <Attach className="px-0 py-1">
        <ul className="divide-y divide-line">
          {rows.map((t) => (
            <li key={t.id} className="grid gap-2.5 px-3.5 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0 leading-tight">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-semibold text-ink">
                    {t.store ? (
                      <Link href={`/admin/lojas/${t.store.id}`} className="hover:underline">
                        {t.store.name}
                      </Link>
                    ) : (
                      "Plataforma"
                    )}
                  </span>
                  <b className="shrink-0 font-semibold tabular-nums text-ink sm:hidden">{money(t.amount)}</b>
                </div>
                <div className="mt-0.5 truncate text-[12.5px] text-fg-2">{t.description}</div>
                <div className="mt-1 text-[12px] tabular-nums text-fg-3">
                  Avisou em {dateTime(t.claimedAt!)} · <b className="font-mono font-medium text-fg-2">{pixReference(t.id)}</b>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                <b className="mr-1.5 hidden font-semibold tabular-nums text-ink sm:block">{money(t.amount)}</b>
                <ActionButton
                  action={markTransactionPaid}
                  fields={{ id: t.id }}
                  variant="ink"
                  size="xs"
                  confirm={`Confirmar que o PIX de ${money(t.amount)} (${pixReference(t.id)}) caiu na conta? Isso libera o benefício para a loja.`}
                  confirmLabel="Confirmar recebimento"
                >
                  Confirmar recebimento
                </ActionButton>
                <ActionButton action={cancelTransaction} fields={{ id: t.id }} variant="secondary" size="xs" confirm="O PIX não chegou? Cancelar esta cobrança?">
                  Não recebi
                </ActionButton>
              </div>
            </li>
          ))}
        </ul>
      </Attach>
    </Msg>
  );
}

// ---------------------------------------------------------------------------
// Receitas
// ---------------------------------------------------------------------------

async function Revenues({ params }: { params: Params }) {
  const f: TxFilters = {
    periodo: sp(params.periodo) ?? "90d",
    de: sp(params.de),
    ate: sp(params.ate),
    tipo: sp(params.tipo),
    status: sp(params.status),
    metodo: sp(params.metodo),
    loja: sp(params.loja),
  };
  const page = Math.max(1, Number(sp(params.page)) || 1);
  const { rows, totals, pages } = await listTransactions(f, page);
  const hasCustomDates = Boolean(f.de || f.ate);
  const filtered = Boolean(f.tipo || f.status || f.metodo || f.loja || hasCustomDates);
  const when = hasCustomDates
    ? `de ${f.de ? date(new Date(`${f.de}T12:00`)) : "o início"} até ${f.ate ? date(new Date(`${f.ate}T12:00`)) : "hoje"}`
    : periodIn(f.periodo ?? "90d");
  const pending = totals.byStatus.PENDING;
  const refunded = totals.byStatus.REFUNDED;
  const paidCount = totals.byStatus.PAID?.count ?? 0;
  // links de filtro: troca um campo e mantém os outros (sempre voltando à página 1)
  const base = { tab: "receitas", periodo: hasCustomDates ? undefined : f.periodo, de: f.de, ate: f.ate, tipo: f.tipo, status: f.status, metodo: f.metodo, loja: f.loja };
  const href = (patch: Partial<typeof base>) => `/admin/financeiro${qs({ ...base, ...patch })}`;

  return (
    <>
      <Feed>
        <Msg who={SPEAKERS.financeiro} d={0}>
          <p>
            <b className="font-semibold">
              {money(totals.paid)} recebidos {when}
              {filtered ? " no filtro" : ""}.
            </b>{" "}
            {paidCount > 0
              ? `${plural(paidCount, "pagamento", "pagamentos")}, ${money(totals.fees)} de taxas${totals.paid ? ` (${percent(totals.fees / totals.paid)})` : ""} e ${money(totals.net)} líquidos.`
              : "Nenhum pagamento confirmado ainda."}
            {pending && pending.amount > 0 ? ` ${money(pending.amount)} ainda pendentes.` : ""}
            {refunded && refunded.amount > 0 ? ` ${money(refunded.amount)} estornados.` : ""}
          </p>
          <Pills>
            {PERIOD_KEYS.map((k) => (
              <Pill key={k} href={href({ periodo: k, de: undefined, ate: undefined })} active={!hasCustomDates && f.periodo === k}>
                {PERIOD_LABEL[k]}
              </Pill>
            ))}
          </Pills>
        </Msg>

        <AwaitingPix d={1} />

        <Msg id="extrato" who={SPEAKERS.extrato} d={2} wide>
          <p>
            <b className="font-semibold">{plural(totals.count, "lançamento", "lançamentos")}</b>
            {f.loja ? (
              <>
                {" "}com <q className="font-medium">{f.loja}</q>
              </>
            ) : null}
            , somando {money(totals.amount)}.{" "}
            {filtered && (
              <Link href={`/admin/financeiro${qs({ tab: "receitas", periodo: f.periodo })}`} className="font-medium text-fg-2 underline underline-offset-2 hover:text-ink">
                Limpar filtros
              </Link>
            )}
          </p>
          <Pills label="Tipo">
            <Pill href={href({ tipo: undefined })} active={!f.tipo}>
              Todos
            </Pill>
            {TRANSACTION_TYPES.map((t) => (
              <Pill key={t} href={href({ tipo: t })} active={f.tipo === t}>
                {TRANSACTION_TYPE_LABEL[t]}
              </Pill>
            ))}
          </Pills>
          <Pills label="Status" className="mt-2">
            <Pill href={href({ status: undefined })} active={!f.status}>
              Todos
            </Pill>
            {TRANSACTION_STATUS.map((t) => (
              <Pill key={t} href={href({ status: t })} active={f.status === t}>
                {TRANSACTION_STATUS_LABEL[t]}
              </Pill>
            ))}
          </Pills>
          <Pills label="Método" className="mt-2">
            <Pill href={href({ metodo: undefined })} active={!f.metodo}>
              Todos
            </Pill>
            {PAYMENT_METHODS.map((m) => (
              <Pill key={m} href={href({ metodo: m })} active={f.metodo === m}>
                {METHOD_LABEL[m]}
              </Pill>
            ))}
          </Pills>

          <details className="group/dates mt-2" open={hasCustomDates}>
            <summary className={cn(pillClass(hasCustomDates ? "active" : "default"), "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
              Escolher datas
            </summary>
            <form method="get" className="mt-2 flex flex-wrap items-center gap-2">
              {Object.entries({ ...base, periodo: undefined, de: undefined, ate: undefined }).map(([k, v]) =>
                v ? <input key={k} type="hidden" name={k} value={v} /> : null,
              )}
              <Input type="date" name="de" defaultValue={f.de} aria-label="De" title="De" className="h-9 w-auto bg-card" />
              <span className="text-[12.5px] text-fg-2">até</span>
              <Input type="date" name="ate" defaultValue={f.ate} aria-label="Até" title="Até" className="h-9 w-auto bg-card" />
              <button type="submit" className={pillClass("primary")}>
                Aplicar
              </button>
            </form>
          </details>

          <Attach className="px-0 py-1">
            {rows.length === 0 ? (
              <p className="px-4 py-8 text-center text-fg-2">Nenhum lançamento aqui. Mude o período ou tire algum filtro.</p>
            ) : (
              <ul className="divide-y divide-line">
                {rows.map((t) => {
                  const open = t.status === "PENDING" || t.status === "FAILED";
                  return (
                    <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 px-3.5 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
                      <div className="min-w-0 leading-tight">
                        <div className="truncate font-semibold text-ink">
                          {t.store ? (
                            <Link href={`/admin/lojas/${t.store.id}`} className="hover:underline">
                              {t.store.name}
                            </Link>
                          ) : (
                            "Plataforma"
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[12.5px] text-fg-2">{t.description || t.promotion?.title || "—"}</div>
                        <div className="mt-1 truncate text-[12px] tabular-nums text-fg-3">
                          {dateTime(t.paidAt ?? t.createdAt)} · {TRANSACTION_TYPE_LABEL[t.type as TransactionType] ?? t.type} · {METHOD_LABEL[t.method] ?? t.method}
                          {t.fee ? ` · taxa ${money(t.fee)}` : ""}
                        </div>
                      </div>
                      <div className="text-right sm:order-3 sm:min-w-[112px]">
                        <b className={cn("block font-semibold tabular-nums text-ink", t.status === "REFUNDED" && "text-fg-3 line-through")}>{money(t.amount)}</b>
                        <StatusBadge status={t.status} label={TRANSACTION_STATUS_LABEL[t.status as TransactionStatus] ?? t.status} className="mt-1" />
                      </div>
                      {(open || t.status === "PAID") && (
                        <div className="col-span-2 flex flex-wrap gap-1.5 sm:col-span-1 sm:order-2 sm:justify-end">
                          {open && (
                            <>
                              <ActionButton
                                action={markTransactionPaid}
                                fields={{ id: t.id }}
                                variant="ink"
                                size="xs"
                                confirm={`Confirmar recebimento de ${money(t.amount)}? Isso libera o benefício para a loja.`}
                                confirmLabel="Confirmar"
                              >
                                Marcar pago
                              </ActionButton>
                              <ActionButton action={cancelTransaction} fields={{ id: t.id }} variant="secondary" size="xs" confirm="Cancelar cobrança?">
                                Cancelar
                              </ActionButton>
                            </>
                          )}
                          {t.status === "PAID" && (
                            <ActionButton
                              action={refundTransaction}
                              fields={{ id: t.id }}
                              variant="secondary"
                              size="xs"
                              confirm={`Estornar ${money(t.amount)}? O benefício da loja será desfeito.`}
                              confirmLabel="Estornar"
                            >
                              Estornar
                            </ActionButton>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
                <li className="px-3.5 py-2.5">
                  <Line label="Total do filtro" value={money(totals.amount)} strong />
                  <Line label="Pago, menos taxas" value={money(totals.net)} />
                </li>
              </ul>
            )}
          </Attach>
          <Pager page={page} pages={pages} hrefFor={(p) => `/admin/financeiro${qs({ ...base, page: p })}`} />
          <Pills>
            <Pill href={`/admin/financeiro/export${qs({ ...f })}`} download>
              Exportar CSV
            </Pill>
          </Pills>
        </Msg>

        <Msg id="avulsa" who={SPEAKERS.rino} d={3}>
          <p>
            Entrou dinheiro fora do app? <b className="font-semibold">Lance uma receita avulsa</b>: patrocínios, parcerias e outras entradas (tipo
            “Outros”).
          </p>
          <details className="group/new mt-3" open={sp(params.nova) === "1"}>
            <summary className={cn(pillClass("primary"), "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>
              <Plus className="size-3.5 transition-transform group-open/new:rotate-45" /> Lançar receita
            </summary>
            <Attach className="px-4 py-4">
              <ManualRevenueForm action={createManualRevenue} />
            </Attach>
          </details>
        </Msg>
      </Feed>

      <Composer method="get" action="/admin/financeiro" role="search">
        {Object.entries({ ...base, loja: undefined }).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
        <Link
          href={`/admin/financeiro?tab=receitas&nova=1#avulsa`}
          title="Lançar receita avulsa"
          aria-label="Lançar receita avulsa"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-fg-2 transition-colors hover:text-ink"
        >
          <Plus className="size-[18px]" strokeWidth={2.2} />
        </Link>
        <input
          name="loja"
          type="search"
          defaultValue={f.loja}
          aria-label="Buscar no extrato"
          placeholder="Buscar loja ou descrição no extrato"
          className="h-full min-w-0 flex-1 bg-transparent px-1 text-[15px] text-ink outline-none placeholder:text-fg-3"
        />
        <span className="hidden h-8 shrink-0 items-center gap-1.5 rounded-full bg-sunken pl-1.5 pr-3 text-[12.5px] font-semibold text-ink sm:inline-flex">
          <Emoji char="🧾" className="text-[16px]" />
          No extrato
        </span>
        <button type="submit" aria-label="Buscar" className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-white transition-colors hover:bg-black">
          <ArrowUp className="size-[18px]" strokeWidth={2.4} />
        </button>
      </Composer>
    </>
  );
}

// ---------------------------------------------------------------------------
// Despesas
// ---------------------------------------------------------------------------

async function Expenses({ params }: { params: Params }) {
  const periodo = sp(params.periodo) ?? "12m";
  const categoria = sp(params.categoria);
  const editId = sp(params.edit);
  const [{ rows, total, byCategory }, editing] = await Promise.all([
    listExpenses({ periodo, categoria }),
    editId ? db.expense.findUnique({ where: { id: editId } }) : null,
  ]);
  const recurring = rows.filter((r) => r.recurring);
  const top = [...byCategory].sort((a, b) => b.amount - a.amount)[0];
  const catLabel = (k: string) => EXPENSE_CATEGORY_LABEL[k as ExpenseCategory] ?? k;
  const href = (patch: { periodo?: string; categoria?: string }) =>
    `/admin/financeiro${qs({ tab: "despesas", periodo, categoria, ...patch })}`;

  return (
    <Feed>
      <Msg id="despesas" who={SPEAKERS.despesas} d={0} wide>
        <p>
          <b className="font-semibold">
            {money(total)} em despesas {periodIn(periodo)}
            {categoria ? ` com ${catLabel(categoria).toLowerCase()}` : ""}.
          </b>{" "}
          {rows.length > 0
            ? `${plural(rows.length, "lançamento", "lançamentos")}, ${plural(recurring.length, "recorrente", "recorrentes")}.`
            : "Nada lançado aqui ainda."}
          {!categoria && top && top.amount > 0 && ` A maior parte foi ${catLabel(top.key).toLowerCase()} (${percent(top.share)}).`}
        </p>
        <Pills>
          {PERIOD_KEYS.map((k) => (
            <Pill key={k} href={href({ periodo: k })} active={periodo === k}>
              {PERIOD_LABEL[k]}
            </Pill>
          ))}
        </Pills>
        <Pills className="mt-2">
          <Pill href={`/admin/financeiro${qs({ tab: "despesas", periodo })}`} active={!categoria}>
            Todas
          </Pill>
          {EXPENSE_CATEGORIES.map((c) => (
            <Pill key={c} href={href({ categoria: c })} active={categoria === c}>
              {EXPENSE_CATEGORY_LABEL[c]}
            </Pill>
          ))}
        </Pills>

        {byCategory.length > 0 && !categoria && (
          <Attach className="grid items-center gap-5 px-4 py-4 sm:grid-cols-[180px_minmax(0,1fr)]">
            <DonutChart
              centerLabel="Despesas"
              data={byCategory.map((c) => ({ label: catLabel(c.key), value: c.amount, color: EXPENSE_COLORS[c.key] ?? PALETTE.bone }))}
            />
            <ul className="grid gap-2.5">
              {byCategory.map((c, i) => (
                <li key={c.key}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="flex items-center gap-2 text-ink">
                      <i className="size-2.5 rounded-full" style={{ background: EXPENSE_COLORS[c.key] ?? PALETTE.bone }} />
                      {catLabel(c.key)}
                    </span>
                    <span className="tabular-nums text-ink">
                      {money(c.amount)} <span className="text-fg-2">· {percent(c.share)}</span>
                    </span>
                  </div>
                  <div className="mt-1 h-[4px] overflow-hidden rounded-full bg-black/[.07]">
                    <div
                      className="grow-x h-full rounded-full"
                      style={{ width: `${Math.max(c.share * 100, 2)}%`, background: EXPENSE_COLORS[c.key] ?? PALETTE.bone, "--d": i } as React.CSSProperties}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Attach>
        )}

        <Attach className="px-0 py-1">
          {rows.length === 0 ? (
            <p className="px-4 py-8 text-center text-fg-2">Nenhuma despesa neste período. Lance a primeira aqui embaixo.</p>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((e) => (
                <li
                  key={e.id}
                  className={cn("grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 px-3.5 py-2.5", editId === e.id && "bg-hover")}
                >
                  <div className="min-w-0 leading-tight">
                    <div className="flex items-center gap-1.5 font-medium text-ink">
                      <span className="truncate">{e.description}</span>
                      {e.recurring && <Repeat className="size-3 shrink-0 text-[#2F80ED]" aria-label="Recorrente" />}
                    </div>
                    <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-fg-3">
                      <i className="size-2 shrink-0 rounded-full" style={{ background: EXPENSE_COLORS[e.category] ?? PALETTE.bone }} />
                      <span className="truncate">
                        {catLabel(e.category)} · <span className="tabular-nums">{date(e.date, { day: "2-digit", month: "short", year: "2-digit" })}</span>
                        {e.notes && ` · ${e.notes}`}
                      </span>
                    </div>
                  </div>
                  <span className="whitespace-nowrap pl-2 font-semibold tabular-nums text-ink">{money(e.amount)}</span>
                  <div className="flex gap-0.5">
                    <Link
                      href={`/admin/financeiro${qs({ tab: "despesas", periodo, categoria, edit: e.id })}#nova-despesa`}
                      aria-label="Editar"
                      className="grid size-8 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
                    >
                      <Pencil className="size-3.5" />
                    </Link>
                    <DeleteExpense action={deleteExpense} id={e.id} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Attach>
      </Msg>

      <Msg id="nova-despesa" who={SPEAKERS.rino} d={1}>
        {editing ? (
          <p>
            Editando <b className="font-semibold">{editing.description}</b>. Ajuste o que precisar e salve.
          </p>
        ) : (
          <p>
            Saiu dinheiro? <b className="font-semibold">Lance a despesa aqui</b> e ela entra no caixa e na DRE na hora.
          </p>
        )}
        <Attach className="px-4 py-4">
          <ExpenseForm action={saveExpense} expense={editing} />
        </Attach>
        {editing && (
          <Pills>
            <Pill href={`/admin/financeiro${qs({ tab: "despesas", periodo, categoria })}`}>Cancelar edição</Pill>
          </Pills>
        )}
      </Msg>
    </Feed>
  );
}

// ---------------------------------------------------------------------------
// DRE
// ---------------------------------------------------------------------------

async function Dre() {
  const { months, total } = await getDre();
  const cols = [...months, total];
  const cell = (v: number, neg?: boolean) => (v === 0 ? <span className="text-fg-3">—</span> : neg ? `(${money(v)})` : money(v));

  const active = months.filter((m) => m.gross > 0 || m.expenses > 0);
  const best = active.length ? active.reduce((x, y) => (y.profit > x.profit ? y : x)) : null;
  const worst = active.length ? active.reduce((x, y) => (y.profit < x.profit ? y : x)) : null;

  return (
    <Feed>
      <Msg id="dre" who={SPEAKERS.analista} d={0} wide>
        {active.length ? (
          <p>
            <b className="font-semibold">
              {total.profit >= 0 ? "Lucro" : "Prejuízo"} acumulado de {money(Math.abs(total.profit))} nos últimos 12 meses
              {total.margin != null ? `, margem de ${percent(total.margin)}` : ""}.
            </b>{" "}
            Receita bruta de {money(total.gross)} contra {money(total.expenses)} de despesas.
            {best && worst && best !== worst
              ? ` O melhor mês foi ${best.label} (${money(best.profit)}) e o mais apertado, ${worst.label} (${money(worst.profit)}).`
              : ""}
          </p>
        ) : (
          <p>
            <b className="font-semibold">Ainda sem movimento nos últimos 12 meses.</b> A DRE se monta sozinha com as receitas e despesas lançadas.
          </p>
        )}
        <Pills>
          <Pill href="/admin/financeiro?tab=receitas">Ver receitas</Pill>
          <Pill href="/admin/financeiro?tab=despesas">Ver despesas</Pill>
        </Pills>
        <Attach className="overflow-hidden px-0 py-0">
          <div className="overflow-x-auto py-2">
            <table className="w-full min-w-[1100px] border-collapse text-[12.5px] tabular-nums [&_td]:whitespace-nowrap [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-2.5 [&_td]:text-right [&_th]:px-3 [&_th]:py-2 [&_th]:text-right [&_th]:text-[12px] [&_th]:font-medium [&_th]:text-fg-2">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-card !text-left">Conta</th>
                  {cols.map((c) => (
                    <th key={c.key} className={c.key === "total" ? "sticky right-0 z-10 bg-card !font-semibold !text-ink" : ""}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <DreRow label="Receita bruta" strong cols={cols.map((c) => cell(c.gross))} />
                <DreRow label="(−) Taxas de gateway" muted cols={cols.map((c) => cell(c.fees, true))} />
                <DreRow label="(=) Receita líquida" strong cols={cols.map((c) => cell(c.netRevenue))} />
                {EXPENSE_CATEGORIES.map((cat) => (
                  <DreRow
                    key={cat}
                    label={`(−) ${EXPENSE_CATEGORY_LABEL[cat]}`}
                    muted
                    indent
                    cols={cols.map((c) => cell(c.expensesByCategory[cat] ?? 0, true))}
                  />
                ))}
                <DreRow label="(−) Total de despesas" cols={cols.map((c) => cell(c.expenses, true))} />
                <DreRow
                  label="(=) Lucro líquido"
                  strong
                  highlight
                  cols={cols.map((c) => (
                    <span key={c.key} className={c.profit >= 0 ? "text-[#2e7d4f]" : "text-coral"}>
                      {money(c.profit)}
                    </span>
                  ))}
                />
                <DreRow
                  label="Margem líquida"
                  muted
                  cols={cols.map((c) => (c.margin == null ? <span key={c.key} className="text-fg-3">—</span> : percent(c.margin)))}
                />
              </tbody>
            </table>
          </div>
        </Attach>
        <p className="mt-2 px-1 text-[12px] text-fg-2">Role a tabela para os lados · a última coluna é o total do ano.</p>
      </Msg>
    </Feed>
  );
}

function DreRow({
  label,
  cols,
  strong,
  muted,
  indent,
  highlight,
}: {
  label: string;
  cols: React.ReactNode[];
  strong?: boolean;
  muted?: boolean;
  indent?: boolean;
  highlight?: boolean;
}) {
  return (
    <tr className={cn(highlight && "bg-mint-soft/60", strong ? "font-semibold text-ink" : muted ? "text-fg-2" : "text-fg")}>
      <td className={cn("sticky left-0 z-10 !text-left", highlight ? "bg-mint-soft" : "bg-card", indent && "!pl-6")}>{label}</td>
      {cols.map((c, i) => (
        <td key={i} className={i === cols.length - 1 ? cn("sticky right-0 z-10 border-l border-l-line font-semibold", highlight ? "bg-mint-soft" : "bg-sunken") : undefined}>
          {c}
        </td>
      ))}
    </tr>
  );
}
