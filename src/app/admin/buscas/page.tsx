import type { Metadata } from "next";
import { EyeOff, Lightbulb, SearchX, TrendingUp } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader, Table } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ChartLegend, SearchVolumeChart } from "@/components/admin/charts";
import { Kpi, Meter, sp } from "@/components/admin/bits";
import { getSearchInsights } from "@/lib/queries/admin";
import { number, percent, relative } from "@/lib/format";
import { ChipLinks, IconChip, PALETTE } from "@/components/painel/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { popularSearches } from "@/lib/search";
import { ActionButton } from "@/components/admin/action-form";
import { hideSearchTerm, showSearchTerm } from "./actions";

export const metadata: Metadata = { title: "Buscas" };

const RANGES = [7, 30, 90] as const;

export default async function SearchInsightsPage({ searchParams }: PageProps<"/admin/buscas">) {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
  const params = await searchParams;
  const days = RANGES.find((r) => String(r) === sp(params.dias)) ?? 30;
  const [s, popular, hidden] = await Promise.all([
    getSearchInsights(days),
    popularSearches(16).catch(() => []),
    db.hiddenSearchTerm.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  const maxTop = Math.max(1, ...s.top.map((t) => t.count));
  const neverFound = s.zero.filter((z) => z.zero === z.count);

  return (
    <div className="grid grid-cols-1 gap-7">
      <PageHeader
        eyebrow="Insights"
        emoji="🔍" title="O que a cidade procura"
        description="Tudo que as pessoas digitam na busca do Vitraa. As buscas sem resultado mostram negócios que Rinópolis quer e ninguém oferece no app."
        actions={<ChipLinks items={RANGES.map((r) => ({ label: `${r} dias`, href: `/admin/buscas?dias=${r}`, active: r === days }))} />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Buscas" emoji="🔍" value={number(s.total)} hint={`${(s.total / days).toFixed(1).replace(".", ",")} por dia`} />
        <Kpi label="Termos únicos" emoji="🗂️" value={number(s.unique)} />
        <Kpi label="Sem resultado" emoji="📉" value={percent(s.zeroRate)} hint={`${number(s.zeroCount)} buscas`} />
        <Kpi label="Oportunidades" emoji="🎯" value={number(neverFound.length)} hint="termos que nunca acharam nada" />
      </div>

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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <section className="relative overflow-hidden rounded-[20px] bg-card shadow-float p-5 sm:p-6">
          <i className="absolute inset-x-0 top-0 h-[3px] bg-amber" aria-hidden />
          <div className="flex items-center gap-2.5">
            <IconChip tone="amber" size="sm">
              <Lightbulb />
            </IconChip>
            <span className="text-[13.5px] font-medium text-fg-2">A cidade procura e ninguém oferece</span>
          </div>
          {neverFound.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {neverFound.slice(0, 6).map((z) => (
                <span
                  key={z.term}
                  title={z.display}
                  className="max-w-full truncate rounded-full bg-[#FFF5D9] px-3 py-1.5 text-[15px] font-semibold capitalize text-[#7a5200]"
                >
                  {z.display}
                </span>
              ))}
            </div>
          ) : (
            <div className="mt-3 text-[26px] font-extrabold text-ink">Nenhum</div>
          )}
          <p className="mt-3 text-[13px] text-fg-2">Termos buscados que nunca retornaram uma loja — fale com comerciantes desses ramos.</p>
          {s.zero.length > 0 && (
            <ul className="mt-4 divide-y divide-line border-t border-line text-[13px]">
              {s.zero.slice(0, 8).map((z) => (
                <li key={z.term} className="flex items-center justify-between gap-3 py-2.5">
                  <span title={z.display} className="min-w-0 truncate font-medium capitalize text-ink">
                    {z.display}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-fg-2">
                    <span className="tabular-nums">{z.zero}× sem resultado</span>
                    <span
                      className={
                        z.zero === z.count
                          ? "rounded-full bg-[#FFF5D9] px-2 py-0.5 text-[11.5px] font-semibold text-[#7a5200]"
                          : "rounded-full bg-sunken px-2 py-0.5 text-[11.5px] font-medium text-fg-2 tabular-nums"
                      }
                    >
                      {z.zero === z.count ? "nunca achou" : percent(z.zero / z.count)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <SearchX className="size-4 text-coral" /> Buscas sem resultado
            </CardTitle>
            <Badge tone="coral">{s.zero.length}</Badge>
          </CardHeader>
          {s.zero.length === 0 ? (
            <CardBody>
              <p className="text-sm text-fg-3">Todas as buscas encontraram algo. 🎉</p>
            </CardBody>
          ) : (
            <Table className="pt-3 [&_table]:min-w-[420px]">
              <thead>
                <tr>
                  <th>Termo</th>
                  <th className="text-right">Zeradas</th>
                  <th className="text-right">Taxa</th>
                  <th>Última</th>
                </tr>
              </thead>
              <tbody>
                {s.zero.map((z) => (
                  <tr key={z.term}>
                    <td className="w-full max-w-0">
                      <span className="flex min-w-0 items-center gap-2">
                        <span title={z.display} className="min-w-0 truncate font-medium capitalize">
                          {z.display}
                        </span>
                        {z.zero === z.count && (
                          <Badge tone="amber" className="shrink-0">
                            oportunidade
                          </Badge>
                        )}
                      </span>
                    </td>
                    <td className="text-right tabular-nums">
                      {z.zero}/{z.count}
                    </td>
                    <td className="text-right font-semibold tabular-nums">{percent(z.zero / z.count)}</td>
                    <td className="whitespace-nowrap text-[12.5px] text-fg-3">{relative(z.lastAt)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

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
        <CardBody className="grid gap-4">
          {popular.length === 0 ? (
            <p className="text-sm text-fg-3">Nenhum termo em alta no momento.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {popular.map((p) => (
                <li key={p.normalized} className="inline-flex items-center gap-1 rounded-full bg-sunken py-1 pl-3.5 pr-1 text-[13.5px] font-medium text-ink">
                  <span className="max-w-[24ch] truncate" title={p.query}>
                    {p.query}
                  </span>
                  <span className="text-[12px] tabular-nums text-fg-3">{number(p.count)}</span>
                  <ActionButton
                    action={hideSearchTerm}
                    fields={{ term: p.normalized }}
                    variant="ghost"
                    size="xs"
                    confirm="Esconder?"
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
            <TrendingUp className="size-4 text-[#2e7d4f]" /> Mais buscados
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
