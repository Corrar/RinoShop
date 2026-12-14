import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { Wordmark } from "@/components/brand/logo";
import { Emoji } from "@/components/brand/emoji";
import { CashflowChart, ChartLegend } from "@/components/admin/charts";
import { fmtChange, kpiMoney, sp } from "@/components/admin/bits";
import { Card, Meter, TagPill } from "@/app/(site)/perfil/parts";
import { PALETTE } from "@/components/painel/ui";
import { getOverview } from "@/lib/queries/admin";
import { requireAdmin } from "@/lib/auth";
import { PERIOD_KEYS, PERIOD_LABEL, compare } from "@/lib/finance";
import { AD_TYPE_LABEL, type AdType } from "@/lib/constants";
import { money, number, percent } from "@/lib/format";
import { cn } from "@/lib/utils";

// página do mesmo segmento do layout: o template do admin não se aplica a ela
export const metadata: Metadata = { title: { absolute: "Caixa · Admin Vitraa" } };

const d = (n: number) => ({ "--d": n }) as CSSProperties;

/**
 * Caixa do Vitraa no jeito de um relatório: capa vermelha com o lucro em número
 * grande e fino, faixa de números separados por filetes, uma frase que resume o
 * período, origens da receita com o percentual em destaque e listas calmas com
 * barras finas. Fundo cinza quente, cartões brancos, cor só onde importa.
 */
