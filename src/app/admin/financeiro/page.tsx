import type { Metadata } from "next";
import Link from "next/link";
import { Download, Filter, Pencil, Plus, Repeat } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader, Table } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { Input, Select } from "@/components/ui/field";
import { Button, buttonClass } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/admin/action-form";
import { Kpi, Pager, StatusBadge, qs, sp } from "@/components/admin/bits";
import { DonutChart } from "@/components/admin/charts";
import { DeleteExpense, ExpenseForm, ManualRevenueForm } from "@/components/admin/finance-forms";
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
  VIVID,
  type ExpenseCategory,
  type TransactionStatus,
  type TransactionType,
} from "@/lib/constants";
import { date, dateTime, money, percent } from "@/lib/format";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import {
  cancelTransaction,
  createManualRevenue,
  deleteExpense,
  markTransactionPaid,
  refundTransaction,
  saveExpense,
} from "./actions";

export const metadata: Metadata = { title: "Financeiro" };

const TABS = [
  { key: "receitas", label: "Receitas" },
  { key: "despesas", label: "Despesas" },
  { key: "dre", label: "DRE" },
] as const;

const METHOD_LABEL: Record<string, string> = { PIX: "PIX", CARD: "Cartão", BOLETO: "Boleto", MANUAL: "Manual" };

const EXPENSE_COLORS: Record<string, string> = {
  INFRA: VIVID.sky,
  MARKETING: VIVID.pink,
  PESSOAL: VIVID.lavender,
  TAXAS: VIVID.amber,
  IMPOSTOS: VIVID.coral,
  OUTROS: VIVID.bone,
};

export default async function FinancePage({ searchParams }: PageProps<"/admin/financeiro">) {
  const params = await searchParams;
  const tab = TABS.find((t) => t.key === sp(params.tab))?.key ?? "receitas";

  return (
    <div className="grid grid-cols-1 gap-7">
      <PageHeader
        eyebrow="Visão geral"
        title="Financeiro"
        description="Livro-caixa da plataforma: cada real que entra (destaques, assinaturas) e que sai (despesas)."
        actions={
          <Segmented
            className="bg-card shadow-mat ring-[.5px] ring-line-2"
            items={TABS.map((t) => ({ label: t.label, href: `/admin/financeiro?tab=${t.key}`, active: tab === t.key }))}
          />
        }
      />
      {tab === "receitas" && <Revenues params={params} />}
      {tab === "despesas" && <Expenses params={params} />}
      {tab === "dre" && <Dre />}
    </div>
  );
}

