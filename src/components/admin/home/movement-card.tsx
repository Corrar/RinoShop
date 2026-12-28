"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { GlassPill, GlassTabs, useGlassPill } from "@/components/ui/glass";
import { RollingNumber } from "@/components/ui/rolling-number";
import {
  MOVE_KEYS,
  MOVE_LABEL,
  compareText,
  firstMove,
  moveCount,
  moveDayName,
  moveDayText,
  moveDays,
  moveTotal,
  periodRange,
  type HomePeriod,
  type MoveDay,
  type MoveKey,
  type Movement,
} from "@/lib/admin-home";
import { number } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CARD, HEADING } from "./look";

const LETTERS = ["D", "S", "T", "Q", "Q", "S", "S"];

/** Visitas, contatos e pedidos: o número tocado manda na frase e nas barras. Tudo troca no aparelho. */
export function MovementCard({ movement, period }: { movement: Movement; period: HomePeriod }) {
  const [tab, setTab] = useState<HomePeriod>(period);
  const range = periodRange(tab);
  const [key, setKey] = useState<MoveKey>(() => firstMove(movement, range));
  // guarda a data, não a posição: à meia-noite a lista anda um dia
  const [picked, setPicked] = useState<string | null>(null);

  const days = moveDays(movement, range);
  const today = days[days.length - 1].day;
  const day = days.find((d) => d.day === picked);
  const text = day ? moveDayText(day, key, today) : compareText(movement, key, range);

  return (
    <section className={cn(CARD, "px-5 pb-4 pt-3")} aria-labelledby="movimento">
      <div className="flex items-center justify-between gap-3">
        <h2 id="movimento" className={HEADING}>
          Movimento
        </h2>
        <GlassTabs
          label="Período"
          kind="radio"
          size="sm"
          // o toque ocupa a altura toda da trilha (44 px), não só a pílula
          className="-mr-1.5 shrink-0 [&_button]:before:absolute [&_button]:before:inset-x-0 [&_button]:before:-inset-y-1 [&_button]:before:content-['']"
          value={tab}
          onSelect={(k) => {
            setTab(k as HomePeriod);
            setPicked(null);
          }}
          items={[
            { key: "7d", label: "7 dias" },
            { key: "30d", label: "30 dias" },
          ]}
        />
      </div>

      <Totals
        movement={movement}
        range={range}
        active={key}
        onPick={(k) => {
          setKey(k);
          setPicked(null);
        }}
      />

      {/* com um dia escolhido, quem fala é o próprio gráfico (aria-valuetext) */}
      <p aria-live={day ? "off" : "polite"} className="mt-3 text-[14px] leading-snug text-fg-2">
        {text.strong && <b className="font-semibold text-ink">{text.strong}</b>} {text.rest}
      </p>

      {moveTotal(movement, key, range) > 0 && <Bars key={range} days={days} move={key} today={today} picked={day?.day ?? null} onPick={setPicked} />}
    </section>
  );
}

