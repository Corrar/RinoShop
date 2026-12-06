"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
  type TooltipValueType,
} from "recharts";
import { money, moneyCompact, number } from "@/lib/format";

type TipProps = TooltipContentProps<TooltipValueType, string | number>;

const C = {
  mint: "#12B886",
  coral: "#EE5641",
  amber: "#FFB938",
  lavender: "#C9B8FF",
  sky: "#6CC4FF",
  grid: "rgba(245,245,245,0.07)",
  axis: "#7C7872",
};

const axisProps = {
  stroke: C.axis,
  tick: { fill: C.axis, fontSize: 11, fontFamily: "var(--font-jetbrains), monospace" },
  tickLine: false,
  axisLine: false,
} as const;

type Row = { name: string; value: number; color: string; format?: "money" | "number" };

/** Tooltip no estilo dos cards (superfície escura, hairline, raio grande) */
function CardTooltip({ title, rows }: { title?: string; rows: Row[] }) {
  return (
    <div className="min-w-44 rounded-2xl border-[.5px] border-line-2 bg-[#141413]/95 px-3.5 py-3 text-[12.5px] shadow-pop backdrop-blur">
      {title && <div className="eyebrow mb-2 !text-[10px] !text-fg-3">{title}</div>}
      <div className="grid grid-cols-1 gap-1.5">
        {rows.map((r) => (
          <div key={r.name} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-2 text-fg-2">
              <i className="size-2 rounded-full" style={{ background: r.color }} />
              {r.name}
            </span>
            <b className="font-semibold tabular-nums">{r.format === "number" ? number(r.value) : money(r.value)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export type CashflowPoint = { label: string; revenue: number; expenses: number; profit: number; fees: number };

/** Receita × despesas (barras) + lucro (linha), últimos 12 meses */
export function CashflowChart({ data }: { data: CashflowPoint[] }) {
  return (
    <div className="h-[280px] w-full sm:h-[320px]">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 4, left: -8, bottom: 0 }} barGap={3} barCategoryGap="22%">
          <defs>
            <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.mint} stopOpacity={1} />
              <stop offset="100%" stopColor={C.mint} stopOpacity={0.55} />
            </linearGradient>
            <linearGradient id="exp" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.coral} stopOpacity={0.95} />
              <stop offset="100%" stopColor={C.coral} stopOpacity={0.5} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" />
          <YAxis {...axisProps} width={64} tickFormatter={(v: number) => moneyCompact(v)} />
          <Tooltip
            cursor={{ fill: "rgba(245,245,245,0.04)" }}
            content={(p: TipProps) => {
              if (!p.active || !p.payload?.length) return null;
              const d = p.payload[0].payload as CashflowPoint;
              return (
                <CardTooltip
                  title={String(p.label)}
                  rows={[
                    { name: "Receita", value: d.revenue, color: C.mint },
                    { name: "Taxas", value: d.fees, color: C.lavender },
                    { name: "Despesas", value: d.expenses, color: C.coral },
                    { name: "Lucro", value: d.profit, color: C.amber },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="revenue" name="Receita" fill="url(#rev)" radius={[6, 6, 2, 2]} maxBarSize={22} />
          <Bar dataKey="expenses" name="Despesas" fill="url(#exp)" radius={[6, 6, 2, 2]} maxBarSize={22} />
          <Line
            type="monotone"
            dataKey="profit"
            name="Lucro"
            stroke={C.amber}
            strokeWidth={2.2}
            dot={{ r: 2.5, fill: C.amber, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: C.amber, stroke: "#0B0B0B", strokeWidth: 2 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChartLegend({ items }: { items: { label: string; color: string; line?: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-fg-3">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <i className={i.line ? "h-0.5 w-3.5 rounded-full" : "size-2.5 rounded-[4px]"} style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

export type DailyPoint = { label: string; total: number; zero: number };

/** Volume diário de buscas (empilhado: com resultado × sem resultado) */
export function SearchVolumeChart({ data }: { data: DailyPoint[] }) {
  const rows = data.map((d) => ({ ...d, found: d.total - d.zero }));
  return (
    <div className="h-[220px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barCategoryGap="18%">
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={18} />
          <YAxis {...axisProps} allowDecimals={false} width={36} />
          <Tooltip
            cursor={{ fill: "rgba(245,245,245,0.04)" }}
            content={(p: TipProps) => {
              if (!p.active || !p.payload?.length) return null;
              const d = p.payload[0].payload as DailyPoint & { found: number };
              return (
                <CardTooltip
                  title={String(p.label)}
                  rows={[
                    { name: "Com resultado", value: d.found, color: C.sky, format: "number" },
                    { name: "Sem resultado", value: d.zero, color: C.coral, format: "number" },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="found" stackId="a" fill={C.sky} maxBarSize={16} />
          <Bar dataKey="zero" stackId="a" fill={C.coral} radius={[5, 5, 0, 0]} maxBarSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export type DonutSlice = { label: string; value: number; color: string };

/** Rosca simples com total no centro (valores em centavos) */
export function DonutChart({ data, centerLabel }: { data: DonutSlice[]; centerLabel?: string }) {
  const total = data.reduce((a, b) => a + b.value, 0);
  const slices = data.filter((d) => d.value > 0);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[220px]">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={slices.length ? slices : [{ label: "—", value: 1, color: "#222220" }]}
            dataKey="value"
            nameKey="label"
            innerRadius="68%"
            outerRadius="100%"
            paddingAngle={slices.length > 1 ? 2.5 : 0}
            cornerRadius={6}
            stroke="none"
            isAnimationActive
          >
            {(slices.length ? slices : [{ label: "—", value: 1, color: "#222220" }]).map((s) => (
              <Cell key={s.label} fill={s.color} />
            ))}
          </Pie>
          {slices.length > 0 && (
            <Tooltip
              content={(p: TipProps) => {
                if (!p.active || !p.payload?.length) return null;
                const s = p.payload[0].payload as DonutSlice;
                return <CardTooltip rows={[{ name: s.label, value: s.value, color: s.color }]} />;
              }}
            />
          )}
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="eyebrow !text-[10px] !text-fg-3">{centerLabel ?? "Total"}</div>
          <div className="font-display text-xl font-bold tracking-[-0.04em]">{moneyCompact(total)}</div>
        </div>
      </div>
    </div>
  );
}
