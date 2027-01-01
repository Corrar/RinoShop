"use client";

import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Check, CircleHelp, Lock } from "lucide-react";
import type { AgendaTone } from "@/lib/agenda-colors";
import { fromMinutes } from "@/lib/booking";
import { dayTitle, freeGaps, gapAt, hourWindow, layoutDay, openMinute, WEEK_HEAD, weekdayOf, type Span } from "@/lib/calendar-grid";
import { cn } from "@/lib/utils";
import { ProAvatar } from "./pro-avatar";
import type { StoreNow } from "./use-store-now";
import { useSwipe } from "./use-swipe";

/** Uma coluna: uma pessoa num dia (Dia) ou um dia (Semana) */
export type TimelineColumn = {
  id: string;
  day: string;
  /** para o leitor de tela: "Ana" ou "Quarta, 30 de dezembro" */
  label: string;
  /** o que aparece no alto: DayHead, ProHead ou outro desenho. Nenhuma coluna com `head` = sem cabeçalho */
  head?: ReactNode;
  /** turnos em minutos (vazio = não atende) */
  open: readonly (readonly [number, number])[];
  /** no alto da coluna sem atendimento: "Fechado", "Folga" */
  note?: string;
};
export type TimelineEvent = Span & {
  id: string;
  /** colunas em que aparece (o bloqueio da loja toda vai em todas) */
  columns: readonly string[];
  /** note = compromisso anotado pela loja: listras na cor de quem atende */
  kind: "item" | "block" | "note";
  /** note de turma ou de toda semana: o que é já vem em `text`, e não é um compromisso que a loja anotou */
  fixed?: boolean;
  title: string;
  /** segunda linha: o serviço */
  text?: string;
  tone: AgendaTone;
  /** o mesmo `tone` de itemState(): wait ganha borda tracejada; done fica apagado */
  state?: "wait" | "ok" | "now" | "done";
  /** situação por escrito, para o leitor de tela: "Esperando você" */
  stateText?: string;
  /** bloqueio que vale para a coluna inteira: fica por baixo, na largura toda, e quem está marcado aparece em cima */
  back?: boolean;
};
export type TimelineGap = Span & { column: string; day: string };

export type TimelineProps = {
  label: string;
  columns: readonly TimelineColumn[];
  events: readonly TimelineEvent[];
  /** agora no relógio da loja (useStoreNow) */
  now: StoreNow;
  /** passo dos horários da loja, em minutos: o toque no vão cai nele */
  step: number;
  onEvent?: (id: string) => void;
  /** toque num vão livre: 1 hora a partir do toque (menos, se o vão acabar antes) */
  onGap?: (gap: TimelineGap) => void;
  /** toque no alto da coluna: abrir o dia ou a pessoa */
  onHead?: (columnId: string) => void;
  /** deslizar para o lado (até 3 colunas; com mais, o lado rola) */
  onSwipe?: (dir: 1 | -1) => void;
  /** compromisso sendo criado: fica desenhado enquanto a folha está aberta */
  draft?: (Span & { column: string; title?: string }) | null;
  /** mudou = rola de novo até agora (ou até o primeiro horário) */
  scrollKey?: string;
  hourPx?: number;
  /** largura mínima de cada coluna, em px */
  columnMin?: number;
  /** a altura é de quem chama: "h-[60dvh]" */
  className?: string;
};

const GUTTER = 46;
/** espaço para a primeira hora não encostar no alto */
const TOP = 10;
/** e a última não sumir no canto redondo do cartão */
const BOTTOM = 22;
const MIN_PX = 24;
/** beirada do bloqueio que sobra ao lado de quem está marcado em cima dele */
const EDGE = 20;

/**
 * Linha do tempo de um dia (uma coluna por pessoa) ou de vários dias: horas à esquerda, blocos na altura da duração,
 * bloqueios listrados e a linha do agora. Rola dentro dela mesma, com horas e cabeçalho parados. Só desenha: o que cada
 * toque faz é de quem chama.
 */
