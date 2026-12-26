import type { Metadata } from "next";
import { EyeOff, Store, TrendingUp } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { ChartLegend, SearchVolumeChart } from "@/components/admin/charts";
import { Kpi, Meter, sp } from "@/components/admin/bits";
import { getSearchInsights, getStoreDemand } from "@/lib/queries/admin";
import { number, percent, relative } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { servedCityBySlug } from "@/lib/served-cities";
import { siteUrl } from "@/lib/site";
import { emptyDemandText, inviteText } from "@/lib/store-request";
import { ChipLinks, PALETTE } from "@/components/painel/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { popularSearches } from "@/lib/search";
import { ActionButton } from "@/components/admin/action-form";
import { CopyInviteButton } from "@/components/admin/copy-invite-button";
import { hideSearchTerm, showSearchTerm } from "./actions";

export const metadata: Metadata = { title: "Buscas" };

const RANGES = [7, 30, 90] as const;
/** linhas de "Lojas que a cidade pede" na tela (o resto vira um aviso no fim da lista) */
const DEMAND_SHOWN = 20;

export default async function SearchInsightsPage({ searchParams }: PageProps<"/admin/buscas">) {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
  const params = await searchParams;
  const days = RANGES.find((r) => String(r) === sp(params.dias)) ?? 30;
  const [s, demand, settings, popular, hidden] = await Promise.all([
    getSearchInsights(days),
    getStoreDemand(days),
    getSettings(),
    popularSearches(100).catch(() => []),
    db.hiddenSearchTerm.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  const maxTop = Math.max(1, ...s.top.map((t) => t.count));
  const more = demand.items.length - DEMAND_SHOWN;

  return (
    <div className="grid grid-cols-1 gap-7">
      <PageHeader
        eyebrow="Insights"
        emoji="🔍" title="O que a Região procura"
        description="Tudo que as pessoas digitam na busca do Vitraa. O que ninguém achou vira a lista de lojas que faltam no app."
        actions={<ChipLinks items={RANGES.map((r) => ({ label: `${r} dias`, href: `/admin/buscas?dias=${r}`, active: r === days }))} />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Buscas" emoji="🔍" value={number(s.total)} hint={`${(s.total / days).toFixed(1).replace(".", ",")} por dia`} />
        <Kpi label="Termos únicos" emoji="🗂️" value={number(s.unique)} />
        <Kpi label="Sem resultado" emoji="📉" value={percent(s.zeroRate)} hint={`${number(s.zeroCount)} buscas`} />
        <Kpi label="Lojas pedidas" emoji="🎯" value={number(demand.items.length)} hint="por tipo e cidade" />
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Store className="size-4 text-coral" aria-hidden /> Lojas que a cidade pede
            </CardTitle>
            <p className="mt-1 text-[13px] text-fg-2">
              Pessoas diferentes que buscaram e não acharam, ou tocaram em “Quero essa loja no Vitraa”, nos últimos {days} dias. Copie o
              convite e mande a um comerciante do ramo.
            </p>
          </div>
        </CardHeader>
        <CardBody>
          {demand.items.length === 0 ? (
            <p className="text-sm text-fg-3">{emptyDemandText(s.zeroCount)}</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {demand.items.slice(0, DEMAND_SHOWN).map((d) => {
                const city = servedCityBySlug(d.citySlug)?.name ?? null;
                return (
                  <li key={`${d.citySlug ?? ""}:${d.key}`} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p title={d.label} className="truncate text-[15px] font-semibold text-ink first-letter:uppercase">
                        {d.label}
                      </p>
                      <p className="text-[13px] text-fg-2">
                        {city ?? "cidade não registrada"} · {number(d.people)} {d.people === 1 ? "pessoa" : "pessoas"}
                        {d.asked > 0 && ` · ${number(d.asked)} ${d.asked === 1 ? "pediu" : "pediram"} a loja`} · {relative(d.lastAt)}
                      </p>
                    </div>
                    <CopyInviteButton
                      subject={`${d.label}${city ? ` em ${city}` : ""}`}
                      text={inviteText({ ...d, city, days, url: `${siteUrl()}/cadastro/empresa`, free: !settings.billingEnabled })}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          {more > 0 && (
            <p className="border-t border-line pt-3 text-[13px] text-fg-2">
              {more === 1 ? "Mais 1 pedido, com menos gente, não aparece" : `Mais ${number(more)} pedidos, com menos gente, não aparecem`} aqui.
            </p>
          )}
          {demand.capped && (
            <p className="mt-2 text-[13px] text-fg-2">Muitas buscas neste período: só os termos com mais gente entraram na conta. Escolha menos dias para ver os outros.</p>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader className="flex-wrap">
          <div>
            <div className="mb-1 text-[12.5px] font-medium text-fg-2">Últimos {days} dias</div>
            <CardTitle className="text-xl text-ink">Volume por dia</CardTitle>
          </div>
          <ChartLegend
            items={[
              { label: "Com resultado", color: PALETTE.sky },
              { label: "Sem resultado", color: PALETTE.coral },
            ]}
          />
        </CardHeader>
        <CardBody className="pt-4">
          {s.total ? <SearchVolumeChart data={s.daily} /> : <EmptyState title="Sem buscas no período" />}
        </CardBody>
      </Card>

      {/* o que aparece para todo mundo como "Em alta": o admin pode esconder um termo */}
      <Card>
        <CardHeader className="flex-wrap">
          <div>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="size-4 text-coral" /> Em alta no app agora
            </CardTitle>
            <p className="mt-1 text-[13px] text-fg-2">
              Aparecem para todos na busca. Só entram termos que várias pessoas buscaram, com todas as palavras no catálogo e sem palavrão.
            </p>
          </div>
        </CardHeader>
        <CardBody className="grid grid-cols-[minmax(0,1fr)] gap-4">
          {popular.length === 0 ? (
            <p className="text-sm text-fg-3">Nenhum termo em alta no momento.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {popular.map((p) => (
                <li key={p.normalized} className="inline-flex min-w-0 items-center gap-1 rounded-full bg-sunken py-1 pl-3.5 pr-1 text-[13.5px] font-medium text-ink">
                  <span className="max-w-[24ch] truncate" title={p.query}>
                    {p.query}
                  </span>
                  <span className="text-[12px] tabular-nums text-fg-3">{number(p.count)}</span>
                  <ActionButton
                    action={hideSearchTerm}
                    fields={{ term: p.normalized }}
                    variant="ghost"
                    size="xs"
                    confirm={`Esconder “${p.query}”?`}
                    confirmLabel="Esconder"
                    className="rounded-full"
                  >
                    <EyeOff className="size-3.5" aria-hidden />
                    <span className="sr-only">Esconder {p.query}</span>
                  </ActionButton>
                </li>
              ))}
            </ul>
          )}
          {hidden.length > 0 && (
            <div className="border-t border-line pt-3">
              <p className="mb-2 text-[12.5px] font-medium text-fg-2">Escondidos por você</p>
              <ul className="flex flex-wrap gap-2">
                {hidden.map((h) => (
                  <li key={h.normalized} className="inline-flex items-center gap-1 rounded-full bg-card py-1 pl-3.5 pr-1 text-[13px] text-fg-2 shadow-float">
                    <span className="max-w-[24ch] truncate line-through" title={h.normalized}>
                      {h.normalized}
                    </span>
                    <ActionButton action={showSearchTerm} fields={{ term: h.normalized }} variant="ghost" size="xs" className="rounded-full">
                      Mostrar
                    </ActionButton>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="size-4 text-mint-deep" /> Mais buscados
          </CardTitle>
        </CardHeader>
        <CardBody>
          {s.top.length === 0 ? (
            <p className="text-sm text-fg-3">Sem buscas no período.</p>
          ) : (
            <ol className="grid grid-cols-1 gap-x-8 gap-y-3.5 md:grid-cols-2">
              {s.top.map((t, i) => (
                <li key={t.term} className="grid grid-cols-1 gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
                    <span className="flex min-w-0 items-baseline gap-2.5">
                      <span className={i < 3 ? "grid size-5 shrink-0 place-items-center rounded-full bg-coral text-[11px] font-bold text-white" : "grid size-5 shrink-0 place-items-center rounded-full bg-sunken text-[11px] font-semibold text-fg-2"}>{i + 1}</span>
                      <span title={t.display} className="min-w-0 truncate font-medium capitalize text-ink">
                        {t.display}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-[12px] text-fg-2">
                      {number(t.count)}
                      <span className="ml-2 text-fg-2">~{t.avgResults.toFixed(1).replace(".", ",")} res.</span>
                    </span>
                  </div>
                  <Meter value={t.count / maxTop} color={t.zero / t.count > 0.3 ? PALETTE.coral : PALETTE.sky} />
                </li>
              ))}
            </ol>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