function Totals({ movement, range, active, onPick }: { movement: Movement; range: 7 | 30; active: MoveKey; onPick: (key: MoveKey) => void }) {
  const { track, pill, lens, handlers } = useGlassPill<HTMLDivElement>(active, { onPick: (k) => onPick(k as MoveKey) });
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = MOVE_KEYS[(MOVE_KEYS.indexOf(active) + step + MOVE_KEYS.length) % MOVE_KEYS.length];
    onPick(next);
    track.current?.querySelector<HTMLElement>(`[data-glass="${next}"]`)?.focus();
  };
  // a partir de 100.000 o número encostaria no vizinho em tela estreita
  const long = MOVE_KEYS.some((k) => moveTotal(movement, k, range) >= 100_000);
  return (
    <div ref={track} role="radiogroup" aria-label="O que ver" onKeyDown={onKey} className="glass-track -mx-3 mt-2.5 flex" {...handlers}>
      <GlassPill pill={pill} lens={lens} className="glass-pill-day" />
      {MOVE_KEYS.map((k) => {
        const total = moveTotal(movement, k, range);
        const on = k === active;
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={moveCount(k, total)}
            tabIndex={on ? 0 : -1}
            data-glass={k}
            data-on={on}
            onClick={() => onPick(k)}
            className="relative z-10 grid min-w-0 flex-1 gap-1 rounded-[22px] px-3 py-2.5 text-left"
          >
            <RollingNumber text={number(total)} className={cn("font-bold leading-none tracking-[-0.04em] text-ink tabular-nums", long ? "text-[27px] max-[389px]:text-[20px]" : "text-[27px]")} />
            <span className={cn("text-[13px] font-medium leading-tight", on ? "text-ink" : "text-fg-2")}>{MOVE_LABEL[k]}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * As barras são um controle só: em 30 dias cada uma tem 11 px, fina demais para o dedo. O toque
 * (ou o arrasto) escolhe a mais próxima; tocar na mesma de novo volta para a comparação.
 */
function Bars({ days, move, today, picked, onPick }: { days: MoveDay[]; move: MoveKey; today: string; picked: string | null; onPick: (day: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; on: boolean } | null>(null);
  const max = Math.max(1, ...days.map((d) => d[move]));
  const week = days.length === 7;
  const index = picked ? days.findIndex((d) => d.day === picked) : days.length - 1;
  const label = moveDayText(days[index], move, today);

  const at = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return days[Math.min(days.length - 1, Math.max(0, Math.floor(((clientX - r.left) / r.width) * days.length)))].day;
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || !e.buttons) return;
    if (!d.on) {
      if (Math.abs(e.clientX - d.x) < 8) return;
      d.on = true;
      box.current?.setPointerCapture(e.pointerId);
    }
    const day = at(e.clientX);
    if (day !== picked) onPick(day);
  };
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: days.length - 1 }[e.key];
    if (e.key === "Escape") return onPick(null);
    if (to === undefined) return;
    e.preventDefault();
    if (days[to]) onPick(days[to].day);
  };

  return (
    <div
      ref={box}
      role="slider"
      tabIndex={0}
      aria-label={`${MOVE_LABEL[move]} por dia`}
      aria-valuemin={1}
      aria-valuemax={days.length}
      aria-valuenow={index + 1}
      aria-valuetext={`${label.strong}: ${label.rest}`}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        drag.current = e.isPrimary ? { x: e.clientX, on: false } : null;
      }}
      onPointerMove={onPointerMove}
      onClick={(e) => {
        // o fim de um arrasto também vira clique: o dia já foi escolhido
        if (drag.current?.on) return;
        const day = at(e.clientX);
        onPick(day === picked ? null : day);
      }}
      className="mt-3 cursor-pointer touch-pan-y select-none rounded-[10px] outline-offset-4"
    >
      <div aria-hidden className="flex h-24 items-end">
        {days.map((d) => (
          <span key={d.day} className={cn("flex h-full min-w-0 flex-1 items-end justify-center", !week && "px-[1.5px]")}>
            <i
              style={{ height: `${Math.round((d[move] / max) * 100)}%` }}
              className={cn(
                "block min-h-1 w-full origin-bottom motion-safe:animate-[bar-up_.6s_var(--ease-soft)_both] motion-safe:transition-[height,background-color,opacity] motion-safe:duration-300",
                week ? "max-w-7 rounded-[7px]" : "max-w-3 rounded-[3px]",
                d.day === today ? "bg-brand" : d.day === picked ? "bg-ink" : "bg-ink/25",
                picked && d.day !== picked && "opacity-50",
              )}
            />
          </span>
        ))}
      </div>
      {week ? (
        <div aria-hidden className="mt-2 flex text-[12px] font-semibold leading-none">
          {days.map((d) => (
            <span key={d.day} className={cn("flex-1 text-center", d.day === (picked ?? today) ? "text-ink" : "text-fg-2")}>
              {LETTERS[new Date(`${d.day}T12:00:00Z`).getUTCDay()]}
            </span>
          ))}
        </div>
      ) : (
        <div aria-hidden className="mt-2 flex justify-between text-[12px] font-medium leading-none text-fg-2">
          <span>{moveDayName(days[0].day, today)}</span>
          <span>{moveDayName(days[14].day, today)}</span>
          <span className="font-semibold text-ink">hoje</span>
        </div>
      )}
    </div>
  );
}
