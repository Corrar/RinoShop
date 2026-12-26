"use client";

import { contactRate } from "@/lib/kpi";
import { Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART } from "./ui";

type Point = { day: string; label: string; views: number; contacts: number; coupons: number };

const VIEWS = CHART.red;
const CONTACTS = CHART.green;

function TooltipBox({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { dataKey?: string | number; value?: number | string }[];
  label?: string | number;
}) {
  if (!active || !payload?.length) return null;
  const get = (k: string) => Number(payload.find((p) => p.dataKey === k)?.value ?? 0);
  const views = get("views");
  const contacts = get("contacts");
  return (
    <div className="min-w-44 rounded-[20px] bg-card px-3.5 py-3 text-[12.5px] shadow-pop">
      <div className="mb-2 text-[12px] font-semibold text-ink">{label}</div>
      <div className="flex items-center gap-2">
        <i className="size-2 rounded-full" style={{ background: VIEWS }} />
        <span className="text-fg-2">Visitas</span>
        <b className="ml-auto pl-4 font-semibold text-ink tabular-nums">{views}</b>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <i className="size-2 rounded-[3px]" style={{ background: CONTACTS }} />
        <span className="text-fg-2">Contatos</span>
        <b className="ml-auto pl-4 font-semibold text-ink tabular-nums">{contacts}</b>
      </div>
      {views > 0 && (
        <div className="mt-2 border-t border-line pt-2 text-[11.5px] font-medium text-mint-deep">
          {Math.round(contactRate(contacts, views) * 100)}% das visitas viraram contato
        </div>
      )}
    </div>
  );
}

const tick = { fill: CHART.axis, fontSize: 11 };

/** Visitas (área) e contatos (barras) por dia — mesmo eixo, mesma unidade (quantidade). */
export function OverviewChart({ data }: { data: Point[] }) {
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-4 text-[12.5px] text-fg-2" aria-hidden>
        <span className="inline-flex items-center gap-2">
          <i className="h-0.5 w-4 rounded-full" style={{ background: VIEWS }} /> Visitas na página
        </span>
        <span className="inline-flex items-center gap-2">
          <i className="size-2.5 rounded-[3px]" style={{ background: CONTACTS }} /> Contatos (WhatsApp + ligações)
        </span>
      </div>
      <div className="h-[240px] w-full sm:h-[280px]" role="img" aria-label="Gráfico de visitas e contatos por dia">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }} barCategoryGap="28%">
            <defs>
              <linearGradient id="viewsFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={VIEWS} stopOpacity={0.16} />
                <stop offset="100%" stopColor={VIEWS} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: CHART.grid }}
              tick={tick}
              minTickGap={18}
              interval="preserveStartEnd"
            />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={tick} width={44} />
            <Tooltip
              cursor={{ stroke: "rgb(0 0 0 / .12)", strokeWidth: 1, fill: "rgb(0 0 0 / .03)" }}
              content={<TooltipBox />}
            />
            <Bar dataKey="contacts" fill={CONTACTS} radius={[4, 4, 0, 0]} maxBarSize={14} />
            <Area
              type="monotone"
              dataKey="views"
              stroke={VIEWS}
              strokeWidth={2}
              fill="url(#viewsFill)"
              activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2, fill: VIEWS }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
