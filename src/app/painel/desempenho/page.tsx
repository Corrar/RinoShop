import type { Metadata } from "next";
import { House, LayoutGrid, Link2, Megaphone, ReceiptText, Search, TicketPercent } from "lucide-react";
import type { ReactNode } from "react";
import { TagPill } from "@/app/(site)/perfil/parts";
import { OverviewChart } from "@/components/painel/overview-chart";
import { BigHeader, SURFACE, SectionHead, Segmented, StatCell as Stat } from "@/components/painel/surface";
import { Progress } from "@/components/painel/ui";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Table } from "@/components/ui/misc";
import { lastDay } from "@/lib/ad-slots";
import { isAndroidApp } from "@/lib/app-mode-server";
import { requireMerchant } from "@/lib/auth";
import { AD_TYPE_LABEL, type AdType } from "@/lib/constants";
import { date, number, percent } from "@/lib/format";
import { contactRate, delta } from "@/lib/kpi";
import {
  PERIODS,
  getChannelSummary,
  getDailySeries,
  getRefBreakdown,
  resolvePeriod,
  type ChannelKey,
  type ChannelStats,
} from "@/lib/queries/merchant";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Desempenho" };

const VIEWS = [
  { key: "canal", label: "Por canal" },
  { key: "dia", label: "Por dia" },
  { key: "cupom", label: "Cupons" },
] as const;

const CHANNELS: { key: ChannelKey; label: string; icon: ReactNode }[] = [
  { key: "HOME", label: "Página inicial", icon: <House /> },
  { key: "SEARCH", label: "Busca", icon: <Search /> },
  { key: "CATEGORY", label: "Categorias", icon: <LayoutGrid /> },
  { key: "AD", label: "Destaques pagos", icon: <Megaphone /> },
  { key: "COUPONS", label: "Cupons", icon: <TicketPercent /> },
  { key: "DIRECT", label: "Direto e favoritos", icon: <Link2 /> },
];

const contactsOf = (s: ChannelStats) => s.whatsapp + s.phone;
const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;

