import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, MapPin, QrCode, ReceiptText, Share2, Star } from "lucide-react";
import type { ReactNode } from "react";
import { InstagramIcon } from "@/components/site/icons";
import { OverviewChart } from "@/components/painel/overview-chart";
import { BigHeader, SURFACE, SectionHead, Segmented } from "@/components/painel/surface";
import { ButtonLink } from "@/components/ui/button";
import { Table } from "@/components/ui/misc";
import { lastDay } from "@/lib/ad-slots";
import { requireMerchant } from "@/lib/auth";
import { AD_TYPE_LABEL, type AdType } from "@/lib/constants";
import { date, number } from "@/lib/format";
import { orderWords, performanceView, type Cell, type Performance } from "@/lib/performance";
import { PERIODS, getDailySeries, getRefBreakdown, resolvePeriod, type ChannelKey, type ChannelStats } from "@/lib/queries/merchant";
import { getPerformance } from "@/lib/queries/performance";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Desempenho" };

const CHANNELS: Record<ChannelKey, string> = { HOME: "Página inicial", SEARCH: "Busca", CATEGORY: "Categorias", AD: "Destaques pagos", COUPONS: "Cupons", DIRECT: "Link direto e favoritos" };
/** com menos dias que isto, o gráfico é uma linha quase vazia */
const CHART_DAYS = 3;

const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;
const hrefFor = (key: string) => (key === "30" ? "/painel/desempenho" : `/painel/desempenho?periodo=${key}`);

