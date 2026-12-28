"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { suggestAction } from "@/app/painel/pedidos/matriculas/lesson-actions";
import { Input } from "@/components/ui/field";
import { partsOfDay } from "@/lib/calendar-grid";
import type { Suggestion } from "@/lib/lesson-booking";
import type { LessonChoice, PlannedLesson } from "@/lib/lesson-plan";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { Window } from "../addons/window";
import { Pills } from "../charge/ui";
import { shortDay } from "./desk";

export type PickTimeProps = {
  title: string;
  note?: string;
  enrollmentId: string;
  /** as outras aulas da lista: a nova não pode bater com elas */
  keep?: LessonChoice[];
  /** trocar esta aula, que já está marcada */
  movingId?: string;
  /** horário de agora, para abrir no dia dele */
  slot?: string;
  busy?: boolean;
  onPick: (lesson: PlannedLesson) => void;
  /** botão vermelho no fim ("Tirar esta aula", "Desmarcar aula") */
  remove?: { text: string; run: () => void };
  onClose: () => void;
};

const plain = (l: LessonChoice): LessonChoice => ({ slot: l.slot, professionalId: l.professionalId });

/** Dia e hora em que cabe uma aula: um toque escolhe. "Outro horário" deixa a escola passar do que o app oferece */
export function PickTime({ title, note, enrollmentId, keep = [], movingId, slot, busy = false, onPick, remove, onClose }: PickTimeProps) {
  const [data, setData] = useState<Suggestion | null>(null);
  const [failed, setFailed] = useState("");
  const [pro, setPro] = useState("");
  const [wide, setWide] = useState(false);
  const [day, setDay] = useState(slot?.slice(0, 10) ?? "");
  const [typing, setTyping] = useState(false);
  const [own, setOwn] = useState({ day: slot?.slice(0, 10) ?? "", time: slot?.slice(11) ?? "" });
  const strip = useRef<HTMLDivElement>(null);
  // as outras aulas não mudam com a janela aberta
  const [others] = useState(() => keep.map(plain));

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const r = await suggestAction({ enrollmentId, keep: others, ...(movingId ? { movingId } : {}), wish: { ...(wide ? { availability: [] } : {}), ...(pro ? { professionalId: pro } : {}) } });
        if (!live) return;
        if (!r.ok) return setFailed(r.message);
        setFailed("");
        setData(r.suggestion);
      } catch (e) {
        if (!live) return;
        setFailed("Não deu para ver os horários.");
        reportActionFailure(e);
      }
    };
    void load();
    return () => {
      live = false;
    };
  }, [enrollmentId, movingId, others, pro, wide]);

  const days = data?.days ?? [];
  const shown = days.find((d) => d.day === day) ?? days[0];
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (el && strip.current) strip.current.scrollLeft = el.offsetLeft - strip.current.clientWidth / 2 + el.offsetWidth / 2;
  }, [data, shown?.day]);

  const pick = (at: string) => onPick({ slot: at, minutes: data?.minutes ?? 60, professionalId: pro || null, professionalName: data?.pros.find((p) => p.id === pro)?.name ?? null });
  const limited = (data?.availability.length ?? 0) > 0 || wide;

  return (
    <Window title={title} note={note} onClose={onClose} busy={busy}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-[22px] bg-card p-4 shadow-float">
        {(data?.pros.length ?? 0) > 1 && <Pills label="Professor" value={pro} onPick={setPro} options={[{ value: "", text: "Qualquer professor" }, ...data!.pros.map((p) => ({ value: p.id, text: p.name }))]} />}
        {limited && (
          <Pills
            label="Que horários mostrar"
            value={wide ? 1 : 0}
            onPick={(v) => setWide(v === 1)}
            options={[
              { value: 0, text: "Quando o aluno pode" },
              { value: 1, text: "Todos" },
            ]}
          />
        )}
        {failed ? (
          <p role="alert" className="py-4 text-center text-[14px] text-danger">
            {failed}
          </p>
        ) : !data ? (
          <p role="status" className="grid min-h-[168px] place-items-center text-fg-2">
            <Loader2 className="size-5 animate-spin" aria-hidden />
            <span className="sr-only">Procurando horários</span>
          </p>
        ) : !shown ? (
          <div className="grid justify-items-center gap-3 py-4 text-center text-[14px] text-fg-2">
            Nenhum horário livre{limited && !wide ? " quando o aluno pode" : ""}.
            {limited && !wide && (
              <button type="button" onClick={() => setWide(true)} className="h-11 rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink transition-opacity hover:opacity-90">
                Ver todos os horários
              </button>
            )}
          </div>
        ) : (
          <>
            <div ref={strip} role="radiogroup" aria-label="Dia" className="no-scrollbar relative -mx-4 flex gap-1.5 overflow-x-auto px-4">
              {days.map((d) => {
                const on = d.day === shown.day;
                const [wd, num] = shortDay(d.day).split(" ");
                return (
                  <button key={d.day} type="button" role="radio" aria-checked={on} aria-label={d.label} onClick={() => setDay(d.day)} className={cn("grid h-14 w-[52px] shrink-0 content-center rounded-[16px] text-center leading-tight transition-colors", on ? "bg-ink text-on-ink" : "bg-sunken text-ink hover:bg-raised")}>
                    <span className={cn("text-[11.5px] font-medium capitalize", !on && "text-fg-2")}>{wd}</span>
                    <span className="text-[14px] font-semibold tabular-nums">{num}</span>
                  </button>
                );
              })}
            </div>
            <div className="grid gap-3">
              {partsOfDay(shown.times).map((p) => (
                <div key={p.id} role="group" aria-label={p.label} className="grid gap-1.5">
                  <p aria-hidden className="text-[12.5px] font-medium text-fg-2">
                    {p.label}
                  </p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {p.times.map((t) => {
                      const at = `${shown.day}|${t}`;
                      return (
                        <button key={t} type="button" disabled={busy} aria-current={at === slot ? "true" : undefined} onClick={() => pick(at)} className={cn("h-11 rounded-[14px] border-[1.5px] text-[14.5px] font-semibold tabular-nums transition-colors disabled:opacity-50", at === slot ? "border-ink text-ink" : "border-line-2 text-ink hover:border-ink")}>
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        <div className="border-t border-line pt-1">
          <button type="button" aria-expanded={typing} onClick={() => setTyping((v) => !v)} className="flex min-h-11 w-full items-center text-left text-[14px] font-semibold text-ink">
            Outro horário <ChevronDown className={cn("ml-auto size-4 text-fg-3 transition-transform", typing && "rotate-180")} aria-hidden />
          </button>
          {typing && (
            <div className="grid gap-2.5 pt-1">
              <div className="grid grid-cols-2 gap-2.5">
                <Input type="date" aria-label="Dia" value={own.day} onChange={(e) => setOwn({ ...own, day: e.target.value })} />
                <Input type="time" aria-label="Hora" value={own.time} onChange={(e) => setOwn({ ...own, time: e.target.value })} />
              </div>
              <button type="button" disabled={!own.day || !own.time || busy} onClick={() => pick(`${own.day}|${own.time}`)} className="h-11 rounded-full border-[1.5px] border-ink text-[14px] font-semibold text-ink transition-colors hover:bg-sunken/60 disabled:border-line-2 disabled:text-fg-3">
                Usar este
              </button>
            </div>
          )}
        </div>
      </div>
      {remove && (
        <button type="button" disabled={busy} onClick={remove.run} className="h-12 rounded-full text-[14.5px] font-semibold text-coral transition-colors hover:bg-coral-soft disabled:opacity-50">
          {remove.text}
        </button>
      )}
    </Window>
  );
}