type Params = Record<string, string | string[] | undefined>;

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
  const filterQs = { ...f };
  const hasCustomDates = Boolean(f.de || f.ate);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Recebido (pago)" value={money(totals.paid)} accent={VIVID.mint} hint={`${totals.byStatus.PAID?.count ?? 0} transações`} />
        <Kpi label="Taxas" value={money(totals.fees)} accent={VIVID.lavender} hint={totals.paid ? `${percent(totals.fees / totals.paid)} do recebido` : undefined} />
        <Kpi label="Líquido" value={money(totals.net)} accent={VIVID.amber} hint="pago − taxas" />
        <Kpi
          label="Pendente / estornado"
          value={money(totals.byStatus.PENDING?.amount ?? 0)}
          accent={VIVID.coral}
          hint={`${money(totals.byStatus.REFUNDED?.amount ?? 0)} estornados`}
        />
      </div>

      <Card>
        <CardBody className="grid grid-cols-1 gap-4">
          <form method="get" className="grid grid-cols-2 gap-3 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
            <input type="hidden" name="tab" value="receitas" />
            <Select name="periodo" defaultValue={hasCustomDates ? "" : f.periodo} aria-label="Período">
              {hasCustomDates && <option value="">Datas personalizadas</option>}
              {PERIOD_KEYS.map((k) => (
                <option key={k} value={k}>
                  {PERIOD_LABEL[k]}
                </option>
              ))}
            </Select>
            <Select name="tipo" defaultValue={f.tipo ?? ""} aria-label="Tipo">
              <option value="">Todos os tipos</option>
              {TRANSACTION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TRANSACTION_TYPE_LABEL[t]}
                </option>
              ))}
            </Select>
            <Select name="status" defaultValue={f.status ?? ""} aria-label="Status">
              <option value="">Todos os status</option>
              {TRANSACTION_STATUS.map((t) => (
                <option key={t} value={t}>
                  {TRANSACTION_STATUS_LABEL[t]}
                </option>
              ))}
            </Select>
            <Select name="metodo" defaultValue={f.metodo ?? ""} aria-label="Método">
              <option value="">Todos os métodos</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {METHOD_LABEL[m]}
                </option>
              ))}
            </Select>
            <div className="hidden lg:block" />
            <Input name="loja" defaultValue={f.loja} placeholder="Buscar loja ou descrição…" className="col-span-2" />
            <Input type="date" name="de" defaultValue={f.de} aria-label="De" title="De" />
            <Input type="date" name="ate" defaultValue={f.ate} aria-label="Até" title="Até" />
            <div className="flex gap-2 col-span-2 lg:col-span-1">
              <Button type="submit" className="flex-1 lg:flex-none">
                <Filter className="size-4" /> Filtrar
              </Button>
            </div>
          </form>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t-[.5px] border-line pt-4">
            <p className="text-[13px] text-fg-3">
              {totals.count} transaç{totals.count === 1 ? "ão" : "ões"} ·{" "}
              <Link href="/admin/financeiro?tab=receitas" className="hover:text-fg">
                limpar filtros
              </Link>
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href={`/admin/financeiro/export${qs(filterQs)}`}
                className={buttonClass("outline", "sm")}
                download
              >
                <Download className="size-3.5" /> Exportar CSV
              </a>
            </div>
          </div>
        </CardBody>
      </Card>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <CardBody>
            <EmptyState title="Nenhuma transação" description="Ajuste os filtros ou o período para ver mais lançamentos." />
          </CardBody>
        ) : (
          <Table className="pt-4">
            <thead>
              <tr>
                <th>Data</th>
                <th>Descrição</th>
                <th>Tipo</th>
                <th>Método</th>
                <th>Status</th>
                <th className="text-right">Valor</th>
                <th className="text-right">Taxa</th>
                <th className="text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap font-mono text-[12px] text-fg-2">{dateTime(t.paidAt ?? t.createdAt)}</td>
                  <td className="max-w-[280px]">
                    <div className="truncate font-medium">{t.store ? <Link href={`/admin/lojas/${t.store.id}`} className="hover:underline">{t.store.name}</Link> : "Plataforma"}</div>
                    <div className="truncate text-[12px] text-fg-3">{t.description || t.promotion?.title || "—"}</div>
                  </td>
                  <td>
                    <Badge tone={t.type === "AD" ? "amber" : t.type === "SUBSCRIPTION" ? "lavender" : "neutral"}>
                      {TRANSACTION_TYPE_LABEL[t.type as TransactionType] ?? t.type}
                    </Badge>
                  </td>
                  <td className="text-fg-2">{METHOD_LABEL[t.method] ?? t.method}</td>
                  <td>
                    <StatusBadge status={t.status} label={TRANSACTION_STATUS_LABEL[t.status as TransactionStatus] ?? t.status} />
                  </td>
                  <td className={cn("text-right font-semibold tabular-nums", t.status === "REFUNDED" && "text-fg-3 line-through")}>
                    {money(t.amount)}
                  </td>
                  <td className="text-right tabular-nums text-fg-3">{t.fee ? money(t.fee) : "—"}</td>
                  <td>
                    <div className="flex justify-end gap-1.5">
                      {(t.status === "PENDING" || t.status === "FAILED") && (
                        <>
                          <ActionButton action={markTransactionPaid} fields={{ id: t.id }} variant="secondary">
                            Marcar pago
                          </ActionButton>
                          <ActionButton action={cancelTransaction} fields={{ id: t.id }} variant="ghost" confirm="Cancelar cobrança?">
                            Cancelar
                          </ActionButton>
                        </>
                      )}
                      {t.status === "PAID" && (
                        <ActionButton action={refundTransaction} fields={{ id: t.id }} variant="ghost" confirm={`Estornar ${money(t.amount)}?`} confirmLabel="Estornar">
                          Estornar
                        </ActionButton>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-[.5px] border-line-2 bg-sunken/60 [&_td]:py-3.5 [&_td]:font-semibold">
                <td colSpan={5} className="px-4 text-[13px]">
                  Totais do filtro · <span className="font-normal text-fg-3">pago {money(totals.paid)} · líquido {money(totals.net)}</span>
                </td>
                <td className="px-4 text-right tabular-nums">{money(totals.amount)}</td>
                <td className="px-4 text-right tabular-nums text-fg-2">{money(totals.fees)}</td>
                <td />
              </tr>
            </tfoot>
          </Table>
        )}
        <div className="px-5 pb-4">
          <Pager page={page} pages={pages} hrefFor={(p) => `/admin/financeiro${qs({ tab: "receitas", ...filterQs, page: p })}`} />
        </div>
      </Card>

      <details className="group rounded-3xl border-[.5px] border-line-2 bg-card shadow-mat">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 sm:p-6">
          <span>
            <span className="font-display text-lg font-semibold tracking-tight">Lançar receita avulsa</span>
            <span className="block text-[13px] text-fg-3">Patrocínios, parcerias e outras entradas fora do app (tipo “Outros”).</span>
          </span>
          <span className="grid grid-cols-1 size-9 place-items-center rounded-full bg-sunken text-fg-2 shadow-hi transition-transform group-open:rotate-45">
            <Plus className="size-4" />
          </span>
        </summary>
        <div className="px-5 pb-6 sm:px-6">
          <ManualRevenueForm action={createManualRevenue} />
        </div>
      </details>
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

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid grid-cols-1 min-w-0 content-start gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            size="sm"
            className="bg-card ring-[.5px] ring-line-2"
            items={PERIOD_KEYS.map((k) => ({
              label: PERIOD_LABEL[k],
              href: `/admin/financeiro${qs({ tab: "despesas", periodo: k, categoria })}`,
              active: periodo === k,
            }))}
          />
          <Segmented
            size="sm"
            className="bg-card ring-[.5px] ring-line-2"
            items={[
              { label: "Todas", href: `/admin/financeiro${qs({ tab: "despesas", periodo })}`, active: !categoria },
              ...EXPENSE_CATEGORIES.map((c) => ({
                label: EXPENSE_CATEGORY_LABEL[c],
                href: `/admin/financeiro${qs({ tab: "despesas", periodo, categoria: c })}`,
                active: categoria === c,
              })),
            ]}
          />
        </div>

        <Card className="overflow-hidden">
          <CardHeader>
            <div>
              <div className="eyebrow mb-1.5 !text-[10.5px] !text-fg-3">{PERIOD_LABEL[periodo as keyof typeof PERIOD_LABEL] ?? periodo}</div>
              <CardTitle className="text-xl">{money(total)} em despesas</CardTitle>
            </div>
            <Badge tone="sky">
              <Repeat className="size-3" /> {recurring.length} recorrentes
            </Badge>
          </CardHeader>
          {rows.length === 0 ? (
            <CardBody>
              <EmptyState title="Nenhuma despesa" description="Lance a primeira despesa no formulário ao lado." />
            </CardBody>
          ) : (
            <Table className="pt-4 [&_table]:min-w-[480px]">
              <thead>
                <tr>
                  <th>Despesa</th>
                  <th>Categoria</th>
                  <th className="text-right">Valor</th>
                  <th className="w-px" />
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} className={cn(editId === e.id && "bg-hover")}>
                    <td className="max-w-[300px]">
                      <div className="flex items-center gap-1.5 font-medium">
                        <span className="truncate">{e.description}</span>
                        {e.recurring && <Repeat className="size-3 shrink-0 text-sky" aria-label="Recorrente" />}
                      </div>
                      <div className="truncate text-[12px] text-fg-3">
                        <span className="font-mono">{date(e.date, { day: "2-digit", month: "short", year: "2-digit" })}</span>
                        {e.notes && ` · ${e.notes}`}
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-fg-2">
                        <i className="size-2 rounded-full" style={{ background: EXPENSE_COLORS[e.category] }} />
                        {EXPENSE_CATEGORY_LABEL[e.category as ExpenseCategory] ?? e.category}
                      </span>
                    </td>
                    <td className="whitespace-nowrap text-right font-semibold tabular-nums">{money(e.amount)}</td>
                    <td className="!pl-0">
                      <div className="flex justify-end gap-0.5">
                        <Link
                          href={`/admin/financeiro${qs({ tab: "despesas", periodo, categoria, edit: e.id })}`}
                          scroll={false}
                          aria-label="Editar"
                          className="grid size-8 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
                        >
                          <Pencil className="size-3.5" />
                        </Link>
                        <DeleteExpense action={deleteExpense} id={e.id} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 content-start gap-4">
        <Card>
          <CardHeader>
            <CardTitle>{editing ? "Editar despesa" : "Nova despesa"}</CardTitle>
          </CardHeader>
          <CardBody>
            <ExpenseForm action={saveExpense} expense={editing} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Por categoria</CardTitle>
          </CardHeader>
          <CardBody className="grid grid-cols-1 gap-5">
            <DonutChart
              centerLabel="Despesas"
              data={byCategory.map((c) => ({
                label: EXPENSE_CATEGORY_LABEL[c.key as ExpenseCategory] ?? c.key,
                value: c.amount,
                color: EXPENSE_COLORS[c.key] ?? VIVID.bone,
              }))}
            />
            <ul className="grid grid-cols-1 gap-2 text-[13px]">
              {byCategory.map((c) => (
                <li key={c.key} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-fg-2">
                    <i className="size-2.5 rounded-[4px]" style={{ background: EXPENSE_COLORS[c.key] ?? VIVID.bone }} />
                    {EXPENSE_CATEGORY_LABEL[c.key as ExpenseCategory] ?? c.key}
                  </span>
                  <span className="tabular-nums">
                    <b className="font-semibold">{money(c.amount)}</b>
                    <span className="ml-2 font-mono text-[11px] text-fg-3">{percent(c.share)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// DRE
// ---------------------------------------------------------------------------

async function Dre() {
  const { months, total } = await getDre();
  const cols = [...months, total];
  const cell = (v: number, neg?: boolean) => (v === 0 ? <span className="text-fg-3">—</span> : neg ? `(${money(v)})` : money(v));

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex-wrap">
        <div>
          <div className="eyebrow mb-1.5 !text-[10.5px] !text-fg-3">Demonstração do resultado · últimos 12 meses</div>
          <CardTitle className="text-xl">DRE simplificada</CardTitle>
        </div>
        <div className="text-right">
          <div className="eyebrow !text-[10px] !text-fg-3">Lucro acumulado</div>
          <div className={cn("font-display text-2xl font-bold tracking-[-0.04em]", total.profit >= 0 ? "text-mint" : "text-coral")}>
            {money(total.profit)}
          </div>
        </div>
      </CardHeader>
      <div className="overflow-x-auto pb-2 pt-4">
        <table className="w-full min-w-[1200px] border-collapse text-[12.5px] tabular-nums [&_td]:whitespace-nowrap [&_td]:border-t-[.5px] [&_td]:border-line [&_td]:px-3 [&_td]:py-2.5 [&_td]:text-right [&_th]:px-3 [&_th]:pb-2.5 [&_th]:text-right [&_th]:font-mono [&_th]:text-[10.5px] [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-[.1em] [&_th]:text-fg-3">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-card !text-left">Conta</th>
              {cols.map((c) => (
                <th key={c.key} className={c.key === "total" ? "sticky right-0 z-10 bg-card !text-fg-2" : ""}>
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
                <span key={c.key} className={c.profit >= 0 ? "text-mint" : "text-coral"}>
                  {money(c.profit)}
                </span>
              ))}
            />
            <DreRow label="Margem líquida" muted cols={cols.map((c) => (c.margin == null ? <span key={c.key} className="text-fg-3">—</span> : percent(c.margin)))} />
          </tbody>
        </table>
      </div>
    </Card>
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
    <tr className={cn(highlight && "bg-sunken/70", strong && "font-semibold", muted && "text-fg-2")}>
      <td className={cn("sticky left-0 z-10 !text-left", highlight ? "bg-sunken" : "bg-card", indent && "!pl-6")}>{label}</td>
      {cols.map((c, i) => (
        <td key={i} className={i === cols.length - 1 ? "sticky right-0 z-10 border-l-[.5px] border-l-line bg-raised font-semibold" : undefined}>
          {c}
        </td>
      ))}
    </tr>
  );
}
