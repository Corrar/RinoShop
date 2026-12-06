import type { Metadata } from "next";
import { Lightbulb, SearchX, TrendingUp, Search, Hash } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader, Table } from "@/components/ui/misc";
import { Segmented } from "@/components/ui/segmented";
import { Badge } from "@/components/ui/badge";
import { StatCard } from "@/components/ui/stat-card";
import { ChartLegend, SearchVolumeChart } from "@/components/admin/charts";
import { Kpi, Meter, sp } from "@/components/admin/bits";
import { getSearchInsights } from "@/lib/queries/admin";
import { VIVID } from "@/lib/constants";
import { number, percent, relative } from "@/lib/format";

export const metadata: Metadata = { title: "Buscas" };

const RANGES = [7, 30, 90] as const;

export default async function SearchInsightsPage({ searchParams }: PageProps<"/admin/buscas">) {
  const params = await searchParams;
  const days = RANGES.find((r) => String(r) === sp(params.dias)) ?? 30;
  const s = await getSearchInsights(days);
  const maxTop = Math.max(1, ...s.top.map((t) => t.count));
  const neverFound = s.zero.filter((z) => z.zero === z.count);

  return (
    <div className="grid grid-cols-1 gap-7">
      <PageHeader
        eyebrow="Insights"
        title="O que a cidade procura"
        description="Tudo que as pessoas digitam na busca do RinoShop. As buscas sem resultado mostram negócios que Rinópolis quer e ninguém oferece no app."
        actions={
          <Segmented
            className="bg-card shadow-mat ring-[.5px] ring-line-2"
            items={RANGES.map((r) => ({ label: `${r} dias`, href: `/admin/buscas?dias=${r}`, active: r === days }))}
          />
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Buscas" icon={<Search />} accent={VIVID.sky} value={number(s.total)} hint={`${(s.total / days).toFixed(1).replace(".", ",")} por dia`} />
        <Kpi label="Termos únicos" icon={<Hash />} accent={VIVID.lavender} value={number(s.unique)} />
        <Kpi label="Sem resultado" icon={<SearchX />} accent={VIVID.coral} value={percent(s.zeroRate)} hint={`${number(s.zeroCount)} buscas`} />
        <Kpi label="Oportunidades" icon={<Lightbulb />} accent={VIVID.amber} value={number(neverFound.length)} hint="termos que nunca acharam nada" />
      </div>

      <Card>
        <CardHeader className="flex-wrap">
          <div>
            <div className="eyebrow mb-1.5 !text-[10.5px] !text-fg-3">Últimos {days} dias</div>
            <CardTitle className="text-xl">Volume por dia</CardTitle>
          </div>
          <ChartLegend
            items={[
              { label: "Com resultado", color: VIVID.sky },
              { label: "Sem resultado", color: VIVID.coral },
            ]}
          />
        </CardHeader>
        <CardBody className="pt-4">
          {s.total ? <SearchVolumeChart data={s.daily} /> : <EmptyState title="Sem buscas no período" />}
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <StatCard
          label="A cidade procura e ninguém oferece"
          icon={<Lightbulb />}
          color={VIVID.amber}
          value={neverFound.length ? neverFound.slice(0, 3).map((z) => z.display).join(", ") : "Nenhum"}
          caption="Termos buscados que nunca retornaram uma loja — fale com comerciantes desses ramos."
          className="[&>div:nth-child(2)]:text-[30px] [&>div:nth-child(2)]:leading-[1.05] [&>div:nth-child(2)]:capitalize"
          rows={s.zero.slice(0, 8).map((z) => ({
            label: <span className="capitalize">{z.display}</span>,
            value: `${z.zero}× sem resultado`,
            hint: z.zero === z.count ? "nunca achou" : percent(z.zero / z.count),
          }))}
        />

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
                    <td>
                      <span className="font-medium capitalize">{z.display}</span>
                      {z.zero === z.count && (
                        <Badge tone="amber" className="ml-2">
                          oportunidade
                        </Badge>
                      )}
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

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="size-4 text-mint" /> Mais buscados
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
                      <span className="w-5 font-mono text-[11px] text-fg-3">{String(i + 1).padStart(2, "0")}</span>
                      <span className="truncate font-medium capitalize">{t.display}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-fg-2">
                      {number(t.count)}
                      <span className="ml-2 text-fg-3">~{t.avgResults.toFixed(1).replace(".", ",")} res.</span>
                    </span>
                  </div>
                  <Meter value={t.count / maxTop} color={t.zero / t.count > 0.3 ? VIVID.coral : VIVID.sky} />
                </li>
              ))}
            </ol>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
