"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Moon, Sun, Sunrise, Users, Zap } from "lucide-react";
import { ProAvatar } from "@/components/agenda/pro-avatar";
import { buttonClass } from "@/components/ui/button";
import { proTones } from "@/lib/agenda-colors";
import { dayName, partsOfDay } from "@/lib/calendar-grid";
import { cn } from "@/lib/utils";
import { firstFree, shortDay } from "../slot/view";
import { DayCalendar } from "./day-calendar";

/** Um dia da agenda com horário marcado, como a rota da agenda devolve */
export type TimeDay = { day: string; label: string; times: string[] };
export type TimePro = { id: string; name: string };

/** calendário e horários lado a lado a partir desta largura do seletor */
const SIDE_BY_SIDE = 640;
const PART_ICON = { MORNING: Sunrise, AFTERNOON: Sun, EVENING: Moon };

/** Setas, Home e End andam pelas opções; Enter ou espaço escolhe (escolher já busca ou marca, então a seta só anda) */
function rove(e: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!step && e.key !== "Home" && e.key !== "End") return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  const at = all.indexOf(e.target as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  (e.key === "Home" ? all[0] : e.key === "End" ? all.at(-1) : all[(at + step! + all.length) % all.length])?.focus();
}

/**
 * Horário marcado: com quem (se a loja cadastrou), o dia no calendário e um dos horários livres. Só mostra; quem guarda a
 * escolha e busca os horários é quem chama (a sacola e a folha de remarcar).
 */
