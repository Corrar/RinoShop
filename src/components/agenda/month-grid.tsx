"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import type { AgendaTone } from "@/lib/agenda-colors";
import { clampDay, dayTitle, monthTitle, monthWeeks, sameMonth, stepView, viewSteps, WEEK_HEAD } from "@/lib/calendar-grid";
import { cn } from "@/lib/utils";
import { useSwipe } from "./use-swipe";

export type DayInfo = {
  /** não dá para escolher (sem vaga). O dia aparece apagado, mas o leitor de tela passa por ele */
  off?: boolean;
  /** apagado, mas dá para abrir (loja fechada, folga) */
  muted?: boolean;
  /** o que o leitor de tela diz depois da data: "3 atendimentos", "sem horário livre" */
  label?: string;
  /** pontos coloridos embaixo do número (até 3) */
  marks?: readonly AgendaTone[];
};
export type DayState = { selected: boolean; today: boolean; outside: boolean; off: boolean; muted: boolean };

export type MonthGridProps = {
  /** o que é este calendário, para o leitor de tela: "Dia do atendimento" */
  label: string;
  /** dia escolhido */
  value: string | null;
  onPick: (day: string) => void;
  /** qualquer dia do mês (ou da semana, recolhido) que aparece */
  view: string;
  onView: (day: string) => void;
  /** hoje no relógio da loja */
  today: string;
  min?: string;
  max?: string;
  /** só a semana de `view` */
  collapsed?: boolean;
  /** com ele, o título vira o botão que abre e recolhe o mês */
  onCollapsed?: (collapsed: boolean) => void;
  dayInfo?: (day: string) => DayInfo | undefined;
  /** desenho embaixo do número, no lugar dos pontos (contagem, etiquetas). Sem botão nem link dentro */
  renderDay?: (day: string, state: DayState) => ReactNode;
  /** compact: 48 px por semana. large: células altas, para etiquetas (outra altura: [--cell:60px] e [--cell-lg:96px]) */
  size?: "compact" | "large";
  /** entre o título e as setas: "Hoje" */
  action?: ReactNode;
  /** false: sem título nem setas (a tela tem as dela) */
  header?: boolean;
  className?: string;
};

const arrow = "hit relative grid size-9 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-hover aria-disabled:cursor-default aria-disabled:opacity-30 aria-disabled:hover:bg-transparent [&_svg]:size-5";

/**
 * O calendário do mês, usado por quem marca, pela Minha agenda e pelo painel. Recolhido, mostra só a semana. Setas,
 * Home/End e PageUp/PageDown andam pelos dias; no celular, deslizar troca o mês (ou a semana). Não guarda nada:
 * `value`, `view` e `collapsed` são de quem chama.
 */