/** Visitas, contatos, cupons copiados e de onde vem o cliente */
export default async function DesempenhoPage({ searchParams }: PageProps<"/painel/desempenho">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const inApp = await isAndroidApp();
  const tz = storeZone(store.state);
  const period = resolvePeriod(sp.periodo);
  const view = VIEWS.find((v) => v.key === sp.ver)?.key ?? "canal";
  const [summary, series, refs] = await Promise.all([
    getChannelSummary(store.id, period.days, tz),
    view === "dia" ? getDailySeries(store.id, period.days, tz) : null,
    view === "cupom" ? getRefBreakdown(store.id, period.days, tz) : null,
  ]);
  const { totals, previous, channels } = summary;
  const contacts = contactsOf(totals);
  const rankedChannels = [...CHANNELS].sort((a, b) => channels[b.key].views - channels[a.key].views);
  const topChannel = rankedChannels[0];
  const maxShare = totals.views ? channels[topChannel.key].views / totals.views : 0;
  /** embaixo do número: a variação ou, se nada mudou, a frase que diz isso */
  const versus = (key: "views" | "whatsapp" | "coupons" | "shares") => {
    if (!previous) return {};
    const change = delta(totals[key], previous[key]);
    return change || !previous[key] ? { delta: change } : { caption: "igual ao anterior" };
  };

  const href = (patch: Record<string, string>) => {
    const params = new URLSearchParams();
    const merged = { ver: view, periodo: period.key, ...patch };
    if (merged.ver !== "canal") params.set("ver", merged.ver);
    if (merged.periodo !== "30") params.set("periodo", merged.periodo);
    const q = params.toString();
    return q ? `/painel/desempenho?${q}` : "/painel/desempenho";
  };

  const periodText = period.days ? `Nos últimos ${period.days} dias` : "Desde que sua loja entrou no Vitraa";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <BigHeader
        eyebrow="Acompanhar"
        title="Desempenho"
        description={
          totals.views > 0 ? (
                <>
                  {periodText}, <b className="font-semibold text-ink">{plural(totals.views, "visita", "visitas")}</b> e{" "}
                  <b className="font-semibold text-ink">{plural(contacts, "contato", "contatos")}</b>. Quem mais trouxe gente:{" "}
                  <b className="font-semibold text-ink">{topChannel.label}</b>.
                </>
              ) : (
                <>{periodText} ainda não registramos visitas. Complete sua loja e compartilhe o link.</>
              )
        }
      >
        <ButtonLink href="/painel/pedidos/relatorio" variant="outline" className="w-fit shrink-0">
          <ReceiptText className="size-4" /> Relatório de pedidos
        </ButtonLink>
      </BigHeader>
          <Segmented
            fill
            label="Período"
            className="mt-2 lg:w-[340px]"
            items={PERIODS.map((p) => ({ label: p.label, href: href({ periodo: p.key }), active: p.key === period.key }))}
          />

        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[28px] bg-line shadow-float sm:grid-cols-3" aria-label="Indicadores">
          <Stat label="Visualizações" value={number(totals.views)} {...versus("views")} />
          <Stat label="WhatsApp" value={number(totals.whatsapp)} {...versus("whatsapp")} />
          <Stat label="Taxa de contato" value={percent(contactRate(contacts, totals.views))} caption={`${number(contacts)} em ${plural(totals.views, "visita", "visitas")}`} />
          <Stat label="Cupons copiados" value={number(totals.coupons)} {...versus("coupons")} />
          <Stat
            label="Avaliação média"
            value={store.ratingCount ? store.ratingAvg.toFixed(1).replace(".", ",") : "—"}
            caption={store.ratingCount ? plural(store.ratingCount, "avaliação", "avaliações") : "Sem avaliações ainda"}
          />
          <Stat
            label="Compartilhados"
            value={number(totals.shares)}
            caption={totals.shares ? undefined : "Links da loja enviados"}
            {...versus("shares")}
          />
        </div>

        <Segmented
          fill
          label="Visualização"
          className="mt-2 sm:w-[360px] sm:justify-self-start"
          items={VIEWS.map((v) => ({ label: v.label, href: href({ ver: v.key }), active: v.key === view }))}
        />

        {view === "canal" && (
          <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="Visitas por canal">
            <SectionHead title="De onde vêm as visitas" caption="Cada canal do app que levou gente até a sua loja." />
            <ol className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5">
              {rankedChannels.map((c, i) => {
                const s = channels[c.key];
                const share = totals.views ? s.views / totals.views : 0;
                const sc = contactsOf(s);
                const w = maxShare ? share / maxShare : 0;
                return (
                  <li key={c.key} className="flex items-start gap-3.5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink [&_svg]:size-[18px]">
                      {c.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-[15px] font-semibold text-ink">{c.label}</span>
                          {i === 0 && s.views > 0 && <TagPill size="sm">Top</TagPill>}
                        </span>
                        <span className="shrink-0 text-[15px] font-semibold text-ink tabular-nums">{number(s.views)}</span>
                      </div>
                      <div className="mt-2 h-[6px] overflow-hidden rounded-full bg-sunken">
                        <div
                          className="grow-x h-full rounded-full bg-ink"
                          style={{ width: `${Math.max(w * 100, w > 0 ? 3 : 0)}%`, opacity: i === 0 ? 1 : 0.55 }}
                        />
                      </div>
                      <p className="mt-1.5 text-[12.5px] text-fg-2 tabular-nums">
                        {percent(share)} das visitas · {plural(sc, "contato", "contatos")}
                        <span className="hidden sm:inline">
                          {" "}
                          ({percent(contactRate(sc, s.views))}) · {plural(s.coupons, "cupom copiado", "cupons copiados")}
                        </span>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {view === "dia" && series && (
          <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="Visitas por dia">
            <SectionHead title="Visitas e contatos por dia" caption="Passe o dedo ou o mouse sobre o gráfico para ver cada dia." />
            <div className="mt-5">
              <OverviewChart data={series} />
            </div>
            <details className="mt-5 overflow-hidden rounded-[18px] bg-sunken/60">
              <summary className="cursor-pointer px-4 py-3.5 text-[14px] font-semibold text-ink">Ver em tabela</summary>
              <Table className="max-h-80 overflow-y-auto bg-card">
                <thead>
                  <tr>
                    <th>Dia</th>
                    <th className="text-right">Visitas</th>
                    <th className="text-right">Contatos</th>
                    <th className="text-right">Cupons</th>
                  </tr>
                </thead>
                <tbody>
                  {[...series].reverse().map((p) => (
                    <tr key={p.day}>
                      <td>{date(`${p.day}T12:00:00Z`, { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" })}</td>
                      <td className="text-right tabular-nums">{p.views}</td>
                      <td className="text-right tabular-nums">{p.contacts}</td>
                      <td className="text-right tabular-nums">{p.coupons}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </details>
          </section>
        )}

        {view === "cupom" && refs && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="Cupons">
              <SectionHead title="Cupons" caption="Quantas vezes cada cupom foi copiado no período." more={{ href: "/painel/cupons", label: "Gerenciar" }} />
              <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-4">
                {refs.coupons.length === 0 ? (
                  <EmptyState
                    icon={<TicketPercent />}
                    title="Nenhum cupom ainda"
                    description="Cupons atraem quem está procurando promoção na aba Cupons do app."
                    action={<ButtonLink href="/painel/cupons/novo" size="sm">Criar cupom</ButtonLink>}
                  />
                ) : (
                  <>
                    {refs.coupons.map((c) => {
                      const max = Math.max(1, refs.coupons[0].copies);
                      return (
                        <div key={c.id}>
                          <div className="flex items-center justify-between gap-3">
                            <span className="flex min-w-0 items-center gap-2.5">
                              <b className="shrink-0 rounded-full border-[1.5px] border-dashed border-ink px-2.5 py-0.5 text-[12px] font-bold tracking-wide text-ink">
                                {c.code}
                              </b>
                              <span className="truncate text-[13.5px] text-fg-2">{c.title}</span>
                            </span>
                            <b className="text-[15px] font-semibold text-ink tabular-nums">{number(c.copies)}</b>
                          </div>
                          <Progress value={c.copies / max} color="var(--color-ink)" className="mt-2" />
                        </div>
                      );
                    })}
                    {refs.untaggedCopies > 0 && (
                      <p className="text-[12.5px] text-fg-3">
                        + {plural(refs.untaggedCopies, "cópia feita", "cópias feitas")} pela lista geral de cupons (sem cupom identificado).
                      </p>
                    )}
                  </>
                )}
              </div>
            </section>
            {/* no app, sem destaques no período a seção não aparece (nada de convite para anunciar) */}
            {!(inApp && refs.promotions.length === 0) && <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="Destaques pagos">
              <SectionHead title="Destaques pagos" caption="Quantas pessoas viram e clicaram nos seus anúncios." more={{ href: "/painel/destaques", label: "Ver todos" }} />
              <div className="mt-4">
                {refs.promotions.length === 0 ? (
                  <EmptyState
                    icon={<Megaphone />}
                    title="Nenhum destaque no período"
                    description={inApp ? "Quando houver destaques no período, os números aparecem aqui." : "Coloque sua loja no topo da página inicial a partir de poucos reais por dia."}
                    action={inApp ? undefined : <ButtonLink href="/painel/destaques/novo" size="sm">Destacar minha loja</ButtonLink>}
                  />
                ) : (
                  <ul className="divide-y divide-line">
                    {refs.promotions.map((p) => (
                      <li key={p.id} className="flex items-center gap-3 py-3.5">
                        <span className="size-10 shrink-0 rounded-full ring-1 ring-line-2" style={{ background: p.bgColor }} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14.5px] font-semibold text-ink">{p.title}</p>
                          <p className="truncate text-[12.5px] text-fg-2">
                            {AD_TYPE_LABEL[p.adProduct.type as AdType] ?? p.adProduct.name} · {date(p.startsAt, { day: "2-digit", month: "short" })} –{" "}
                            {date(lastDay(p.endsAt), { day: "2-digit", month: "short" })}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <b className="block text-[15px] font-semibold text-ink tabular-nums">{plural(p.clicks, "clique", "cliques")}</b>
                          <span className="text-[12px] text-fg-3 tabular-nums" title={plural(p.impressions, "vista", "vistas")}>
                            <span className="hidden sm:inline">{plural(p.impressions, "vista", "vistas")} · </span>CTR{" "}
                            {percent(p.impressions ? p.clicks / p.impressions : 0)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>}
          </div>
        )}
    </div>
  );
}
