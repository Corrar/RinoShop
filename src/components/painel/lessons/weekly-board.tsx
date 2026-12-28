"use client";

import { useState, type MouseEvent } from "react";
import { CalendarPlus, ChevronRight, Plus } from "lucide-react";
import { ProAvatar } from "@/components/agenda/pro-avatar";
import { GlassTabs } from "@/components/ui/glass";
import type { AgendaItem } from "@/lib/agenda-blocks";
import { NEUTRAL_TONE, proTones, type AgendaTone } from "@/lib/agenda-colors";
import type { WeeklyItem } from "@/lib/agenda-weekly";
import { fromMinutes, type Professional } from "@/lib/booking";
import { cn } from "@/lib/utils";
import { Window } from "../addons/window";
import { Conflicts } from "./conflicts";
import { CARD } from "./rules-form";
import { emptyWeekly, readWeekly, weekGrid, type WeekBlock, type WeekClass, type WeeklyForm } from "./weekly";
import { WeeklySheet } from "./weekly-sheet";

/** o que o quadro precisa saber da escola (lessonSchool) */
export type WeeklySchool = { weekly: WeeklyItem[]; classes: WeekClass[]; pros: Professional[]; /** faixas de funcionamento da semana, para a altura da grade */ open: (readonly [number, number])[] };

