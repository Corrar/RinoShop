import Link from "next/link";
import { Bike, ChevronLeft, ChevronRight } from "lucide-react";
import { GlassCard } from "@/components/motoboy/glass-card";
import { Empty, GroupLabel, PageHead, upper } from "@/components/motoboy/ui";
import { orderNumber } from "@/lib/constants";
import type { HistoryRide, RideHistory } from "@/lib/courier/cash-text";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";

const count = (n: number) => `${n} ${n === 1 ? "entrega" : "entregas"}`;
const dayName = (day: string) => upper(new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`)));
const CASH = { HAND: "está com você", SAID: "falta a loja conferir", DIFF: "a loja contou outro valor", OK: "conferido pela loja" } as const;

/** Só um registro do que foi feito: sem meta, comparação nem prêmio. Do cliente, só o bairro */
export function HistoryScreen({ history: h }: { history: RideHistory }) {
  const many = h.stores.length > 1;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <PageHead back={{ href: "/motoboy/ganhos", label: "Ganhos" }} title="Entregas feitas" />
      <nav aria-label="Mudar o mês" className="flex items-center justify-between gap-1">
        <Step month={h.prev} label="Mês anterior" icon={<ChevronLeft />} />
        <p className="min-w-0 text-center text-[15px] font-semibold leading-snug text-ink">{upper(h.label)}</p>
        <Step month={h.next} label="Mês seguinte" icon={<ChevronRight />} />
      </nav>
      {h.total === 0 ? (
        <Empty icon={<Bike />} title="Nenhuma entrega neste mês." />
      ) : (
        <GlassCard liquid tone="ok" label="Resumo do mês">
          <div>
          <p className="text-[28px] font-bold leading-tight tracking-[-0.03em] tabular-nums text-ink">{count(h.total)}</p>
          {many ? (
            <dl className="mt-3 grid gap-2 border-t border-line pt-3">
              {h.stores.map((s, i) => (
                <div key={i} className="flex items-baseline justify-between gap-3 text-[14.5px]">
                  <dt className="min-w-0 text-fg-2 [overflow-wrap:anywhere]">{s.store}</dt>
                  <dd className="font-semibold tabular-nums text-ink">{s.rides}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-0.5 text-[13.5px] text-fg-2 [overflow-wrap:anywhere]">{h.stores[0]?.store}</p>
          )}
          </div>
        </GlassCard>
      )}
      {h.days.map(({ day, rides }) => (
        <section key={day} aria-labelledby={`dia-${day}`} className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
          <GroupLabel id={`dia-${day}`}>
            {dayName(day)} · {count(rides.length)}
          </GroupLabel>
          <ul className="divide-y divide-line overflow-hidden rounded-[20px] vd">
            {rides.map((r) => (
              <Ride key={r.id} ride={r} store={many} />
            ))}
          </ul>
        </section>
      ))}
      {h.cut && <p className="px-1 text-[13px] text-fg-2">A lista mostra as entregas mais novas do mês. O total acima conta todas.</p>}
    </div>
  );
}

function Step({ month, label, icon }: { month: string | null; label: string; icon: React.ReactNode }) {
  const cls = "grid size-11 shrink-0 place-items-center rounded-full [&_svg]:size-5";
  return month ? (
    <Link href={`/motoboy/historico?m=${month}`} scroll={false} aria-label={label} className={cn(cls, "press vd text-ink")}>
      {icon}
    </Link>
  ) : (
    <span aria-hidden className={cn(cls, "text-fg-3 opacity-40")}>
      {icon}
    </span>
  );
}

function Ride({ ride: r, store }: { ride: HistoryRide; store: boolean }) {
  return (
    <li className="flex items-start gap-3 px-3.5 py-3 sm:px-5">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <b className="text-[14.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
          {orderNumber(r.number)}
          {r.neighborhood && ` · ${r.neighborhood}`}
        </b>
        {store && <span className="text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{r.store}</span>}
        {r.cash && (
          <span className="text-[13px] leading-snug text-fg-2">
            {money(r.cash.cents)} em dinheiro: {CASH[r.cash.state]}
          </span>
        )}
      </div>
      <div className="grid shrink-0 justify-items-end gap-0.5">
        <time dateTime={r.at} className="text-[13px] leading-snug tabular-nums text-fg-2">
          {new Date(r.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: r.tz })}
        </time>
        {r.payCents !== null && <span className="text-[13px] font-semibold leading-snug tabular-nums text-ink">Combinado: {money(r.payCents)}</span>}
      </div>
    </li>
  );
}