/** "Estou indo bem?": uma frase, os números que têm valor e, embaixo, só o que tiver dado */
export default async function DesempenhoPage({ searchParams }: PageProps<"/painel/desempenho">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const tz = storeZone(store.state);
  const period = resolvePeriod(sp.periodo);
  const [{ counts, totals, channels }, series, refs] = await Promise.all([getPerformance(store.id, period.days, tz), getDailySeries(store.id, period.days, tz), getRefBreakdown(store.id, period.days, tz)]);
  const view = performanceView(counts, period.days, orderWords(store));
  const coupons = refs.coupons.filter((c) => c.copies > 0);
  const days = series.filter((d) => d.views + d.contacts > 0).length;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <BigHeader eyebrow="Acompanhar" title="Desempenho">
        <Segmented
          fill
          label="Período"
          className="sm:w-[340px] sm:shrink-0"
          items={PERIODS.map((p) => ({ label: p.label, href: hrefFor(p.key), active: p.key === period.key }))}
        />
      </BigHeader>

      {view.empty ? <Invite period={period.days ? `nos últimos ${period.days} dias` : "ainda"} /> : <Summary view={view} />}

      {days >= CHART_DAYS && (
        <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="Visitas por dia">
          <SectionHead title="Dia a dia" />
          <div className="mt-4">
            <OverviewChart data={series} />
          </div>
          <details className="mt-2">
            <summary className="-mb-2 w-fit cursor-pointer py-3 text-[13.5px] font-medium text-fg-2">Ver em tabela</summary>
            <Table className="mt-2 max-h-80 overflow-y-auto bg-card">
              <thead>
                <tr>
                  <th>Dia</th>
                  <th className="text-right">Visitas</th>
                  <th className="text-right">Contatos</th>
                </tr>
              </thead>
              <tbody>
                {[...series].reverse().map((p) => (
                  <tr key={p.day}>
                    <td>{date(`${p.day}T12:00:00Z`, { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" })}</td>
                    <td className="text-right tabular-nums">{p.views}</td>
                    <td className="text-right tabular-nums">{p.contacts}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </details>
        </section>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        {totals.views > 0 && <Channels channels={channels} />}
        {coupons.length + refs.untaggedCopies > 0 && (
          <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="Cupons copiados">
            <SectionHead title="Cupons copiados" more={{ href: "/painel/cupons", label: "Ver" }} />
            <ul className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3.5">
              {coupons.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 text-[14.5px]">
                  <span className="flex min-w-0 items-baseline gap-2">
                    <b className="shrink-0 font-semibold text-ink">{c.code}</b>
                    <span className="truncate text-[13px] text-fg-2">{c.title}</span>
                  </span>
                  <b className="font-semibold text-ink tabular-nums">{number(c.copies)}</b>
                </li>
              ))}
              {refs.untaggedCopies > 0 && <li className="text-[13px] text-fg-2">+ {plural(refs.untaggedCopies, "cópia feita", "cópias feitas")} pela lista geral de cupons</li>}
            </ul>
          </section>
        )}
        {refs.promotions.length > 0 && (
          <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="Destaques pagos">
            <SectionHead title="Destaques pagos" more={{ href: "/painel/destaques", label: "Ver" }} />
            <ul className="mt-2 divide-y divide-line">
              {refs.promotions.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14.5px] font-semibold text-ink">{p.title}</p>
                    <p className="truncate text-[13px] text-fg-2">
                      {AD_TYPE_LABEL[p.adProduct.type as AdType] ?? p.adProduct.name} · {date(p.startsAt, { day: "2-digit", month: "short" })} – {date(lastDay(p.endsAt), { day: "2-digit", month: "short" })}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <b className="block text-[14.5px] font-semibold text-ink">{plural(p.clicks, "clique", "cliques")}</b>
                    <span className="text-[13px] text-fg-2">{plural(p.impressions, "vista", "vistas")}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        <Also
          rows={[
            store.ratingCount > 0 && { icon: <Star />, label: "Avaliação média", value: `${store.ratingAvg.toFixed(1).replace(".", ",")} de ${plural(store.ratingCount, "avaliação", "avaliações")}`, href: "/painel/avaliacoes" },
            totals.shares > 0 && { icon: <Share2 />, label: "Mandaram sua loja a alguém", value: number(totals.shares) },
            totals.map > 0 && { icon: <MapPin />, label: "Abriram o mapa", value: number(totals.map) },
            totals.instagram > 0 && { icon: <InstagramIcon />, label: "Foram ao seu Instagram", value: number(totals.instagram) },
            counts.orders.now > 0 && { icon: <ReceiptText />, label: `Relatório de ${orderWords(store).many}`, href: `/painel/pedidos/relatorio${period.key === "30" ? "" : `?periodo=${period.key}`}` },
          ]}
        />
      </div>
    </div>
  );
}

/** Nada no período: um convite só, sem parede de zeros */
function Invite({ period }: { period: string }) {
  return (
    <section className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-10 text-center")}>
      <span className="grid size-12 place-items-center rounded-full bg-sunken text-ink" aria-hidden>
        <QrCode className="size-6" />
      </span>
      <h2 className="mt-2 text-[20px] font-semibold tracking-[-0.02em] text-ink">{period === "ainda" ? "Ainda sem visitas" : `Sem visitas ${period}`}</h2>
      <p className="max-w-[30ch] text-balance text-[14.5px] leading-snug text-fg-2">Mande o link para quem já te conhece. É assim que começa.</p>
      <ButtonLink href="/painel/divulgar" variant="ink" className="mt-3">
        Divulgar
      </ButtonLink>
    </section>
  );
}

function Summary({ view }: { view: Performance }) {
  const { verdict, cells, rate } = view;
  return (
    <section className={cn(SURFACE, "grid gap-5 p-5 sm:p-6")} aria-label="Resumo do período">
      {verdict && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-ink">{verdict.lead}</h2>
            <p className="mt-1 text-[14.5px] leading-snug text-fg-2">{verdict.rest}</p>
          </div>
          {verdict.trend === "down" && (
            <ButtonLink href="/painel/divulgar" variant="ink" size="sm" className="hit relative shrink-0">
              Divulgar
            </ButtonLink>
          )}
        </div>
      )}
      <dl className="grid auto-cols-fr grid-flow-col gap-3">
        {cells.map((c) => (
          <Figure key={c.key} cell={c} />
        ))}
      </dl>
      {rate && <p className="border-t border-line pt-4 text-[14px] text-fg-2">{rate}</p>}
    </section>
  );
}

function Figure({ cell: { label, value, diff } }: { cell: Cell }) {
  return (
    <div className="@container flex min-w-0 flex-col-reverse justify-end gap-1">
      <dt className="truncate text-[13px] text-fg-2">{label}</dt>
      <dd className="flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-[min(30px,26cqi)] font-bold leading-none tracking-[-0.03em] text-ink tabular-nums">{number(value)}</span>
        {diff && (
          <span className={cn("text-[13px] font-semibold leading-none tabular-nums", diff.up ? "text-mint-deep" : "text-coral")}>
            <span aria-hidden>{diff.text}</span>
            <span className="sr-only">{diff.say}</span>
          </span>
        )}
      </dd>
    </div>
  );
}

function Channels({ channels }: { channels: Record<ChannelKey, ChannelStats> }) {
  const rows = (Object.keys(CHANNELS) as ChannelKey[]).map((key) => ({ key, views: channels[key].views })).filter((c) => c.views > 0).sort((a, b) => b.views - a.views);
  return (
    <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="De onde vieram as visitas">
      <SectionHead title="De onde vieram" />
      <ol className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3.5">
        {rows.map((c, i) => (
          <li key={c.key}>
            <p className="flex items-baseline justify-between gap-3 text-[14.5px]">
              <span className="truncate text-ink">{CHANNELS[c.key]}</span>
              <b className="font-semibold text-ink tabular-nums">{number(c.views)}</b>
            </p>
            <div className="mt-1.5 h-[6px] overflow-hidden rounded-full bg-sunken" aria-hidden>
              <div className="grow-x h-full rounded-full bg-ink" style={{ width: `${Math.max(3, (c.views / rows[0].views) * 100)}%`, opacity: i === 0 ? 1 : 0.55 }} />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

type Row = { icon: ReactNode; label: string; value?: string; href?: string };
function Also({ rows }: { rows: (Row | false)[] }) {
  const list = rows.filter((r): r is Row => Boolean(r));
  if (!list.length) return null;
  const line = "flex min-h-[50px] items-center gap-3 px-5 text-[14.5px] text-ink [&>svg]:size-[18px] [&>svg]:shrink-0 [&>svg]:text-fg-2";
  const inside = (r: Row) => (
    <>
      {r.icon}
      <span className="min-w-0 flex-1 truncate">{r.label}</span>
      {r.value && <b className="shrink-0 font-semibold tabular-nums">{r.value}</b>}
      {r.href && <ChevronRight aria-hidden />}
    </>
  );
  return (
    <ul className={cn(SURFACE, "divide-y divide-line overflow-hidden")} aria-label="Também neste período">
      {list.map((r) => (
        <li key={r.label}>{r.href ? <Link href={r.href} className={cn(line, "transition-colors hover:bg-hover")}>{inside(r)}</Link> : <p className={line}>{inside(r)}</p>}</li>
      ))}
    </ul>
  );
}