export function Timeline({ label, columns, events, now, step, onEvent, onGap, onHead, onSwipe, draft, scrollKey = "", hourPx = 64, columnMin = 88, className }: TimelineProps) {
  const box = useRef<HTMLDivElement>(null);
  const { from, to } = hourWindow(columns.flatMap((c) => c.open), draft ? [...events, draft] : events);
  const px = hourPx / 60;
  const y = (minute: number) => (minute - from) * px + TOP;
  const height = (to - from) * px + TOP + BOTTOM;
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60);
  const narrow = columns.length <= 3;
  const swipe = useSwipe(narrow ? onSwipe : undefined);
  const nowIn = columns.some((c) => c.day === now.day) && now.minute >= from && now.minute <= to;
  const heads = columns.some((c) => c.head);

  const today = nowIn ? columns.filter((c) => c.day === now.day).map((c) => c.id) : null;
  const target = openMinute(events.filter((e) => e.kind !== "block" && (!today || e.columns.some((id) => today.includes(id)))), Math.min(...columns.flatMap((c) => c.open.map((o) => o[0]))), today && now.minute);
  // vale a hora em que a tela abriu: a cada minuto nada se mexe debaixo do dedo
  const [seen, setSeen] = useState({ key: scrollKey, at: target });
  if (seen.key !== scrollKey) setSeen({ key: scrollKey, at: target });
  const opened = Number.isFinite(seen.at) ? Math.max(0, y(seen.at) - TOP) : 0;
  const top = useRef(0);
  useLayoutEffect(() => {
    top.current = opened;
  });
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = top.current;
  }, [scrollKey]);

  function tapGap(e: MouseEvent<HTMLButtonElement>, c: TimelineColumn, gap: Span) {
    // teclado (sem posição): começo do vão
    const at = e.detail === 0 ? gap.start : gap.start + (e.clientY - e.currentTarget.getBoundingClientRect().top) / px;
    onGap?.({ ...gapAt(gap, at, step), column: c.id, day: c.day });
  }

  return (
    <div
      ref={box}
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn("no-scrollbar relative overflow-auto bg-card outline-offset-[-2px]", className)}
      // --rest: do ponto em que abre até o fim do dia. Quem chama pode parar a caixa aí, sem completar com horas que já passaram
      style={{ touchAction: onSwipe && narrow ? "pan-y pinch-zoom" : undefined, ["--rest" as string]: `${Math.ceil(height - opened) + (heads ? 66 : 0)}px` }}
      {...swipe}
    >
      <div style={{ minWidth: GUTTER + columns.length * columnMin, ["--head" as string]: heads ? "66px" : "6px" }}>
        {heads && (
          <div className="sticky top-0 z-30 flex border-b border-line bg-card">
            <span className="sticky left-0 z-10 shrink-0 bg-card" style={{ width: GUTTER }} />
            {columns.map((c) => (
              <div key={c.id} className="grid min-w-0 flex-1 basis-0 grid-cols-[minmax(0,1fr)]">
                {onHead ? (
                  <button type="button" onClick={() => onHead(c.id)} aria-label={`Abrir ${c.label}`} className="flex min-h-11 min-w-0 flex-col rounded-[12px] outline-offset-[-2px] transition-colors hover:bg-hover">
                    {c.head}
                  </button>
                ) : (
                  <div className="min-h-11 min-w-0">{c.head}</div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="relative flex" style={{ height }}>
          <div aria-hidden className="sticky left-0 z-20 shrink-0 bg-card" style={{ width: GUTTER }}>
            {hours.map((h) => (
              <span
                key={h}
                className={cn("absolute right-2 -translate-y-1/2 text-[11.5px] font-medium leading-none tabular-nums text-fg-2", nowIn && Math.abs(h - now.minute) * px < 14 && "invisible")}
                style={{ top: y(h) }}
              >
                {h === 1440 ? "24:00" : fromMinutes(h)}
              </span>
            ))}
            {nowIn && (
              <span className="absolute right-1 -translate-y-1/2 rounded-full bg-coral px-1.5 py-[3px] text-[11px] font-bold leading-none tabular-nums text-white" style={{ top: y(now.minute) }}>
                {fromMinutes(now.minute)}
              </span>
            )}
          </div>

          {columns.map((c) => {
            const mine = events.filter((e) => e.columns.includes(c.id));
            const past = c.day < now.day;
            const after = c.day === now.day ? Math.floor(now.minute / step) * step : 0;
            const gaps = onGap && !past ? freeGaps(c.open, mine, after).filter((g) => g.end - g.start >= 5) : [];
            // o que passa da janela (férias, dia inteiro) é cortado nela: o nome fica à vista
            const seen = mine.map((e) => ({ e, start: Math.min(Math.max(e.start, from), to - 1), end: Math.min(e.end, to) }));
            const min = Math.ceil(MIN_PX / px);
            // dia fechado com um bloqueio menor dentro: o menor fica por cima, sem dividir a largura do maior
            const inner = (s: (typeof seen)[number]) => seen.some((o) => o.e.back && o !== s && o.start <= s.start && o.end >= s.end && o.end - o.start > s.end - s.start);
            const under = seen.filter((s) => s.e.back && !inner(s));
            const backs = layoutDay(under, min).map((p) => ({ ...p, inset: false }));
            // em cima de um bloqueio, o atendimento deixa a beirada dele à vista (e ao toque)
            const fronts = layoutDay(seen.filter((s) => !under.includes(s)), min).map((p) => ({ ...p, inset: backs.some((b) => b.top < p.top + p.height && p.top < b.top + b.height) }));
            const placed = [...backs, ...fronts];
            const parts = [...gaps.map((gap) => ({ at: gap.start, gap, box: null })), ...placed.map((p) => ({ at: p.item.start, gap: null, box: p }))].sort((a, b) => a.at - b.at);
            const closed = freeGaps([[from, to]], c.open.map(([start, end]) => ({ start, end })));
            return (
              <div key={c.id} role="group" aria-label={c.label} className="relative min-w-0 flex-1 basis-0 border-l border-line">
                {closed.map((g) => (
                  <span key={g.start} aria-hidden className="absolute inset-x-0 bg-sunken/55" style={{ top: g.start === from ? 0 : y(g.start), height: (g.end - g.start) * px + (g.start === from ? TOP : 0) + (g.end === to ? BOTTOM : 0) }} />
                ))}
                {hours.map((h) => (
                  <span key={h} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-line" style={{ top: y(h) }}>
                    {h < to && <i className="absolute inset-x-0 border-t border-dashed border-line opacity-70" style={{ top: hourPx / 2 }} />}
                  </span>
                ))}
                {c.note && !c.open.length && <p className="absolute inset-x-1 top-4 text-center text-[12px] font-medium text-fg-2">{c.note}</p>}
                {parts.map((p) =>
                  p.gap ? (
                    <button
                      key={`livre-${p.gap.start}`}
                      type="button"
                      onClick={(e) => tapGap(e, c, p.gap)}
                      aria-label={`Livre das ${fromMinutes(p.gap.start)} às ${fromMinutes(p.gap.end)}, ${c.label}. Novo compromisso`}
                      className="absolute inset-x-0 cursor-copy rounded-[8px] outline-offset-[-2px] transition-colors hover:bg-hover"
                      style={{ top: y(p.gap.start), height: (p.gap.end - p.gap.start) * px }}
                    />
                  ) : (
                    <Block key={p.box.item.e.id} e={p.box.item.e} top={y(p.box.top)} height={p.box.height * px} col={p.box.col} cols={p.box.cols} inset={p.box.inset} back={backs.includes(p.box)} onOpen={onEvent} />
                  ),
                )}
                {draft?.column === c.id && (
                  <span aria-hidden className="pointer-events-none absolute inset-x-[2px] z-10 truncate rounded-[9px] border-2 border-dashed border-ink bg-card px-1.5 py-1 text-[12px] font-semibold leading-tight text-ink shadow-float" style={{ top: y(draft.start) + 1, height: Math.max((draft.end - draft.start) * px - 2, MIN_PX) }}>
                    {draft.title || "Novo"}
                  </span>
                )}
                {c.day === now.day && nowIn && (
                  <span aria-hidden className="pointer-events-none absolute inset-x-0 z-10 h-[2px] -translate-y-1/2 bg-coral before:absolute before:-left-[4px] before:top-1/2 before:size-2 before:-translate-y-1/2 before:rounded-full before:bg-coral" style={{ top: y(now.minute) }} />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** O bloco: nome, serviço e hora, conforme a altura deixa */
function Block({ e, top, height, col, cols, inset, back, onOpen }: { e: TimelineEvent; top: number; height: number; col: number; cols: number; inset: boolean; back: boolean; onOpen?: (id: string) => void }) {
  const block = e.kind === "block";
  const note = e.kind === "note";
  // faixa estreita (equipe na Semana do celular): só o primeiro nome, sem reticências
  const [first, ...rest] = e.title.split(" ");
  const done = e.state === "done";
  const hours = block && e.start === 0 && e.end === 1440 ? "dia inteiro" : `das ${fromMinutes(e.start)} às ${e.end === 1440 ? "24:00" : fromMinutes(e.end)}`;
  const Icon = block ? Lock : e.state === "wait" ? CircleHelp : done ? Check : null;
  const lines = height >= 58 ? 3 : height >= 40 ? 2 : 1;
  // bloco alto quebra o nome em duas linhas; no baixo só cabe uma
  const slim = lines === 3 ? ["@max-[36px]:line-clamp-none @max-[36px]:whitespace-nowrap", "@max-[36px]:hidden"] : ["@max-[52px]:text-[11px] @max-[52px]:text-clip!", "@max-[52px]:hidden"];
  return (
    <button
      type="button"
      onClick={() => onOpen?.(e.id)}
      data-agenda={e.tone}
      aria-label={[block && e.title !== "Bloqueado" ? `Bloqueado: ${e.title}` : note && !e.fixed ? `Compromisso: ${e.title}` : e.title, e.text, hours, e.stateText].filter(Boolean).join(", ")}
      className={cn(
        "@container absolute flex min-w-0 flex-col overflow-clip rounded-[9px] text-left leading-tight transition-[filter] hover:brightness-[.97] focus-visible:z-[2]",
        !back && "z-[1]",
        lines === 1 ? "justify-center py-0" : "py-1",
        cols > 1 ? "px-1" : "px-2",
        block
          ? "agenda-stripes text-fg"
          : cn("border-l-[3px]", done ? "border-(--ag)/50 bg-sunken text-fg-2" : cn("border-(--ag) text-(--ag-ink)", note ? "agenda-note" : "bg-(--ag-soft)"), e.state === "wait" && "outline-[1.5px] -outline-offset-[1.5px] outline-dashed outline-(--ag)"),
        e.state === "now" && "ring-2 ring-(--ag)",
      )}
      style={{ top: top + 1, height: height - 2, left: `calc((100% - ${inset ? EDGE : 0}px) * ${col / cols} + 2px)`, width: `calc((100% - ${inset ? EDGE : 0}px) / ${cols} - 4px)` }}
    >
      {/* férias e dia fechado são mais altos que a tela: o texto acompanha a rolagem, logo abaixo do cabeçalho */}
      <span className={cn("flex min-w-0 flex-col", back && "sticky top-(--head)")}>
        <span className="flex min-w-0 items-center gap-1">
          {Icon && <Icon aria-hidden className="size-3 shrink-0 @max-[52px]:hidden" strokeWidth={2.4} />}
          <b className={cn("font-semibold", cols > 1 && lines === 3 ? "line-clamp-2 text-[11.5px] break-words" : "truncate text-[12.5px]", cols > 1 && slim[0])}>
            {first}
            {rest.length > 0 && <span className={cn(cols > 1 && slim[1])}> {rest.join(" ")}</span>}
          </b>
        </span>
        {lines > 1 && e.text && <span className={cn("truncate text-[11.5px]", cols > 1 && "@max-[80px]:hidden")}>{e.text}</span>}
        {(lines > 2 || (lines > 1 && !e.text)) && (
          <span className={cn("truncate text-[11px] tabular-nums", cols > 1 && "@max-[36px]:hidden")}>
            {block && e.start === 0 && e.end === 1440 ? "Dia inteiro" : (
              <>
                {fromMinutes(e.start)}
                <span className="@max-[76px]:hidden"> às {e.end === 1440 ? "24:00" : fromMinutes(e.end)}</span>
              </>
            )}
          </span>
        )}
      </span>
    </button>
  );
}

/** Alto da coluna na Semana: "qua" e o número, com hoje em destaque */
export function DayHead({ day, today, muted }: { day: string; today: string; muted?: boolean }) {
  const now = day === today;
  return (
    <span title={dayTitle(day)} className="flex flex-col items-center gap-0.5 py-1.5">
      <span className={cn("text-[11.5px] font-medium leading-none", now ? "text-coral-deep" : "text-fg-2")}>{now ? "Hoje" : WEEK_HEAD[weekdayOf(day)].short}</span>
      <b className={cn("grid size-8 place-items-center rounded-full text-[17px] font-bold leading-none tabular-nums", now ? "bg-ink text-on-ink" : muted ? "text-fg-3" : "text-ink")}>{Number(day.slice(8, 10))}</b>
    </span>
  );
}

/** Alto da coluna no Dia: a pessoa, com a cor dela */
export function ProHead({ name, tone, text }: { name: string; tone: AgendaTone; text?: string }) {
  return (
    <span className="flex min-w-0 items-center justify-center gap-1.5 px-1.5 py-2">
      <ProAvatar name={name} tone={tone} size="sm" />
      <span className="grid min-w-0 text-left leading-tight">
        <b className="truncate text-[13px] font-semibold text-ink">{name}</b>
        {text && <span className="truncate text-[11.5px] text-fg-2">{text}</span>}
      </span>
    </span>
  );
}