export default async function AdminCashPage({ searchParams }: PageProps<"/admin">) {
  const params = await searchParams;
  const [o, user] = await Promise.all([getOverview(sp(params.periodo)), requireAdmin()]);
  const { summary: s, kpis, period } = o;
  const vs = period.compareLabel;

  const source = (k: string) => o.bySource.find((b) => b.key === k) ?? { count: 0, amount: 0, share: 0 };
  const ad = source("AD");
  const subs = source("SUBSCRIPTION");
  const other = source("OTHER");

  const maxAdType = Math.max(1, ...o.byAdType.map((b) => b.amount));
  const hasSeries = o.series.some((p) => p.revenue > 0 || p.expenses > 0);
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
    { key: "AD", label: "Destaques e anúncios", hint: "Banners, vitrines e topo de busca", b: ad, delta: o.previous ? compare(ad.amount, o.previous.adGross).change : undefined },
    { key: "SUBSCRIPTION", label: "Assinaturas", hint: o.mrr ? `MRR de ${money(o.mrr)}` : "Planos grátis no lançamento", b: subs, delta: undefined },
    { key: "OTHER", label: "Outros", hint: "Receitas avulsas e manuais", b: other, delta: undefined },
  ];

  // a frase do período, como a citação do relatório
  const lead = [...origins].sort((a, b) => b.b.amount - a.b.amount)[0];
  const quote =
    s.gross > 0
      ? {
          text: `${percent(lead.b.share)} da receita veio de ${lead.label.toLowerCase()}.`,
          caption:
            kpis.gross.change != null && vs
              ? `Receita bruta ${kpis.gross.change >= 0 ? "subiu" : "caiu"} ${fmtChange(kpis.gross.change).replace(/^[+−]/, "")} ${vs.replace(/^vs\. /, "em relação ao ")}.`
              : `${number(s.paidCount)} pagamento${s.paidCount === 1 ? "" : "s"} no período.`,
        }
      : {
          text: "Ainda não entrou receita neste período.",
          caption: "O caixa começa a se mexer na primeira venda de destaque ou assinatura.",
        };

  // composição da receita na capa: lucro, taxas e despesas, em fatias da receita bruta
  const slice = (v: number) => (s.gross > 0 ? Math.max(0, Math.min(1, v / s.gross)) : 0);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:gap-6">
      {/* cabeçalho: saudação editorial + seletor de período segmentado */}
      <header className="rise flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between" style={d(0)}>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-brand">Caixa · {period.label}</p>
          <h1 className="mt-1.5 text-balance text-[30px] font-light leading-[1.05] tracking-[-0.04em] text-ink sm:text-[40px]">
            {firstName}, aqui vai como foi {periodPhrase(period.key)}.
          </h1>
        </div>
        <nav aria-label="Período" className="no-scrollbar -mx-4 flex overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <div className="flex shrink-0 rounded-full bg-sunken p-1">
            {PERIOD_KEYS.map((k) => {
              const active = period.key === k;
              return (
                <Link
                  key={k}
                  href={k === "mes" ? "/admin" : `/admin?periodo=${k}`}
                  scroll={false}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                    active ? "bg-white text-ink shadow-[0_1px_3px_rgb(0_0_0/.12)]" : "text-fg-2 hover:text-ink",
                  )}
                >
                  {PERIOD_LABEL[k]}
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      {/* capa + pendências e leitura do período */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-5">
        <div className="rise relative isolate flex flex-col overflow-hidden rounded-[28px] bg-brand p-6 text-white sm:p-8" style={d(1)}>
          <span
            aria-hidden
            className="absolute inset-0 -z-10 opacity-60"
            style={{ background: "radial-gradient(90% 80% at 100% 0%, rgb(255 255 255 / .16), transparent 60%)" }}
          />
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-[13px] font-semibold">
              <Wordmark className="h-[15px] text-white" />
              <span className="text-white/85">caixa</span>
            </span>
            <span className="inline-flex h-7 items-center rounded-full border-[1.5px] border-white/70 px-3 text-[12.5px] font-semibold">
              {period.label}
            </span>
          </div>

          <p className="mt-9 text-[14px] font-medium sm:mt-12">Lucro líquido</p>
          <p className="mt-1 truncate text-[clamp(46px,7vw,84px)] font-light leading-[0.95] tracking-[-0.055em] tabular-nums">
            {money(s.profit)}
          </p>
          <p className="mt-3 flex flex-wrap items-center gap-x-2 text-[14px]">
            {s.margin != null ? <span>Margem de {percent(s.margin)}</span> : <span>Sem receita para calcular margem</span>}
            {vs && kpis.profit.change !== undefined && (
              <>
                <span aria-hidden className="text-white/60">·</span>
                <span>
                  {kpis.profit.change === null ? "novo" : Math.abs(kpis.profit.change) < 0.005 ? "estável" : fmtChange(kpis.profit.change)} {vs}
                </span>
              </>
            )}
          </p>

          {/* faixa fina: quanto da receita virou lucro, taxa e despesa */}
          <div className="mt-6 flex h-[5px] overflow-hidden rounded-full bg-white/25" aria-hidden>
            <span className="grow-x h-full bg-white" style={{ width: `${slice(Math.max(0, s.profit)) * 100}%` }} />
            <span className="h-full bg-white/60" style={{ width: `${slice(s.fees) * 100}%` }} />
            <span className="h-full bg-white/40" style={{ width: `${slice(s.expenses) * 100}%` }} />
          </div>

          <dl className="mt-auto grid grid-cols-3 divide-x divide-white/25 pt-7">
            <CoverFigure label="Receita bruta" value={kpiMoney(s.gross)} />
            <CoverFigure label="Taxas" value={kpiMoney(s.fees)} />
            <CoverFigure label="Despesas" value={kpiMoney(s.expenses)} />
          </dl>
        </div>

        <div className="grid grid-cols-1 content-start gap-4 lg:gap-5">
          <Card
            className="rise"
            title="Pra fazer"
            action={actions.length > 0 ? <TagPill size="sm" className="border-brand text-brand">{actions.length}</TagPill> : undefined}
          >
            {actions.length > 0 ? (
              <ul className="-mx-2 grid gap-0.5">
                {actions.map((a) => (
                  <li key={a.href}>
                    <Link href={a.href} className="group flex items-center gap-3 rounded-[16px] px-2 py-2.5 transition-colors hover:bg-sunken/70">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken">
                        <Emoji char={a.emoji} className="text-[20px]" />
                      </span>
                      <span className="grid min-w-0 flex-1 leading-tight">
                        <b className="text-[14.5px] font-semibold text-ink">{a.title}</b>
                        {a.caption && <small className="mt-0.5 truncate text-[12.5px] text-fg-2">{a.caption}</small>}
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-start gap-2.5 text-[14px] leading-snug text-fg-2">
                <span className="mt-[7px] size-2 shrink-0 rounded-full bg-mint" />
                <span>
                  <b className="font-semibold text-ink">Tudo em dia.</b> Nenhuma loja, destaque ou pagamento esperando você.
                </span>
              </p>
            )}
          </Card>

          <figure className="rise rounded-[26px] bg-card p-6 shadow-float sm:p-7" style={d(2)}>
            <span aria-hidden className="block h-7 font-serif text-[64px] leading-[0.9] text-brand">&ldquo;</span>
            <blockquote className="mt-3 text-balance text-[23px] font-light leading-[1.18] tracking-[-0.03em] text-ink sm:text-[26px]">
              {quote.text}
            </blockquote>
            <figcaption className="mt-3 text-[13px] leading-snug text-fg-2">{quote.caption}</figcaption>
          </figure>
        </div>
      </section>

      {/* faixa de números, separados por filetes */}
      <section
        aria-label="Indicadores"
        className="rise grid grid-cols-2 gap-px overflow-hidden rounded-[26px] bg-line shadow-float md:grid-cols-3 2xl:grid-cols-6"
        style={d(3)}
      >
        <Figure label="Receita bruta" value={kpiMoney(s.gross)} change={kpis.gross.change} hint={`${number(s.paidCount)} pagamentos`} />
        <Figure
          label="Margem"
          value={s.margin != null ? percent(s.margin) : "—"}
          pp={kpis.marginDeltaPp}
          hint="lucro ÷ receita"
        />
        <Figure label="MRR" value={kpiMoney(o.mrr)} hint={o.paidSubs ? `${o.paidSubs} assinaturas pagas` : "cobrança ainda gratuita"} />
        <Figure
          label="Ticket médio"
          value={s.avgAdTicket != null ? kpiMoney(s.avgAdTicket) : "—"}
          change={s.avgAdTicket != null ? kpis.avgAdTicket.change : undefined}
          hint={`${number(s.adCount)} destaques vendidos`}
        />
        <Figure
          label="A receber"
          value={kpiMoney(o.receivable.amount)}
          hint={
            <Link href="/admin/financeiro?status=PENDING&periodo=tudo" className="underline-offset-2 hover:text-ink hover:underline">
              {o.receivable.count} pendente{o.receivable.count === 1 ? "" : "s"}
            </Link>
          }
        />
        <Figure label="Estornos" value={kpiMoney(s.refunded)} hint={`${s.refundedCount} no período`} />
      </section>

      {/* origens + tipos de destaque */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
        <Card
          className="rise"
          title="De onde vem o dinheiro"
          caption={vs ? `Participação na receita bruta, ${vs}` : "Participação na receita bruta"}
          action={
            <Link href="/admin/financeiro" className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink hover:underline">
              Transações <ArrowRight className="size-3.5" />
            </Link>
          }
        >
          <ol className="grid gap-5">
            {origins.map((r, i) => (
              <li key={r.key} className="grid grid-cols-[74px_minmax(0,1fr)] items-start gap-x-3 sm:grid-cols-[124px_minmax(0,1fr)] sm:gap-x-4">
                <span
                  className={cn(
                    "text-[27px] font-light leading-[0.9] tracking-[-0.05em] tabular-nums sm:text-[44px]",
                    r.b.share > 0 ? "text-brand" : "text-fg-3",
                  )}
                >
                  {Math.round(r.b.share * 100)}%
                </span>
                <div className="min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[15px] font-semibold text-ink">{r.label}</span>
                    <span className="shrink-0 text-[14px] font-semibold tabular-nums text-ink">{money(r.b.amount)}</span>
                  </div>
                  <div className="mt-2 h-[5px] overflow-hidden rounded-full bg-sunken">
                    <div
                      className="grow-x h-full rounded-full bg-brand"
                      style={{ width: `${Math.max(r.b.share * 100, r.b.share > 0 ? 3 : 0)}%`, ...d(i) }}
                    />
                  </div>
                  <p className="mt-1.5 text-[12.5px] text-fg-2">
                    {number(r.b.count)} {r.b.count === 1 ? "pagamento" : "pagamentos"} · {r.hint}
                    {r.delta !== undefined && r.delta !== null && Math.abs(r.delta) >= 0.005 && (
                      <span className={r.delta > 0 ? "text-[#2e7d4f]" : "text-brand"}> · {fmtChange(r.delta)}</span>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <Card className="rise" title="Receita por tipo de destaque" caption={period.label}>
          <div className="grid gap-5">
            {o.byAdType.map((b) => (
              <Meter
                key={b.key}
                label={AD_TYPE_LABEL[b.key as AdType] ?? b.key}
                value={money(b.amount)}
                ratio={b.amount / maxAdType}
                caption={`${b.count}× vendido · ${percent(b.share)} dos destaques`}
              />
            ))}
          </div>
        </Card>
      </section>

      {/* gráfico */}
      <Card
        className="rise"
        title="Receita × despesas"
        caption="Últimos 12 meses"
        action={
          <ChartLegend
            items={[
              { label: "Receita bruta", color: PALETTE.mint },
              { label: "Despesas", color: PALETTE.coral },
              { label: "Lucro líquido", color: PALETTE.amber, line: true },
            ]}
          />
        }
      >
        {hasSeries ? (
          <CashflowChart data={o.series} />
        ) : (
          <div className="grid place-items-center rounded-[20px] bg-sunken/60 px-6 py-14 text-center">
            <p className="text-[17px] font-light tracking-[-0.02em] text-ink">Sem movimento ainda</p>
            <p className="mt-1 max-w-[340px] text-[13px] text-fg-2">Assim que entrarem receitas ou despesas, o gráfico dos últimos 12 meses aparece aqui.</p>
          </div>
        )}
      </Card>

      {/* lojas + plataforma */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
        <Card className="rise" title="Lojas que mais investiram" caption={period.label}>
          {o.topStores.length === 0 ? (
            <p className="rounded-[20px] bg-sunken/60 px-4 py-8 text-center text-[13.5px] text-fg-2">Nenhuma compra no período.</p>
          ) : (
            <ol className="-mx-2 grid gap-0.5">
              {o.topStores.map((t, i) => (
                <li key={t.key}>
                  <Link
                    href={`/admin/lojas/${t.key}`}
                    className="group grid grid-cols-[28px_auto_minmax(0,1fr)_auto] items-center gap-3 rounded-[16px] px-2 py-2.5 transition-colors hover:bg-sunken/70"
                  >
                    <span className={cn("text-[22px] font-light tabular-nums tracking-[-0.04em]", i === 0 ? "text-brand" : "text-fg-3")}>
                      {i + 1}
                    </span>
                    <StoreLogo name={t.store?.name ?? "?"} logoUrl={t.store?.logoUrl} color={t.store?.brandColor} size={36} />
                    <span className="grid min-w-0 leading-tight">
                      <b className="truncate text-[14.5px] font-semibold text-ink group-hover:underline">{t.store?.name ?? "Loja removida"}</b>
                      <small className="truncate text-[12.5px] text-fg-2">
                        {t.store?.category.name} · {t.count} compra{t.count === 1 ? "" : "s"}
                      </small>
                    </span>
                    <span className="text-right leading-tight">
                      <b className="block text-[14.5px] font-semibold tabular-nums text-ink">{money(t.amount)}</b>
                      <small className="text-[12px] tabular-nums text-fg-2">{percent(t.share)}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card className="rise" title="Plataforma" caption={`Lojas, pessoas e vagas · ${period.label.toLowerCase()}`}>
          <dl className="grid grid-cols-3 divide-x divide-line rounded-[20px] bg-sunken/60 py-4">
            <PlainFigure label="Lojas no ar" value={o.health.stores.ACTIVE ?? 0} />
            <PlainFigure label="Pendentes" value={o.health.stores.PENDING ?? 0} accent={(o.health.stores.PENDING ?? 0) > 0} />
            <PlainFigure label="Suspensas" value={o.health.stores.SUSPENDED ?? 0} />
          </dl>
          <dl className="mt-4 grid gap-2.5 text-[14px]">
            <Row label="Consumidores" value={number(o.health.users.CUSTOMER ?? 0)} />
            <Row label="Empresários" value={number(o.health.users.MERCHANT ?? 0)} />
            <Row label="Administradores" value={number(o.health.users.ADMIN ?? 0)} />
            <Row label="Novos usuários" value={`+${number(o.health.newUsers)}`} />
            <Row label="Novas lojas" value={`+${number(o.health.newStores)}`} />
          </dl>

          <div className="mt-6 flex items-baseline justify-between gap-3">
            <h3 className="text-[15px] font-semibold text-ink">Vagas de destaque</h3>
            <span className="text-[12.5px] text-fg-2">{o.health.live} no ar</span>
          </div>
          <div className="mt-3 grid gap-3.5">
            {o.health.slots.map((sl, i) => (
              <div key={sl.id}>
                <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
                  <span className="truncate text-fg">{sl.name}</span>
                  <span className="shrink-0 tabular-nums text-fg-2">
                    {sl.used}/{sl.max}
                  </span>
                </div>
                <div className="mt-1.5 h-[5px] overflow-hidden rounded-full bg-sunken">
                  <div
                    className={cn("grow-x h-full rounded-full", sl.occupancy >= 1 ? "bg-brand" : "bg-ink")}
                    style={{ width: `${Math.max(sl.occupancy * 100, sl.occupancy > 0 ? 3 : 0)}%`, ...d(i) }}
                  />
                </div>
              </div>
            ))}
          </div>
          <Link href="/admin/destaques" className="mt-5 inline-flex items-center gap-1 text-[13px] font-semibold text-ink hover:underline">
            Gerenciar destaques <ArrowRight className="size-3.5" />
          </Link>
        </Card>
      </section>
    </div>
  );
}

function periodPhrase(key: string) {
  switch (key) {
    case "mes":
      return "o mês";
    case "30d":
      return "os últimos 30 dias";
    case "90d":
      return "os últimos 90 dias";
    case "12m":
      return "o último ano";
    default:
      return "o Vitraa até aqui";
  }
}

function CoverFigure({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 px-2.5 first:pl-0 last:pr-0 sm:px-5">
      <dt className="truncate text-[12.5px] font-medium">{label}</dt>
      <dd className="mt-1 truncate text-[15px] font-light tracking-[-0.03em] tabular-nums min-[400px]:text-[17px] sm:text-[22px]">{value}</dd>
    </div>
  );
}

/** Um número da faixa: rótulo, valor grande e fino, variação e legenda */
function Figure({
  label,
  value,
  change,
  pp,
  hint,
}: {
  label: string;
  value: string;
  change?: number | null;
  pp?: number | null;
  hint?: ReactNode;
}) {
  let delta: ReactNode = null;
  if (pp != null && Math.abs(pp) >= 0.05) {
    delta = (
      <span className={pp > 0 ? "text-[#2e7d4f]" : "text-brand"}>
        {pp > 0 ? "+" : "−"}
        {Math.abs(pp).toFixed(1).replace(".", ",")} p.p.
      </span>
    );
  } else if (change === null) {
    delta = <span className="text-[#2e7d4f]">novo</span>;
  } else if (change != null && Math.abs(change) >= 0.005) {
    delta = <span className={change > 0 ? "text-[#2e7d4f]" : "text-brand"}>{fmtChange(change)}</span>;
  }
  return (
    <div className="min-w-0 bg-card px-4 py-5 sm:px-5">
      <p className="truncate text-[12.5px] font-medium text-fg-2">{label}</p>
      <p className="mt-2.5 truncate text-[23px] font-light leading-none tracking-[-0.045em] text-ink tabular-nums min-[400px]:text-[26px] sm:text-[32px]">{value}</p>
      <p className="mt-2.5 truncate text-[12.5px] text-fg-2">
        {delta}
        {delta && hint ? " · " : null}
        {hint}
      </p>
    </div>
  );
}

function PlainFigure({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className="px-4 text-center">
      <dd className={cn("text-[30px] font-light leading-none tracking-[-0.045em] tabular-nums", accent ? "text-brand" : "text-ink")}>
        {number(value)}
      </dd>
      <dt className="mt-1.5 text-[12px] font-medium text-fg-2">{label}</dt>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-3">
      <dt className="text-fg-2">{label}</dt>
      <span aria-hidden className="h-px flex-1 translate-y-[-3px] border-b border-dotted border-line-2" />
      <dd className="font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