/** altura de uma hora, em px */
const HOUR = 36;
/** o horário de quem saiu da agenda não segura mais ninguém: a escola escolhe outro professor ou apaga */
const whoText = (w: WeeklyItem) => w.proName ?? (w.proId ? "Professor saiu da agenda" : "Escola toda");
const shortDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Aulas e compromissos de toda semana: a grade para ver, a lista para mudar. Tocar num vão já preenche o dia e a hora */
export function WeeklyBoard({ school, onChange }: { school: WeeklySchool; onChange?: (list: WeeklyItem[]) => void }) {
  const { classes, pros, open } = school;
  const [list, setList] = useState(school.weekly);
  const [seen, setSeen] = useState(school.weekly);
  if (seen !== school.weekly) {
    setSeen(school.weekly);
    setList(school.weekly);
  }
  const [pro, setPro] = useState<string | null>(null);
  const [form, setForm] = useState<WeeklyForm | null>(null);
  const [conflicts, setConflicts] = useState<AgendaItem[]>([]);
  const tones = proTones(pros);
  const tone = (id: string | null): AgendaTone => (id && tones[id]) || NEUTRAL_TONE;
  const { days, from, to } = weekGrid(list, classes, pros, pro, open);
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60);
  const y = (min: number) => ((min - from) / 60) * HOUR;
  const mine = list.filter((w) => pro === null || w.proId === null || w.proId === pro).sort((a, b) => ((a.days[0] + 6) % 7) - ((b.days[0] + 6) % 7) || a.start - b.start);

  const add = (o: Partial<WeeklyForm> = {}) => setForm(emptyWeekly({ proId: pro ?? (pros.length === 1 ? pros[0].id : null), ...o }));
  const tapGap = (day: number) => (e: MouseEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    const at = from + Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / (HOUR / 2)) * 30;
    const start = Math.max(0, Math.min(at, 1380));
    add({ days: [day], start: fromMinutes(start), end: fromMinutes(start + 60 > 1439 ? 1439 : start + 60) });
  };

  return (
    <section aria-label="Ocupado toda semana" className="grid grid-cols-[minmax(0,1fr)] content-start gap-3">
      <div className="flex min-h-11 flex-wrap items-center gap-2">
        {pros.length > 1 ? (
          <GlassTabs label="Professor" kind="radio" size="sm" value={pro ?? ""} onSelect={(k) => setPro(k || null)} items={[{ key: "", label: "Todos" }, ...pros.map((p) => ({ key: p.id, label: p.name }))]} className="max-w-[calc(100%-126px)]!" />
        ) : (
          <span className="text-[14px] text-fg-2">{pros[0]?.name}</span>
        )}
        <button type="button" onClick={() => add()} className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-full bg-ink px-4 text-[14px] font-semibold text-on-ink transition-opacity hover:opacity-90">
          <Plus className="size-4" aria-hidden /> Horário
        </button>
      </div>

      <div className={cn(CARD, "gap-1.5! p-2.5! sm:p-4!")}>
        <div aria-hidden className="grid grid-cols-[26px_repeat(7,minmax(0,1fr))] gap-x-1 text-center text-[12px] font-semibold text-fg-2 sm:grid-cols-[40px_repeat(7,minmax(0,1fr))]">
          <span />
          {days.map((d) => (
            <span key={d.day}>{d.short}</span>
          ))}
        </div>
        <div className="grid grid-cols-[26px_repeat(7,minmax(0,1fr))] gap-x-1 sm:grid-cols-[40px_repeat(7,minmax(0,1fr))]" style={{ height: y(to) }}>
          <div aria-hidden className="relative text-[10.5px] tabular-nums text-fg-3">
            {hours.slice(0, -1).map((h) => (
              <span key={h} className="absolute left-0 leading-none" style={{ top: y(h) }}>
                {h / 60}h
              </span>
            ))}
          </div>
          {days.map((d) => (
            // o "+ Horário" faz o mesmo pelo teclado
            <ul
              key={d.day}
              aria-label={d.long}
              onClick={tapGap(d.day)}
              className="relative cursor-pointer rounded-[10px] bg-sunken/60 bg-[linear-gradient(to_bottom,var(--color-line)_1px,transparent_1px)] transition-colors hover:bg-sunken"
              style={{ backgroundSize: `100% ${HOUR}px` }}
            >
              {d.blocks.map((b) => (
                <Block key={`${b.item.id}-${b.col}`} b={b} tone={tone(b.item.proId)} top={y(b.top)} height={(b.height / 60) * HOUR} onOpen={(w) => setForm(readWeekly(w))} />
              ))}
            </ul>
          ))}
        </div>
      </div>

      {mine.length > 0 ? (
        <ul className="divide-y divide-line rounded-[24px] bg-card px-4 py-1 shadow-float">
          {mine.map((w) => (
            <li key={w.id}>
              <button type="button" onClick={() => setForm(readWeekly(w))} className="group flex min-h-[60px] w-full items-center gap-3 py-2 text-left">
                <ProAvatar name={w.proName ?? "Escola"} tone={tone(w.proId)} />
                <span className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">
                  <b className="block text-[15px] font-semibold text-ink">{w.text}</b>
                  <span className="block text-[13px] text-fg-2">{[whoText(w), w.note, w.startsOn && `desde ${shortDate(w.startsOn)}`, w.endsOn && `até ${shortDate(w.endsOn)}`].filter(Boolean).join(" · ")}</span>
                </span>
                <ChevronRight className="size-[18px] shrink-0 text-fg-3 group-hover:text-ink" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <button type="button" onClick={() => add()} className="flex items-center gap-3 rounded-[24px] border-[1.5px] border-dashed border-line-2 px-4 py-3.5 text-left transition-colors hover:border-ink">
          <CalendarPlus className="size-5 shrink-0 text-fg-2" aria-hidden />
          <span className="text-[14px] leading-snug text-fg">Aula fora do app? Coloque aqui, e ninguém marca em cima.</span>
        </button>
      )}
      {classes.length > 0 && <p className="px-1 text-[12.5px] leading-snug text-fg-2">Com borda: turmas do app. Elas já ocupam o professor.</p>}

      {form && (
        <WeeklySheet
          initial={form}
          list={list}
          pros={pros}
          onClose={() => setForm(null)}
          onDone={(next, hit) => {
            setList(next);
            onChange?.(next);
            setForm(null);
            setConflicts(hit);
          }}
        />
      )}
      {conflicts.length > 0 && <Conflicts items={conflicts} onClose={() => setConflicts([])} />}
    </section>
  );
}

function Block({ b, tone, top, height, onOpen }: { b: { item: WeekBlock; col: number; cols: number }; tone: AgendaTone; top: number; height: number; onOpen: (w: WeeklyItem) => void }) {
  const { item } = b;
  const time = `${fromMinutes(item.start)} às ${fromMinutes(item.end)}`;
  const text = (
    <>
      <b className="block overflow-hidden whitespace-nowrap text-[10.5px] font-bold leading-none tabular-nums max-[379px]:text-[9.5px] max-[379px]:tracking-tighter sm:text-[12px]">{b.cols > 1 ? fromMinutes(item.start).slice(0, 2) : fromMinutes(item.start)}</b>
      {height >= 34 && b.cols === 1 && <span className="mt-0.5 block truncate text-[10px] font-medium leading-tight sm:text-[11.5px]">{item.who || item.label}</span>}
      {height >= 48 && b.cols === 1 && <span className="hidden truncate text-[11px] leading-tight opacity-80 sm:block">{item.who ? item.label : ""}</span>}
    </>
  );
  const box = "absolute block overflow-hidden rounded-[8px] px-1 py-1 text-left max-[379px]:pl-0.5 max-[379px]:pr-0 text-(--ag-ink)";
  const style = { top: top + 1, height: height - 2, left: `${(b.col / b.cols) * 100}%`, width: `calc(${100 / b.cols}% - 1px)` };
  return (
    <li data-agenda={tone} className="contents">
      {item.weekly ? (
        <button type="button" aria-label={`${time}, ${[item.label, item.who].filter(Boolean).join(", ")}. Mudar`} onClick={() => onOpen(item.weekly!)} style={style} className={cn(box, "bg-(--ag-soft) shadow-[inset_2.5px_0_0_var(--ag)] pl-1.5! max-[379px]:pl-1! transition-[filter] hover:brightness-95")}>
          {text}
        </button>
      ) : (
        <span aria-label={`${time}, turma ${item.label}`} role="img" style={style} className={cn(box, "pointer-events-none border-[1.5px] border-dashed border-(--ag) bg-card")}>
          {text}
        </span>
      )}
    </li>
  );
}

/** Em folha, para quem está no cadastro do curso */
export function WeeklyWindow({ school, onClose, onChange }: { school: WeeklySchool; onClose: () => void; onChange: (list: WeeklyItem[]) => void }) {
  return (
    <Window title="Ocupado toda semana" note="Aulas e compromissos fora do app." onClose={onClose}>
      <WeeklyBoard school={school} onChange={onChange} />
    </Window>
  );
}
