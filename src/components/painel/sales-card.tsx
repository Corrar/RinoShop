"use client";

import { Children, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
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
 * O dinheiro do dia numa faixa baixa: o número à esquerda e a semana em barrinhas à direita. Tocar abre
 * o gráfico grande, com um dia de cada vez. Os números da fila só aparecem quando há o que ver.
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
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<"dia" | "semana">("dia");
  // guarda o dia pela data: a página se atualiza sozinha e, à meia-noite, a semana anda
  const [picked, setPicked] = useState<string | null>(null);
  const today = days[days.length - 1];
  const found = days.findIndex((d) => d.key === picked);
  const index = found < 0 ? days.length - 1 : found;
  const day = days[index];
  // só hoje teve venda: não há semana para comparar
  const chart = days.some((d) => d.value > 0 && d.key !== today.key);
  const max = Math.max(1, ...days.map((d) => d.value));
  function choose(key: string) {
    setPicked(key === today.key ? null : key);
    setRange("dia");
  }
  function toggle() {
    setOpen(!open);
    // fechado, a faixa fala sempre de hoje
    setPicked(null);
    setRange("dia");
  }
  const shown = range === "semana" ? week : day;
  // dia zerado: a frase já diz tudo, e o R$ 0,00 grande só ocuparia espaço
  const quiet = !open && today.value === 0;

  return (
    <section aria-labelledby="vendas" className="glass @container rounded-[28px] px-5 py-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 id="vendas" className="text-[13.5px] font-medium leading-tight text-fg-2">
            {title} {range === "semana" ? "em 7 dias" : `${/pedid[oa]s$/.test(title) ? "" : "de "}${dayName(day.key, index)}`}
          </h2>
          <div aria-live="polite">
            {/* a chave recria a linha: o leitor de tela fala o valor inteiro, mesmo quando é igual ao anterior */}
            {!quiet && (
              <p key={`${range}${day.key}`} className="sr-only">
                {prefix} {shown.figure}
              </p>
            )}
            {!quiet && (
              <p aria-hidden className="mt-1.5 flex items-baseline gap-1 whitespace-nowrap font-bold leading-none tracking-[-0.045em] text-ink tabular-nums">
                {prefix && <span className="text-[15px] font-semibold tracking-[-0.02em] text-fg-2">{prefix}</span>}
                <RollingNumber text={shown.figure} className="text-[min(34px,10cqi)]" />
              </p>
            )}
            <p className={cn("mt-1 leading-snug", quiet ? "text-[15px] font-semibold text-ink" : "text-[13px] text-fg-2")}>{shown.note}</p>
          </div>
        </div>
        {chart && (
          <button type="button" onClick={toggle} aria-expanded={open} aria-controls="vendas-semana" aria-label={open ? "Fechar o gráfico da semana" : "Ver a semana"} className="-mr-2 flex h-16 shrink-0 items-center gap-2 rounded-[18px] px-2 active:scale-[.97]">
            {!open && (
              <span aria-hidden className="flex h-10 items-end gap-[5px]">
                {days.map((d) => (
                  <i key={d.key} style={{ height: `${Math.round((d.value / max) * 100)}%` }} className={cn("block min-h-[4px] w-[7px] rounded-[3px]", d.key === today.key ? "bg-brand" : "bg-ink/20")} />
                ))}
              </span>
            )}
            <ChevronDown aria-hidden className={cn("size-[18px] text-fg-3 transition-transform", open && "rotate-180")} />
          </button>
        )}
      </div>

      {chart && open && (
        <div id="vendas-semana">
          <DayBars label={`${title} por dia`} prefix={prefix} days={days} index={index} week={range === "semana"} onChoose={choose} />
          <GlassTabs
            label="Período"
            kind="radio"
            size="sm"
            fill
            className="mt-3"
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
        </div>
      )}

      {cells.length > 0 && (
        <ul className="-mx-1 mt-2 flex flex-wrap gap-x-2">
          {cells.map((c) => (
            <li key={c.label}>
              {/* a pílula tem 34 px e o toque, 44 */}
              <Link href={c.href} className="group flex h-11 items-center">
                <span
                  className={cn(
                    "flex h-[34px] items-center gap-1.5 rounded-full px-3.5 leading-none transition-[background-color,transform] group-active:scale-[.97]",
                    c.alert ? "bg-[#c8371f] text-white group-hover:bg-[#b5311b]" : "bg-ink/[.06] text-ink group-hover:bg-ink/[.1]",
                  )}
                >
                  <b className="text-[14.5px] font-bold tracking-[-0.02em] tabular-nums">{c.value}</b>
                  <span className={cn("text-[13px] font-medium lowercase leading-none", c.alert ? "text-white" : "text-fg-2")}>{c.label}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {Children.toArray(children).length > 0 && <div className="-mb-2 mt-2 border-t border-line">{children}</div>}
    </section>
  );
}

/** As sete barras. Peça à parte: a pílula se prende à trilha quando o gráfico aparece */
function DayBars({ label, prefix, days, index, week, onChoose }: { label: string; prefix?: string; days: SalesDay[]; index: number; week: boolean; onChoose: (key: string) => void }) {
  const max = Math.max(1, ...days.map((d) => d.value));
  const { track, pill, lens, handlers } = useGlassPill<HTMLDivElement>(week ? null : days[index].key, { live: true, onPick: onChoose });
  return (
    <div ref={track} role="radiogroup" aria-label={label} className={"glass-track -mx-1.5 mt-3 flex h-[108px] items-stretch"} {...handlers}>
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
