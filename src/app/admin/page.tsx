import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BadgePercent,
  CalendarClock,
  CircleDollarSign,
  Megaphone,
  Receipt,
  Repeat,
  Store,
  TrendingUp,
  Undo2,
  Wallet,
  Sparkles,
  CreditCard,
} from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle, Sunken } from "@/components/ui/card";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { StatCard } from "@/components/ui/stat-card";
import { Badge } from "@/components/ui/badge";
import { StoreLogo } from "@/components/brand/store-visuals";
import { CashflowChart, ChartLegend } from "@/components/admin/charts";
import { Delta, Kpi, Meter, SectionTitle, kpiMoney, sp } from "@/components/admin/bits";
import { getOverview } from "@/lib/queries/admin";
import { PERIOD_KEYS, PERIOD_LABEL, compare } from "@/lib/finance";
import { AD_TYPE_LABEL, type AdType, VIVID } from "@/lib/constants";
import { money, number, percent, relative } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Caixa" };

const AD_COLORS: Record<string, string> = {
  HOME_HERO: VIVID.amber,
  HOME_FEATURED: VIVID.lavender,
  CATEGORY_TOP: VIVID.sky,
  SEARCH_TOP: VIVID.pink,
};

export default async function AdminCashPage({ searchParams }: PageProps<"/admin">) {
  const params = await searchParams;
  const o = await getOverview(sp(params.periodo));
  const { summary: s, kpis, period } = o;
  const compareHint = period.compareLabel ?? "desde o início";

  const source = (k: string) => o.bySource.find((b) => b.key === k) ?? { count: 0, amount: 0, share: 0 };
  const ad = source("AD");
  const subs = source("SUBSCRIPTION");
  const other = source("OTHER");

  const maxAdType = Math.max(1, ...o.byAdType.map((b) => b.amount));
  const maxSeries = o.series.some((p) => p.revenue > 0 || p.expenses > 0);
  const profitPositive = s.profit >= 0;

  return (
    <div className="grid grid-cols-1 gap-8">
      <PageHeader
        eyebrow="Caixa da plataforma"
        title="Visão geral"
        description={`Receitas, despesas e lucro do RinoShop — ${period.label.toLowerCase()}${period.compareLabel ? `, ${period.compareLabel}` : ""}.`}
      />
      <div className="-mt-3 min-w-0">
        <Segmented
          className="bg-card shadow-mat ring-[.5px] ring-line-2"
          items={PERIOD_KEYS.map((k) => ({
            label: PERIOD_LABEL[k],
            href: k === "mes" ? "/admin" : `/admin?periodo=${k}`,
            active: period.key === k,
          }))}
        />
      </div>

      {/* Lucro + KPIs principais */}
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-[1.15fr_1fr]">
        <div className="relative overflow-hidden rounded-[28px] border-[.5px] border-line-2 bg-card p-6 shadow-mat sm:p-7">
          <div
            className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full opacity-30 blur-3xl"
            style={{ background: profitPositive ? VIVID.mint : VIVID.coral }}
          />
          <div className="relative flex items-center gap-2">
            <span className="grid grid-cols-1 size-7 place-items-center rounded-full bg-sunken text-mint [&_svg]:size-3.5">
              <TrendingUp />
            </span>
            <span className="eyebrow !text-[11px]">Lucro líquido</span>
            <span className="ml-auto">
              <Delta change={kpis.profit.change} />
            </span>
          </div>
          <div
            className={cn(
              "relative mt-5 font-display text-[44px] font-bold leading-none tracking-[-0.05em] sm:text-[60px]",
              profitPositive ? "text-fg" : "text-coral",
            )}
          >
            {money(s.profit)}
          </div>
          <p className="relative mt-2 text-[13px] text-fg-3">
            {s.margin != null ? (
              <>
                Margem de <b className="text-fg-2">{percent(s.margin)}</b> sobre a receita bruta ·{" "}
              </>
            ) : null}
            {compareHint}
          </p>
          <Sunken className="relative mt-6 grid gap-2 p-4 font-mono text-[12.5px]">
            <Line label="Receita bruta" value={money(s.gross)} />
            <Line label="(−) Taxas de gateway" value={`− ${money(s.fees)}`} muted />
            <Line label="(−) Despesas" value={`− ${money(s.expenses)}`} muted />
            <div className="border-t-[.5px] border-line pt-2">
              <Line label="(=) Lucro líquido" value={money(s.profit)} strong tone={profitPositive ? "text-mint" : "text-coral"} />
            </div>
          </Sunken>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Kpi
            label="Receita bruta"
            icon={<CircleDollarSign />}
            accent={VIVID.mint}
            value={kpiMoney(s.gross)}
            delta={<Delta change={kpis.gross.change} />}
            hint={`${number(s.paidCount)} pagamentos`}
          />
          <Kpi
            label="Taxas de gateway"
            icon={<BadgePercent />}
            accent={VIVID.lavender}
            value={kpiMoney(s.fees)}
            delta={<Delta change={kpis.fees.change} invert />}
            hint={s.gross ? `${(s.fees / s.gross * 100).toFixed(1).replace(".", ",")}% da receita` : undefined}
          />
          <Kpi
            label="Despesas"
            icon={<Receipt />}
            accent={VIVID.coral}
            value={kpiMoney(s.expenses)}
            delta={<Delta change={kpis.expenses.change} invert />}
            hint={<Link href="/admin/financeiro?tab=despesas" className="hover:text-fg">ver lançamentos</Link>}
          />
          <Kpi
            label="Margem"
            icon={<Sparkles />}
            accent={VIVID.amber}
            value={s.margin != null ? percent(s.margin) : "—"}
            delta={<Delta change={undefined} pp={kpis.marginDeltaPp} />}
            hint="lucro ÷ receita"
          />
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="MRR"
          icon={<Repeat />}
          value={money(o.mrr)}
          hint={o.paidSubs ? `${o.paidSubs} assinaturas pagas` : "cobrança ainda gratuita"}
        />
        <Kpi
          label="Ticket médio"
          icon={<Megaphone />}
          value={s.avgAdTicket != null ? money(s.avgAdTicket) : "—"}
          delta={s.avgAdTicket != null ? <Delta change={kpis.avgAdTicket.change} /> : undefined}
          hint={`por destaque · ${number(s.adCount)} vendidos`}
        />
        <Kpi
          label="A receber"
          icon={<CalendarClock />}
          value={money(o.receivable.amount)}
          hint={
            <Link href="/admin/financeiro?status=PENDING&periodo=tudo" className="hover:text-fg">
              {o.receivable.count} pendente{o.receivable.count === 1 ? "" : "s"}
            </Link>
          }
        />
        <Kpi
          label="Estornos"
          icon={<Undo2 />}
          value={money(s.refunded)}
          hint={`${s.refundedCount} no período (já fora da receita)`}
        />
      </section>

      {/* Origem da receita */}
      <section>
        <SectionTitle
          action={
            <Link href="/admin/financeiro" className="inline-flex items-center gap-1 text-[13px] text-fg-3 hover:text-fg">
              Ver transações <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          De onde vem o dinheiro
        </SectionTitle>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard
            label="Destaques / anúncios"
            icon={<Megaphone />}
            color={VIVID.amber}
            value={kpiMoney(ad.amount)}
            caption={
              o.previous ? (
                <span className="inline-flex items-center gap-1.5">
                  <Delta change={compare(ad.amount, o.previous.adGross).change} onColor /> vs. período anterior
                </span>
              ) : (
                "Banners, vitrines e topo de busca"
              )
            }
            rows={[
              { label: "Quantidade", value: number(ad.count) },
              { label: "% do total", value: percent(ad.share) },
              { label: "Valor", value: money(ad.amount) },
            ]}
          />
          <StatCard
            label="Assinaturas"
            icon={<CreditCard />}
            color={VIVID.lavender}
            value={kpiMoney(subs.amount)}
            caption={o.mrr ? `MRR ${money(o.mrr)}` : "Planos grátis no lançamento"}
            rows={[
              { label: "Quantidade", value: number(subs.count) },
              { label: "% do total", value: percent(subs.share) },
              { label: "Valor", value: money(subs.amount) },
            ]}
          />
          <StatCard
            label="Outros"
            icon={<Wallet />}
            color={VIVID.bone}
            value={kpiMoney(other.amount)}
            caption="Receitas avulsas / manuais"
            rows={[
              { label: "Quantidade", value: number(other.count) },
              { label: "% do total", value: percent(other.share) },
              { label: "Valor", value: money(other.amount) },
            ]}
          />
        </div>
      </section>

      {/* Gráfico 12 meses */}
      <Card>
        <CardHeader className="flex-wrap">
          <div>
            <div className="eyebrow mb-1.5 !text-[10.5px] !text-fg-3">Últimos 12 meses</div>
            <CardTitle className="text-xl">Receita × despesas</CardTitle>
          </div>
          <ChartLegend
            items={[
              { label: "Receita bruta", color: VIVID.mint },
              { label: "Despesas", color: VIVID.coral },
              { label: "Lucro líquido", color: VIVID.amber, line: true },
            ]}
          />
        </CardHeader>
        <CardBody className="pt-4">
          {maxSeries ? (
            <CashflowChart data={o.series} />
          ) : (
            <EmptyState title="Sem movimento ainda" description="Assim que entrarem receitas ou despesas, o gráfico aparece aqui." />
          )}
        </CardBody>
      </Card>

      {/* Destaques por tipo + top lojas */}
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <div className="eyebrow mb-1.5 !text-[10.5px] !text-fg-3">{period.label}</div>
              <CardTitle>Receita por tipo de destaque</CardTitle>
            </div>
          </CardHeader>
          <CardBody className="grid grid-cols-1 gap-4">
            {o.byAdType.map((b) => (
              <div key={b.key} className="grid grid-cols-1 gap-1.5">
                <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
                  <span className="flex min-w-0 items-center gap-2">
                    <i className="size-2.5 shrink-0 rounded-[4px]" style={{ background: AD_COLORS[b.key] ?? VIVID.bone }} />
                    <span className="truncate">{AD_TYPE_LABEL[b.key as AdType] ?? b.key}</span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {money(b.amount)}
                    <span className="ml-2 font-mono text-[11px] font-normal text-fg-3">
                      {b.count}× · {percent(b.share)}
                    </span>
                  </span>
                </div>
                <Meter value={b.amount / maxAdType} color={AD_COLORS[b.key] ?? VIVID.bone} />
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <div className="eyebrow mb-1.5 !text-[10.5px] !text-fg-3">{period.label}</div>
              <CardTitle>Lojas que mais investiram</CardTitle>
            </div>
          </CardHeader>
          <CardBody>
            {o.topStores.length === 0 ? (
              <p className="py-6 text-center text-sm text-fg-3">Nenhuma compra no período.</p>
            ) : (
              <ol className="grid grid-cols-1 gap-1">
                {o.topStores.map((t, i) => (
                  <li key={t.key}>
                    <Link
                      href={`/admin/lojas/${t.key}`}
                      className="flex items-center gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-hover"
                    >
                      <span className="w-4 text-center font-mono text-[11px] text-fg-3">{i + 1}</span>
                      <StoreLogo name={t.store?.name ?? "?"} logoUrl={t.store?.logoUrl} color={t.store?.brandColor} size={36} />
                      <span className="grid grid-cols-1 min-w-0 flex-1 leading-tight">
                        <b className="truncate text-[14px] font-semibold">{t.store?.name ?? "Loja removida"}</b>
                        <small className="truncate text-[12px] text-fg-3">
                          {t.store?.category.name} · {t.count} compra{t.count === 1 ? "" : "s"}
                        </small>
                      </span>
                      <span className="text-right">
                        <b className="block text-[14px] tabular-nums">{money(t.amount)}</b>
                        <small className="font-mono text-[11px] text-fg-3">{percent(t.share)} do total</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      </section>

      {/* Pendências + saúde */}
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <Card className={cn(o.pendingStoreCount + o.pendingPromoCount > 0 && "ring-1 ring-coral/40")}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="size-4 text-coral" /> Ações pendentes
            </CardTitle>
            <Badge tone={o.pendingStoreCount + o.pendingPromoCount ? "coral" : "mint"}>
              {o.pendingStoreCount + o.pendingPromoCount || "tudo em dia"}
            </Badge>
          </CardHeader>
          <CardBody className="grid grid-cols-1 gap-4">
            <PendingGroup
              title="Lojas aguardando aprovação"
              count={o.pendingStoreCount}
              href="/admin/lojas?status=PENDING"
              items={o.pendingStores.map((p) => ({
                id: p.id,
                href: `/admin/lojas/${p.id}`,
                title: p.name,
                meta: `${p.category.name} · ${relative(p.createdAt)}`,
              }))}
            />
            <PendingGroup
              title="Destaques aguardando análise"
              count={o.pendingPromoCount}
              href="/admin/destaques"
              items={o.pendingPromos.map((p) => ({
                id: p.id,
                href: "/admin/destaques",
                title: p.title,
                meta: `${p.store.name} · ${money(p.amount)}`,
              }))}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Saúde da plataforma</CardTitle>
          </CardHeader>
          <CardBody className="grid grid-cols-1 gap-4">
            <div className="grid grid-cols-3 gap-2">
              <Mini label="Ativas" value={o.health.stores.ACTIVE} tone="text-mint" />
              <Mini label="Pendentes" value={o.health.stores.PENDING} tone="text-amber" />
              <Mini label="Suspensas" value={o.health.stores.SUSPENDED} tone="text-coral" />
            </div>
            <div className="grid grid-cols-1 gap-2 text-[13.5px]">
              <Row label="Consumidores" value={number(o.health.users.CUSTOMER)} />
              <Row label="Empresários" value={number(o.health.users.MERCHANT)} />
              <Row label="Administradores" value={number(o.health.users.ADMIN)} />
              <div className="my-1 border-t-[.5px] border-line" />
              <Row label={`Novos usuários · ${period.label.toLowerCase()}`} value={`+${number(o.health.newUsers)}`} />
              <Row label={`Novas lojas · ${period.label.toLowerCase()}`} value={`+${number(o.health.newStores)}`} />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Vagas de destaque</CardTitle>
            <Badge tone="mint">
              <Store className="size-3" /> {o.health.live} no ar
            </Badge>
          </CardHeader>
          <CardBody className="grid grid-cols-1 gap-4">
            {o.health.slots.map((sl) => (
              <div key={sl.id} className="grid grid-cols-1 gap-1.5">
                <div className="flex items-baseline justify-between gap-2 text-[13.5px]">
                  <span className="truncate">{sl.name}</span>
                  <span className="shrink-0 font-mono text-[12px] text-fg-2">
                    {sl.used}/{sl.max}
                  </span>
                </div>
                <Meter
                  value={sl.occupancy}
                  color={sl.occupancy >= 1 ? VIVID.coral : sl.occupancy >= 0.6 ? VIVID.amber : VIVID.mint}
                />
              </div>
            ))}
            <Link href="/admin/destaques" className="inline-flex items-center gap-1 text-[13px] text-fg-3 hover:text-fg">
              Gerenciar destaques <ArrowRight className="size-3.5" />
            </Link>
          </CardBody>
        </Card>
      </section>
    </div>
  );
}

function Line({ label, value, muted, strong, tone }: { label: string; value: string; muted?: boolean; strong?: boolean; tone?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={muted ? "text-fg-3" : "text-fg-2"}>{label}</span>
      <span className={cn("tabular-nums", strong ? "text-[14px] font-semibold" : "", tone ?? (muted ? "text-fg-2" : "text-fg"))}>{value}</span>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <Sunken className="px-3 py-2.5">
      <div className={cn("font-display text-2xl font-bold tracking-[-0.04em]", tone)}>{number(value)}</div>
      <div className="text-[11.5px] text-fg-3">{label}</div>
    </Sunken>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-fg-2">{label}</span>
      <b className="font-semibold tabular-nums">{value}</b>
    </div>
  );
}

function PendingGroup({
  title,
  count,
  href,
  items,
}: {
  title: string;
  count: number;
  href: string;
  items: { id: string; href: string; title: string; meta: string }[];
}) {
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <Link href={href} className="flex items-center justify-between gap-2 text-[13px] font-medium text-fg-2 hover:text-fg">
        {title}
        <span className="flex items-center gap-1 font-mono text-[12px]">
          {count} <ArrowRight className="size-3.5" />
        </span>
      </Link>
      {items.length === 0 ? (
        <p className="rounded-xl bg-sunken px-3 py-2 text-[12.5px] text-fg-3">Nada por aqui. ✓</p>
      ) : (
        items.map((it) => (
          <Link key={it.id} href={it.href} className="grid grid-cols-1 rounded-xl bg-sunken px-3 py-2 leading-tight transition-colors hover:bg-raised">
            <b className="truncate text-[13px] font-semibold">{it.title}</b>
            <small className="truncate text-[11.5px] text-fg-3">{it.meta}</small>
          </Link>
        ))
      )}
    </div>
  );
}