export function MonthGrid({ label, value, onPick, view, onView, today, min, max, collapsed = false, onCollapsed, dayInfo, renderDay, size = "compact", action, header = true, className }: MonthGridProps) {
  const root = useRef<HTMLDivElement>(null);
  /** dia que o teclado alcançou; o foco vai até ele quando a tela dele chegar */
  const [cursor, setCursor] = useState<string | null>(null);
  const goTo = useRef<string | null>(null);
  const unit = collapsed ? "week" : "month";
  const steps = viewSteps(view, unit, { min, max });
  const weeks = monthWeeks(view);
  const shown = (day: string) => (collapsed ? weeks.some((w) => w.includes(view) && w.includes(day)) : sameMonth(day, view));
  const blocked = (day: string) => (min !== undefined && day < min) || (max !== undefined && day > max);
  const first = weeks.flat().find((d) => shown(d) && !blocked(d) && !dayInfo?.(d)?.off) ?? view;
  const stop = [cursor, value, today].find((d): d is string => d !== null && shown(d) && !blocked(d)) ?? first;

  useEffect(() => {
    if (!goTo.current) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-day="${goTo.current}"]`);
    goTo.current = null;
    el?.focus();
  }, [cursor, view]);

  const step = (dir: 1 | -1) => {
    const to = dir > 0 ? steps.next : steps.prev;
    if (to) onView(to);
  };
  const swipe = useSwipe(step);

  function onKey(e: KeyboardEvent) {
    const from = (e.target as HTMLElement).closest<HTMLElement>("[data-day]")?.dataset.day;
    if (!from || e.altKey || e.ctrlKey || e.metaKey) return;
    const next = stepView(from, e.key, e.shiftKey);
    if (!next) return;
    e.preventDefault();
    const to = clampDay(next, min, max);
    if (to === from) return;
    goTo.current = to;
    setCursor(to);
    if (!shown(to)) onView(to);
  }

  function pick(day: string) {
    if (blocked(day) || dayInfo?.(day)?.off) return;
    setCursor(null);
    onPick(day);
    if (!shown(day)) onView(day);
  }

  function toggle() {
    // recolher volta para a semana do dia escolhido, se ele é deste mês
    const anchor = [value, today].find((d) => d && sameMonth(d, view));
    if (!collapsed && anchor) onView(anchor);
    onCollapsed?.(!collapsed);
  }

  const title = (
    <span aria-live="polite" className="truncate">
      {monthTitle(view)}
    </span>
  );
  const titleClass = "min-w-0 text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink";

  return (
    <div ref={root} className={cn("grid grid-cols-[minmax(0,1fr)] gap-1", className)}>
      {header && (
        <div className="flex min-h-11 items-center gap-1">
          {onCollapsed ? (
            <button type="button" onClick={toggle} aria-expanded={!collapsed} className={cn(titleClass, "hit-y relative mr-auto flex items-center gap-1 rounded-[10px]")}>
              {title}
              <span className="sr-only">, {collapsed ? "ver o mês inteiro" : "ver só a semana"}</span>
              <ChevronDown aria-hidden className={cn("size-[18px] shrink-0 text-fg-2 transition-transform duration-300 motion-reduce:transition-none", !collapsed && "rotate-180")} />
            </button>
          ) : (
            <p className={cn(titleClass, "mr-auto flex")}>{title}</p>
          )}
          {action}
          <button type="button" onClick={() => step(-1)} aria-disabled={!steps.prev} aria-label={collapsed ? "Semana anterior" : "Mês anterior"} className={arrow}>
            <ChevronLeft aria-hidden />
          </button>
          <button type="button" onClick={() => step(1)} aria-disabled={!steps.next} aria-label={collapsed ? "Próxima semana" : "Próximo mês"} className={cn(arrow, "-mr-2")}>
            <ChevronRight aria-hidden />
          </button>
        </div>
      )}

      <div role="grid" aria-label={label} onKeyDown={onKey} className="touch-pan-y select-none" {...swipe}>
        <div role="row" className="grid grid-cols-7">
          {WEEK_HEAD.map((w) => (
            <span key={w.long} role="columnheader" aria-label={w.long} className={cn("pb-1 text-center text-[12px] font-medium text-fg-2", size === "large" && "lg:pb-2 lg:text-[13px]")}>
              {w.short}
            </span>
          ))}
        </div>
        {weeks.map((w) => {
          const open = !collapsed || w.includes(view);
          return (
            <div
              key={w[0]}
              role="row"
              inert={!open}
              className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-soft motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0")}
            >
              <div role="presentation" className="grid min-h-0 grid-cols-7 overflow-hidden">
                {w.map((day) => {
                  const info = dayInfo?.(day);
                  const off = blocked(day) || Boolean(info?.off);
                  const state: DayState = { selected: day === value, today: day === today, outside: !collapsed && !sameMonth(day, view), off, muted: Boolean(info?.muted) };
                  return (
                    <div key={day} role="gridcell" aria-selected={state.selected} className="grid min-w-0">
                      <button
                        type="button"
                        data-day={day}
                        tabIndex={day === stop ? 0 : -1}
                        aria-disabled={off || undefined}
                        aria-current={state.today ? "date" : undefined}
                        aria-label={[dayTitle(day), state.today && "hoje", info?.label].filter(Boolean).join(", ")}
                        onClick={() => pick(day)}
                        className={cn(
                          "group relative flex min-w-0 flex-col items-center rounded-[14px] outline-offset-[-2px] transition-colors",
                          off ? "cursor-default" : "hover:bg-hover",
                          size === "compact" ? "h-12 justify-center gap-0.5" : "min-h-[var(--cell,72px)] justify-start gap-1 rounded-none! border-t border-line px-0.5 pb-1.5 pt-1 lg:min-h-[var(--cell-lg,116px)] lg:items-stretch lg:px-1.5",
                          state.outside && (off ? "opacity-45" : "opacity-70"),
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-8 shrink-0 place-items-center rounded-full text-[15px] leading-none tabular-nums transition-colors",
                            state.selected
                              ? "bg-ink font-bold text-on-ink"
                              : cn(
                                  state.today ? "font-bold text-coral-deep ring-[1.5px] ring-inset ring-coral" : off || state.muted ? "font-normal" : "font-semibold",
                                  !state.today && (off || state.muted ? "text-fg-3" : "text-ink"),
                                  off && "opacity-55",
                                ),
                          )}
                        >
                          {Number(day.slice(8, 10))}
                        </span>
                        {renderDay ? (
                          renderDay(day, state)
                        ) : (
                          <span aria-hidden className="flex h-1.5 items-center gap-[3px]">
                            {info?.marks?.slice(0, 3).map((t, i) => <i key={i} data-agenda={t} className="size-1.5 rounded-full bg-(--ag)" />)}
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