export function TimeSlotPicker({
  pros,
  pro,
  onPro,
  days,
  day,
  onDay,
  time,
  onTime,
  today,
  purpose = "atendimento",
  failed = false,
  onRetry,
  busy = false,
  full,
}: {
  /** o que o leitor de tela diz: horário do atendimento (serviço) ou do pedido (agendado) */
  purpose?: "atendimento" | "pedido";
  /** na ordem em que a loja cadastrou: a cor de cada uma é a mesma do painel */
  pros: TimePro[];
  pro: string | null;
  onPro: (id: string | null) => void;
  /** null = primeira busca. Quantos dias vêm é com o servidor */
  days: TimeDay[] | null;
  day: string | null;
  onDay: (day: string) => void;
  time: string | null;
  /** `day` é o dia da hora tocada: em "Primeiro horário livre", os dois mudam de uma vez */
  onTime: (t: string, day: string) => void;
  /** hoje no relógio da loja */
  today: string;
  /** a busca dos horários falhou (só conta enquanto não há lista) */
  failed?: boolean;
  onRetry?: () => void;
  /** buscando uma lista nova: a de antes fica na tela, apagada e sem toque */
  busy?: boolean;
  /** no lugar do calendário quando nenhum dia tem vaga: o motivo e a conversa com a loja */
  full?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  /** calendário e horários */
  const board = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  /** depois do toque: levar a tela até os horários, ou o foco até a hora que "Primeiro horário livre" marcou */
  const after = useRef<"times" | "picked" | null>(null);
  const tones = proTones(pros);
  const times = days?.find((d) => d.day === day)?.times ?? [];
  const parts = partsOfDay(times);
  const first = firstFree(days);
  const lost = Boolean(!busy && time && times.length > 0 && !times.includes(time));
  const stop = times.includes(time ?? "") ? time : times[0];
  const loaded = days !== null;

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => setWide(el.clientWidth >= SIDE_BY_SIDE);
    measure();
    const box = new ResizeObserver(measure);
    box.observe(el);
    return () => box.disconnect();
  }, []);

  // profissional já marcada ao abrir (remarcar) ou meio cortada na ponta: a fileira anda até ela. Só para o lado, a folha não rola
  useEffect(() => {
    const row = root.current?.querySelector<HTMLElement>("[data-row]");
    const on = row?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!row || !on) return;
    const a = on.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    if (a.left < b.left + 16 || a.right > b.right - 16) row.scrollBy({ left: a.left + a.width / 2 - (b.left + b.width / 2) });
  }, [pro, loaded]);

  useEffect(() => {
    const what = after.current;
    after.current = null;
    const box = board.current;
    if (!what || !box) return;
    if (what === "picked") box.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // o mês ainda está recolhendo: mede depois. Se não couber tudo, a semana fica no alto e os horários embaixo
    const timer = window.setTimeout(() => box.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" }), calm ? 0 : 320);
    return () => window.clearTimeout(timer);
  }, [day, time]);

  const noDay = days !== null && !first;
  const who = pros.find((p) => p.id === pro);

  const calendar = days && first && (
    <div ref={board} className={cn("grid scroll-my-3 grid-cols-[minmax(0,1fr)] gap-3", wide && "grid-cols-[320px_minmax(0,1fr)]! items-start gap-6!")}>
      <DayCalendar
        label={`Dia do ${purpose}`}
        days={days.map((d) => ({ day: d.day, free: d.times.length > 0, label: d.times.length === 1 ? "1 horário livre" : `${d.times.length} horários livres` }))}
        day={day}
        onDay={(d) => {
          after.current = "times";
          onDay(d);
        }}
        today={today}
        folds={!wide}
        // pedido de comida é para os próximos dias: a semana basta
        startFolded={purpose === "pedido"}
      />
      <div className="@container min-w-0">
        {day ? (
          <>
            <p className="flex items-baseline gap-2 text-[15px] font-bold tracking-[-0.01em] text-ink">
              {dayName(day, today)}
              {times.length > 0 && <span className="text-[12.5px] font-medium tracking-normal text-fg-2">{times.length === 1 ? "1 livre" : `${times.length} livres`}</span>}
            </p>
            {times.length === 0 && <p role="status" className="mt-1 text-[13px] text-fg-2 sm:text-[13.5px]">Sem horário livre nesse dia. Escolha outro.</p>}
            {lost && (
              <p role="status" className="mt-2 rounded-[14px] bg-coral-soft px-3 py-2 text-[13px] font-medium leading-snug text-coral-deep">
                {time} não está mais livre. Escolha outro horário.
              </p>
            )}
            <div role="radiogroup" aria-label={`Horário do ${purpose}`} onKeyDown={rove} className="mt-2.5 grid gap-3.5">
              {parts.map(({ id, label, times: list }) => {
                const Icon = PART_ICON[id];
                return (
                  <div key={id} role="group" aria-label={label}>
                    <p aria-hidden className="mb-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-fg-2">
                      <Icon className="size-[15px]" strokeWidth={2} /> {label}
                    </p>
                    <div className="grid grid-cols-3 gap-2 @min-[300px]:grid-cols-4 @min-[480px]:grid-cols-6">
                      {list.map((t) => (
                        <button
                          key={t}
                          type="button"
                          role="radio"
                          aria-checked={time === t}
                          tabIndex={t === stop ? 0 : -1}
                          onClick={() => onTime(t, day)}
                          className={cn(
                            "hit-y relative h-10 rounded-[14px] text-[14px] tabular-nums transition-[background-color,box-shadow,transform] duration-200 active:scale-[.97] motion-reduce:transition-none",
                            time === t ? "bg-ink font-bold text-on-ink" : "bg-card font-semibold text-ink ring-1 ring-inset ring-line-2 hover:bg-hover",
                          )}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          wide && <p className="grid min-h-[200px] place-items-center text-[13.5px] text-fg-2">Escolha um dia no calendário.</p>
        )}
      </div>
    </div>
  );

  return (
    <div ref={root} className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {pros.length > 0 && (
        <div className="no-scrollbar -mx-4 -my-1 flex gap-2 overflow-x-auto px-4 py-1" data-row role="radiogroup" aria-label="Profissional" onKeyDown={rove}>
          {[{ id: null as string | null, name: "Sem preferência" }, ...pros].map((p) => {
            const on = pro === p.id;
            return (
              <button
                key={p.id ?? "any"}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={p.id ? `Com ${p.name}` : undefined}
                tabIndex={on ? 0 : -1}
                onClick={() => !on && onPro(p.id)}
                className={cn(
                  "flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full pl-1.5 pr-4 text-[14px] font-semibold transition-[background-color,box-shadow,transform] duration-200 active:scale-[.97] motion-reduce:transition-none",
                  on ? "bg-ink text-on-ink" : "bg-card text-ink ring-1 ring-inset ring-line-2 hover:bg-hover",
                )}
              >
                {p.id ? (
                  <ProAvatar name={p.name} tone={tones[p.id]} />
                ) : (
                  <span aria-hidden className={cn("grid size-8 place-items-center rounded-full", on ? "bg-on-ink/15" : "bg-sunken text-fg-2")}>
                    <Users className="size-4" />
                  </span>
                )}
                <span className="max-w-[160px] truncate">{p.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {days === null && failed ? (
        <div role="alert" className="grid justify-items-center gap-3 rounded-[24px] bg-card px-4 py-6 text-center shadow-float">
          <p className="text-[13.5px] text-fg-2">Não deu para buscar os horários agora.</p>
          <button type="button" onClick={onRetry} className={buttonClass("secondary", "md", "hit relative")}>
            Tentar de novo
          </button>
        </div>
      ) : days === null ? (
        <Loading />
      ) : (
        <div aria-busy={busy} inert={busy} className={cn("grid grid-cols-[minmax(0,1fr)] gap-3 transition-opacity duration-150", busy && "opacity-50")}>
          {noDay ? (
            <div role="status" className="grid justify-items-center gap-3 rounded-[24px] bg-card px-4 py-6 text-center text-[13.5px] leading-snug text-fg-2 shadow-float">
              {who && pros.length > 1 ? (
                <>
                  <p>{who.name} não tem horário livre nos próximos dias.</p>
                  <button type="button" onClick={() => onPro(null)} className={buttonClass("ink", "md", "hit relative")}>
                    Ver com qualquer pessoa
                  </button>
                </>
              ) : (
                (full ?? <p>Não há horário livre nos próximos dias.</p>)
              )}
            </div>
          ) : (
            <>
              {first && !(first.day === day && first.time === time) && (
                <button
                  type="button"
                  onClick={() => {
                    after.current = "picked";
                    onDay(first.day);
                    onTime(first.time, first.day);
                  }}
                  className="hit-y relative flex h-10 max-w-full items-center gap-1.5 justify-self-start rounded-full bg-mint-soft pl-3 pr-4 text-[13px] font-medium text-fg transition-transform duration-200 active:scale-[.98] motion-reduce:transition-none"
                >
                  <Zap aria-hidden className="size-4 shrink-0 fill-current text-mint" strokeWidth={1.5} />
                  <span className="truncate">
                    Primeiro horário livre: <b className="font-bold text-ink">{`${shortDay(first.day, today)}, ${first.time}`}</b>
                  </span>
                </button>
              )}
              {calendar}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Do tamanho do que vai chegar: o mês e duas fileiras de horários */
function Loading() {
  return (
    <div>
      <p role="status" className="sr-only">
        Buscando horários livres…
      </p>
      <div aria-hidden className="grid animate-pulse gap-3 motion-reduce:animate-none">
        <div className="rounded-[24px] bg-card px-3 pb-3 pt-4 shadow-float">
          <span className="block h-4 w-36 rounded-full bg-sunken" />
          <div className="mt-6 grid grid-cols-7 justify-items-center gap-y-4">
            {Array.from({ length: 35 }, (_, i) => (
              <span key={i} className="size-8 rounded-full bg-sunken" />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="h-10 rounded-[14px] bg-sunken" />
          ))}
        </div>
      </div>
    </div>
  );
}
