"use client";

import { Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Point = { day: string; label: string; views: number; contacts: number; coupons: number };

const VIEWS = "#FFB938";
const CONTACTS = "#12B886";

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
    <div className="rounded-2xl border-[.5px] border-line-2 bg-raised px-3.5 py-2.5 text-[12.5px] shadow-pop">
      <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-[.1em] text-fg-3">{label}</div>
      <div className="flex items-center gap-2">
        <i className="size-2 rounded-full" style={{ background: VIEWS }} />
        <span className="text-fg-2">Visitas</span>
        <b className="ml-auto pl-4 text-fg">{views}</b>
      </div>
      <div className="flex items-center gap-2">
        <i className="size-2 rounded-[3px]" style={{ background: CONTACTS }} />
        <span className="text-fg-2">Contatos</span>
        <b className="ml-auto pl-4 text-fg">{contacts}</b>
      </div>
      {views > 0 && (
        <div className="mt-1 text-[11px] text-fg-3">
          {Math.round((contacts / views) * 100)}% das visitas viraram contato
        </div>
      )}
    </div>
  );
}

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
                <stop offset="0%" stopColor={VIEWS} stopOpacity={0.32} />
                <stop offset="100%" stopColor={VIEWS} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="rgb(245 245 245 / .07)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "#7c7872", fontSize: 11 }}
              minTickGap={18}
              interval="preserveStartEnd"
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "#7c7872", fontSize: 11 }}
              width={44}
            />
            <Tooltip
              cursor={{ stroke: "rgb(245 245 245 / .25)", strokeWidth: 1, fill: "rgb(245 245 245 / .04)" }}
              content={<TooltipBox />}
            />
            <Bar dataKey="contacts" fill={CONTACTS} radius={[4, 4, 0, 0]} maxBarSize={14} />
            <Area
              type="monotone"
              dataKey="views"
              stroke={VIEWS}
              strokeWidth={2}
              fill="url(#viewsFill)"
              activeDot={{ r: 4, stroke: "#141413", strokeWidth: 2 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
