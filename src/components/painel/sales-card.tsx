"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { GlassPill, GlassTabs, useGlassPill } from "@/components/ui/glass";
import { RollingNumber } from "@/components/ui/rolling-number";
import { cn } from "@/lib/utils";

export type SalesDay = {
  key: string;
  value: number;
  /** número grande do dia: "502,00" */
  figure: string;
  /** "6 pedidos" */
  note: string;
};
export type QueueCell = { label: string; value: number; href: string; alert?: boolean };

const LETTERS = ["D", "S", "T", "Q", "Q", "S", "S"];
const NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const weekday = (key: string) => new Date(`${key}T12:00:00Z`).getUTCDay();

/** "hoje", "ontem", "terça" (i = posição na semana; 6 é hoje) */
const dayName = (key: string, i: number) => (i === 6 ? "hoje" : i === 5 ? "ontem" : NAMES[weekday(key)]);

/**
 * O cartão de vidro no topo do Início: um número grande, os últimos sete dias em barras (toque
 * ou arraste para ver outro dia) e a fila de pedidos, que abre a coluna dela no quadro.
 */
export function SalesCard({
  title,
  prefix,
  days,
  week,
  cells,
  children,
}: {
  /** "Vendas", "Atendimentos", "Contatos"… */
  title: string;
  /** "R$", menor que o número */
  prefix?: string;
  /** os últimos sete dias; o último é hoje */
  days: SalesDay[];
  week: { figure: string; note: string };
  cells: QueueCell[];
  children?: ReactNode;
}) {
  const [range, setRange] = useState<"dia" | "semana">("dia");
  // guarda o dia pela data: a página se atualiza sozinha e, à meia-noite, a semana anda
  const [picked, setPicked] = useState<string | null>(null);
  const today = days[days.length - 1];
  const found = days.findIndex((d) => d.key === picked);
  const index = found < 0 ? days.length - 1 : found;
  const day = days[index];
  const chart = days.some((d) => d.value > 0);
  function choose(key: string) {
    setPicked(key === today.key ? null : key);
    setRange("dia");
  }
  const shown = range === "semana" ? week : day;
  // dia sem venda encolhe, mas só por hoje: tocar em outro dia do gráfico não mexe no tamanho do cartão
  const quiet = today.value === 0;

  return (
    <section aria-labelledby="vendas" className="glass @container rounded-[32px] p-5 sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <h2 id="vendas" className="min-w-0 text-balance text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">
          {title} {range === "semana" ? "em 7 dias" : `${/pedid[oa]s$/.test(title) ? "" : "de "}${dayName(day.key, index)}`}
        </h2>
        {chart && (
          <GlassTabs
            label="Período"
            kind="radio"
            size="sm"
            className="shrink-0"
            value={range}
            onSelect={(k) => {
              setPicked(null);
              setRange(k as "dia" | "semana");
            }}
            items={[
              { key: "dia", label: "Dia" },
              { key: "semana", label: "7 dias" },
            ]}
          />
        )}
      </div>

      {/* sete dias sem venda: uma linha, sem gráfico nem número gigante */}
      <div aria-live="polite" className={cn("relative", !chart && "mt-1 flex items-baseline justify-between gap-3")}>
        {/* a chave recria a linha: o leitor de tela fala o valor inteiro, mesmo quando é igual ao anterior */}
        <p key={`${range}${day.key}`} className="sr-only">
          {prefix} {shown.figure}
        </p>
        <p aria-hidden className={cn(!chart && "order-last shrink-0", "mt-1.5 flex items-baseline gap-1.5 whitespace-nowrap font-bold leading-none tracking-[-0.05em] text-ink tabular-nums")}>
          {prefix && <span className={cn(!chart ? "text-[15px]" : quiet ? "text-[18px]" : "text-[min(26px,7.4cqi)]", "font-semibold tracking-[-0.02em] text-fg-2")}>{prefix}</span>}
          <RollingNumber text={shown.figure} className={!chart ? "text-[28px]" : quiet ? "text-[min(44px,12cqi)]" : "text-[min(64px,17cqi)]"} />
        </p>
        <p className="mt-1 text-[14px] leading-snug text-fg-2">{shown.note}</p>
      </div>

      {chart && <DayBars label={`${title} por dia`} prefix={prefix} days={days} index={index} week={range === "semana"} low={quiet} onChoose={choose} />}

      <ul className="mt-4 flex gap-2">
        {cells.map((c) => (
          // nunca mais estreita que a palavra: "Confirmados" cabe inteira e as vizinhas cedem
          <li key={c.label} className="min-w-min flex-1">
            <Link
              href={c.href}
              className={cn(
                "grid h-full content-start gap-1 rounded-[20px] px-3 py-3 leading-none transition-[background-color,transform] active:scale-[.97]",
                c.alert ? "bg-[#c8371f] text-white hover:bg-[#b5311b]" : "bg-ink/[.06] text-ink hover:bg-ink/[.1]",
              )}
            >
              <b className="text-[24px] font-bold tracking-[-0.03em] tabular-nums">{c.value}</b>
              <span className={cn("text-[min(13px,3.9cqi)] font-medium leading-tight", c.alert ? "text-white" : "text-fg-2")}>{c.label}</span>
            </Link>
          </li>
        ))}
      </ul>
      {children && <div className="-mb-2 mt-2.5 sm:-mb-3">{children}</div>}
    </section>
  );
}

/** As sete barras. Peça à parte: a pílula se prende à trilha quando o gráfico aparece */
function DayBars({ label, prefix, days, index, week, low, onChoose }: { label: string; prefix?: string; days: SalesDay[]; index: number; week: boolean; low: boolean; onChoose: (key: string) => void }) {
  const max = Math.max(1, ...days.map((d) => d.value));
  const { track, pill, lens, handlers } = useGlassPill<HTMLDivElement>(week ? null : days[index].key, { live: true, onPick: onChoose });
  return (
    <div ref={track} role="radiogroup" aria-label={label} className={cn("glass-track -mx-1.5 flex items-stretch", low ? "mt-3.5 h-[92px]" : "mt-5 h-[124px]")} {...handlers}>
      <GlassPill pill={pill} lens={lens} className="glass-pill-day" />
      {days.map((d, i) => {
        const on = !week && i === index;
        const strong = on || week;
        return (
          <button
            key={d.key}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${dayName(d.key, i)}: ${prefix ? `${prefix} ` : ""}${d.figure}, ${d.note}`}
            tabIndex={i === index ? 0 : -1}
            data-glass={d.key}
            data-on={on}
            onClick={() => onChoose(d.key)}
            onKeyDown={(e) => {
              const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
              const to = step && days[i + step];
              if (!to) return;
              e.preventDefault();
              onChoose(to.key);
              track.current?.querySelector<HTMLElement>(`[data-glass="${to.key}"]`)?.focus();
            }}
            className="relative z-10 flex min-w-0 flex-1 flex-col items-center gap-2 rounded-[22px] px-1.5 pb-2.5 pt-3"
          >
            <span className="flex w-full flex-1 items-end justify-center" aria-hidden>
              <i
                style={{ height: `${Math.round((d.value / max) * 100)}%` }}
                className={cn(
                  "block min-h-[4px] w-full max-w-[24px] origin-bottom rounded-[6px] transition-colors duration-300 motion-safe:animate-[bar-up_.6s_var(--ease-soft)_both]",
                  strong ? "bg-brand" : "bg-ink/25",
                )}
              />
            </span>
            <span aria-hidden className={cn("text-[12px] font-semibold leading-none", strong ? "text-ink" : "text-fg-2")}>
              {LETTERS[weekday(d.key)]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
