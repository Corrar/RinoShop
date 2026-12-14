import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Store,
} from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle, Sunken } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { StoreLogo } from "@/components/brand/store-visuals";
import { CashflowChart, ChartLegend } from "@/components/admin/charts";
import { Delta, Kpi, Meter, SectionTitle, kpiMoney, sp } from "@/components/admin/bits";
import { getOverview } from "@/lib/queries/admin";
import { requireAdmin } from "@/lib/auth";
import { Emoji } from "@/components/brand/emoji";
import { PERIOD_KEYS, PERIOD_LABEL, compare } from "@/lib/finance";
import { AD_TYPE_LABEL, type AdType } from "@/lib/constants";
import { money, number, percent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ChipLinks, PALETTE } from "@/components/painel/ui";

// página do mesmo segmento do layout: o template do admin não se aplica a ela
export const metadata: Metadata = { title: { absolute: "Caixa · Admin Vitraa" } };

const AD_COLORS: Record<string, string> = {
  HOME_HERO: PALETTE.amber,
  HOME_FEATURED: PALETTE.lavender,
  CATEGORY_TOP: PALETTE.sky,
  SEARCH_TOP: PALETTE.pink,
};

export default async function AdminCashPage({ searchParams }: PageProps<"/admin">) {
  const params = await searchParams;
  const [o, user] = await Promise.all([getOverview(sp(params.periodo)), requireAdmin()]);
  const { summary: s, kpis, period } = o;
  const compareHint = period.compareLabel ?? "desde o início";

  const source = (k: string) => o.bySource.find((b) => b.key === k) ?? { count: 0, amount: 0, share: 0 };
  const ad = source("AD");
  const subs = source("SUBSCRIPTION");
  const other = source("OTHER");

  const maxAdType = Math.max(1, ...o.byAdType.map((b) => b.amount));
  const maxSeries = o.series.some((p) => p.revenue > 0 || p.expenses > 0);

  const firstName = user.name.split(" ")[0];
  const actions = [
    o.pendingStoreCount > 0 && {
      href: o.pendingStoreCount === 1 && o.pendingStores[0] ? `/admin/lojas/${o.pendingStores[0].id}` : "/admin/lojas?status=PENDING",
      emoji: "🏪",
      title: `${o.pendingStoreCount} ${o.pendingStoreCount === 1 ? "loja aguardando aprovação" : "lojas aguardando aprovação"}`,
      caption: o.pendingStores.map((p) => p.name).join(", "),
    },
    o.pendingPromoCount > 0 && {
      href: "/admin/destaques",
      emoji: "📣",
      title: `${o.pendingPromoCount} ${o.pendingPromoCount === 1 ? "destaque para analisar" : "destaques para analisar"}`,
      caption: o.pendingPromos.map((p) => `${p.store.name} · ${money(p.amount)}`).join(", "),
    },
    o.receivable.count > 0 && {
      href: "/admin/financeiro?status=PENDING&periodo=tudo",
      emoji: "💳",
      title: `${money(o.receivable.amount)} a receber`,
      caption: `${o.receivable.count} pagamento${o.receivable.count === 1 ? "" : "s"} pendente${o.receivable.count === 1 ? "" : "s"}`,
    },
  ].filter(Boolean) as { href: string; emoji: string; title: string; caption: string }[];

  const origins = [
    { key: "AD", emoji: "📣", label: "Destaques e anúncios", hint: "Banners, vitrines e topo de busca", color: PALETTE.coral, b: ad, delta: o.previous ? compare(ad.amount, o.previous.adGross).change : undefined },
    { key: "SUBSCRIPTION", emoji: "💎", label: "Assinaturas", hint: o.mrr ? `MRR ${money(o.mrr)}` : "Planos grátis no lançamento", color: PALETTE.lavender, b: subs, delta: undefined },
    { key: "OTHER", emoji: "🧾", label: "Outros", hint: "Receitas avulsas e manuais", color: PALETTE.sky, b: other, delta: undefined },
  ];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-[22px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[28px]">
            Olá, {firstName}
            <Emoji char="👋" className="text-[24px] sm:text-[30px]" />
          </h1>
          <p className="mt-1 text-[14px] text-fg-2">
            Caixa do Vitraa · {period.label.toLowerCase()}
            {period.compareLabel ? `, ${period.compareLabel}` : ""}
          </p>
        </div>
        <ChipLinks
          className="-mx-4 px-4 sm:mx-0 sm:shrink-0 sm:px-0"
          items={PERIOD_KEYS.map((k) => ({
            label: PERIOD_LABEL[k],
            href: k === "mes" ? "/admin" : `/admin?periodo=${k}`,
            active: period.key === k,
          }))}
        />
      </header>

      {/* pendências primeiro, como a fila de tarefas do portal */}
      {actions.length > 0 ? (
        <section aria-labelledby="pra-fazer">
          <h2 id="pra-fazer" className="mb-2.5 flex items-center gap-2 text-[16px] font-semibold text-ink">
            Pra fazer agora
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-coral px-1.5 text-[11px] font-bold text-white">{actions.length}</span>
          </h2>
          <div className="stagger grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {actions.map((a) => (
              <Link
                key={a.href}
                href={a.href}
                className="group flex items-center gap-3 rounded-2xl border border-coral/25 bg-white p-3.5 transition-[border-color,box-shadow] hover:border-coral/50 hover:shadow-mat"
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-coral-soft">
                  <Emoji char={a.emoji} className="text-[24px]" />
                </span>
                <span className="grid min-w-0 flex-1 leading-tight">
                  <b className="text-[14px] font-semibold text-ink">{a.title}</b>
                  {a.caption && <small className="mt-0.5 truncate text-[12.5px] text-fg-2">{a.caption}</small>}
                </span>
                <ArrowRight className="size-4 shrink-0 text-coral transition-transform group-hover:translate-x-0.5" />
              </Link>
            ))}
          </div>
        </section>
      ) : (
        <p className="flex items-center gap-2.5 rounded-2xl bg-mint-soft px-4 py-3 text-[13.5px] font-medium text-[#2e7d4f]">
          <Emoji char="✅" className="text-[20px]" />
          Tudo em dia: nenhuma loja, destaque ou pagamento esperando você.
        </p>
      )}

      {/* Lucro + KPIs principais */}
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-[1.15fr_1fr]">
        <div
          className="relative isolate overflow-hidden rounded-2xl p-5 text-white sm:p-7"
          style={{ background: "linear-gradient(135deg, #EA1D2C 0%, #B3121F 100%)" }}
        >
          <span
            aria-hidden
            className="absolute inset-0 -z-10 opacity-50"
            style={{ backgroundImage: "radial-gradient(rgb(255 255 255 / .14) 1.4px, transparent 1.6px)", backgroundSize: "18px 18px" }}
          />
          <span
            aria-hidden
            className="absolute -right-10 -top-10 -z-10 size-[150px] rounded-full bg-white shadow-[inset_0_-10px_24px_rgb(0_0_0/.10)] sm:-right-8 sm:-top-8 sm:size-[190px]"
          />
          <Emoji char="💰" className="absolute right-3 top-3 -z-10 rotate-[-8deg] text-[64px] drop-shadow-[0_10px_12px_rgb(0_0_0/.25)] sm:right-6 sm:top-5 sm:text-[84px]" />

          <div className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[.06em] text-white/85">Lucro líquido</div>
          <div className="mt-2 max-w-[70%] text-[38px] font-extrabold leading-none tracking-[-0.025em] tabular-nums sm:text-[52px]">
            {money(s.profit)}
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-white/90 sm:pr-44">
            <Delta change={kpis.profit.change} onColor className="bg-white/20 text-white" />
            {s.margin != null && (
              <span>
                Margem de <b className="font-semibold text-white">{percent(s.margin)}</b>
              </span>
            )}
            <span className="text-white/75">{compareHint}</span>
          </p>
          <div className="mt-5 grid gap-2 rounded-xl bg-white/12 p-4 text-[13px] ring-1 ring-white/15 backdrop-blur-[2px]">
            <HeroLine label="Receita bruta" value={money(s.gross)} />
            <HeroLine label="(−) Taxas de gateway" value={`− ${money(s.fees)}`} muted />
            <HeroLine label="(−) Despesas" value={`− ${money(s.expenses)}`} muted />
            <div className="border-t border-white/20 pt-2">
              <HeroLine label="(=) Lucro líquido" value={money(s.profit)} strong />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <Kpi
            label="Receita bruta"
            emoji="📈"
            value={kpiMoney(s.gross)}
            delta={<Delta change={kpis.gross.change} />}
            hint={`${number(s.paidCount)} pagamentos`}
          />
          <Kpi
            label="Taxas de gateway"
            emoji="💳"
            value={kpiMoney(s.fees)}
            delta={<Delta change={kpis.fees.change} invert />}
            hint={s.gross ? `${(s.fees / s.gross * 100).toFixed(1).replace(".", ",")}% da receita` : undefined}
          />
          <Kpi
            label="Despesas"
            emoji="🧾"
            value={kpiMoney(s.expenses)}
            delta={<Delta change={kpis.expenses.change} invert />}
            hint={
              <Link href="/admin/financeiro?tab=despesas" className="font-medium text-coral hover:underline">
                ver lançamentos
              </Link>
            }
          />
          <Kpi
            label="Margem"
            emoji="🎯"
            value={s.margin != null ? percent(s.margin) : "—"}
            delta={<Delta change={undefined} pp={kpis.marginDeltaPp} />}
            hint="lucro ÷ receita"
          />
        </div>
      </section>

      <section className="stagger grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <Kpi
          label="MRR"
          emoji="🔁"
          value={money(o.mrr)}
          hint={o.paidSubs ? `${o.paidSubs} assinaturas pagas` : "cobrança ainda gratuita"}
        />
        <Kpi
          label="Ticket médio"
          emoji="🏷️"
          value={s.avgAdTicket != null ? money(s.avgAdTicket) : "—"}
          delta={s.avgAdTicket != null ? <Delta change={kpis.avgAdTicket.change} /> : undefined}
          hint={`por destaque · ${number(s.adCount)} vendidos`}
        />
        <Kpi
          label="A receber"
          emoji="📅"
          value={money(o.receivable.amount)}
          hint={
            <Link href="/admin/financeiro?status=PENDING&periodo=tudo" className="font-medium text-coral hover:underline">
              {o.receivable.count} pendente{o.receivable.count === 1 ? "" : "s"}
            </Link>
          }
        />
        <Kpi
          label="Estornos"
          emoji="📉"
          value={money(s.refunded)}
          hint={`${s.refundedCount} no período (já fora da receita)`}
        />
      </section>

      {/* Origem da receita */}
      <section>
        <SectionTitle
          action={
            <Link href="/admin/financeiro" className="inline-flex items-center gap-1 text-[13px] font-semibold text-coral hover:underline">
              Ver transações <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          De onde vem o dinheiro
        </SectionTitle>
        <Card className="overflow-hidden">
          <ol className="divide-y divide-line">
            {origins.map((r) => (
              <li key={r.key} className="flex items-center gap-3 px-4 py-4 sm:gap-4 sm:px-5">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sunken">
                  <Emoji char={r.emoji} className="text-[24px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[14.5px] font-semibold text-ink">{r.label}</span>
                    <b className="shrink-0 text-[16px] font-bold text-ink tabular-nums sm:text-[18px]">{money(r.b.amount)}</b>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Meter value={r.b.share} color={r.color} className="flex-1" />
                    <span className="w-10 shrink-0 text-right text-[12px] font-semibold text-fg-2 tabular-nums">{percent(r.b.share)}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-fg-3">
                    <span>
                      {number(r.b.count)} {r.b.count === 1 ? "pagamento" : "pagamentos"} · {r.hint}
                    </span>
                    {r.delta !== undefined && <Delta change={r.delta} />}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </section>

      {/* Gráfico 12 meses */}
      <Card>
        <CardHeader className="flex-wrap">
          <div>
            <div className="eyebrow mb-1">Últimos 12 meses</div>
            <CardTitle className="text-[18px]">Receita × despesas</CardTitle>
          </div>
          <ChartLegend
            items={[
              { label: "Receita bruta", color: PALETTE.mint },
              { label: "Despesas", color: PALETTE.coral },
              { label: "Lucro líquido", color: PALETTE.amber, line: true },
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
              <div className="eyebrow mb-1">{period.label}</div>
              <CardTitle>Receita por tipo de destaque</CardTitle>
            </div>
          </CardHeader>
          <CardBody className="grid grid-cols-1 gap-4">
            {o.byAdType.map((b) => (
              <div key={b.key} className="grid grid-cols-1 gap-1.5">
                <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
                  <span className="flex min-w-0 items-center gap-2">
                    <i className="size-2.5 shrink-0 rounded-[4px]" style={{ background: AD_COLORS[b.key] ?? PALETTE.bone }} />
                    <span className="truncate text-fg">{AD_TYPE_LABEL[b.key as AdType] ?? b.key}</span>
                  </span>
                  <span className="shrink-0 font-semibold text-ink tabular-nums">
                    {money(b.amount)}
                    <span className="ml-2 text-[11.5px] font-normal text-fg-2 tabular-nums">
                      {b.count}× · {percent(b.share)}
                    </span>
                  </span>
                </div>
                <Meter value={b.amount / maxAdType} color={AD_COLORS[b.key] ?? PALETTE.bone} />
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <div className="eyebrow mb-1">{period.label}</div>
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
                      className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-sunken"
                    >
                      <span
                        className={cn(
                          "grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular-nums",
                          i === 0 ? "bg-coral text-white" : "bg-sunken text-fg-2",
                        )}
                      >
                        {i + 1}
                      </span>
                      <StoreLogo name={t.store?.name ?? "?"} logoUrl={t.store?.logoUrl} color={t.store?.brandColor} size={36} />
                      <span className="grid grid-cols-1 min-w-0 flex-1 leading-tight">
                        <b className="truncate text-[14px] font-semibold text-ink">{t.store?.name ?? "Loja removida"}</b>
                        <small className="truncate text-[12px] text-fg-2">
                          {t.store?.category.name} · {t.count} compra{t.count === 1 ? "" : "s"}
                        </small>
                      </span>
                      <span className="text-right">
                        <b className="block text-[14px] font-semibold text-ink tabular-nums">{money(t.amount)}</b>
                        <small className="text-[11.5px] text-fg-2 tabular-nums">{percent(t.share)} do total</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      </section>

      {/* saúde + vagas */}
      <section className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Saúde da plataforma</CardTitle>
          </CardHeader>
          <CardBody className="grid grid-cols-1 gap-4">
            <div className="grid grid-cols-3 gap-2">
              <Mini label="Ativas" value={o.health.stores.ACTIVE} tone="text-[#2e7d4f]" />
              <Mini label="Pendentes" value={o.health.stores.PENDING} tone="text-[#946200]" />
              <Mini label="Suspensas" value={o.health.stores.SUSPENDED} tone="text-coral" />
            </div>
            <div className="grid grid-cols-1 gap-2 text-[13.5px]">
              <Row label="Consumidores" value={number(o.health.users.CUSTOMER)} />
              <Row label="Empresários" value={number(o.health.users.MERCHANT)} />
              <Row label="Administradores" value={number(o.health.users.ADMIN)} />
              <div className="my-1 border-t border-line" />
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
                  <span className="truncate text-fg">{sl.name}</span>
                  <span className="shrink-0 tabular-nums text-[12px] text-fg-2">
                    {sl.used}/{sl.max}
                  </span>
                </div>
                <Meter
                  value={sl.occupancy}
                  color={sl.occupancy >= 1 ? PALETTE.coral : sl.occupancy >= 0.6 ? PALETTE.amber : PALETTE.mint}
                />
              </div>
            ))}
            <Link href="/admin/destaques" className="inline-flex items-center gap-1 text-[13px] font-semibold text-coral hover:underline">
              Gerenciar destaques <ArrowRight className="size-3.5" />
            </Link>
          </CardBody>
        </Card>
      </section>
    </div>
  );
}

function HeroLine({ label, value, muted, strong }: { label: string; value: string; muted?: boolean; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={cn(muted ? "text-white/75" : "text-white/95", strong && "font-semibold text-white")}>{label}</span>
      <span className={cn("tabular-nums", strong ? "text-[15px] font-bold text-white" : "font-medium", muted ? "text-white/75" : "text-white")}>
        {value}
      </span>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <Sunken className="px-3 py-2.5">
      <div className={cn("text-2xl font-bold tracking-[-0.02em]", tone)}>{number(value)}</div>
      <div className="text-[11.5px] font-medium text-fg-2">{label}</div>
    </Sunken>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-fg-2">{label}</span>
      <b className="font-semibold text-ink tabular-nums">{value}</b>
    </div>
  );
}
