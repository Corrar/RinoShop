"use client";

import { useRef, useState, type FormEvent } from "react";
import { ChevronDown, Loader2, Trash2 } from "lucide-react";
import { removeWeeklyAction, saveWeeklyAction } from "@/app/painel/agenda/lesson-actions";
import { Input } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { AgendaItem } from "@/lib/agenda-blocks";
import type { WeeklyItem } from "@/lib/agenda-weekly";
import { fromMinutes, type Professional } from "@/lib/booking";
import { WEEKLY_NOTE_MAX } from "@/lib/lesson-input";
import { daysText } from "@/lib/lesson-rules";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { dark, Window } from "../addons/window";
import { Pills, Title, Wrong } from "../charge/ui";
import { WEEK } from "../courses/class-form";
import { CARD } from "./rules-form";
import { checkWeekly, type WeeklyErrors, type WeeklyForm } from "./weekly";

const FORM = "fixo-form";
const NOTES = ["Aula particular", "Turma fora do app", "Reunião", "Almoço"];

/** Criar, mudar ou apagar um horário fixo. `onDone` recebe a lista como ficou e quem já estava marcado por cima */
export function WeeklySheet({ initial, list, pros, onClose, onDone }: { initial: WeeklyForm; list: readonly WeeklyItem[]; pros: readonly Professional[]; onClose: () => void; onDone: (list: WeeklyItem[], conflicts: AgendaItem[]) => void }) {
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<WeeklyErrors>({});
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [dates, setDates] = useState(Boolean(initial.startsOn || initial.endsOn));
  const form = useRef<HTMLFormElement>(null);

  const set = (o: Partial<WeeklyForm>) => {
    setF((v) => ({ ...v, ...o }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in o))));
  };
  const show = (e: WeeklyErrors) => {
    setErrors(e);
    if (e.startsOn || e.endsOn) setDates(true);
    window.setTimeout(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-wrong] button")?.focus(), 0);
  };
  const run = async (kind: "save" | "remove", fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(kind);
    setFailed("");
    try {
      await fn();
    } catch (e) {
      reportActionFailure(e);
    } finally {
      setBusy(null);
    }
  };

  function submit(ev: FormEvent) {
    ev.preventDefault();
    // a folha é um portal: sem isto, o envio subiria até o formulário do curso que a abriu
    ev.stopPropagation();
    const r = checkWeekly(f);
    if (!r.ok) return show(r.errors);
    void run("save", async () => {
      const w = r.input;
      const res = await saveWeeklyAction(w);
      if (!res.ok || !res.id) {
        if (res.field && ["days", "start", "end", "startsOn", "endsOn", "note", "proId"].includes(res.field)) show({ [res.field]: res.message });
        else setFailed(res.message);
        return;
      }
      const row: WeeklyItem = { ...w, id: res.id, proName: pros.find((p) => p.id === w.proId)?.name ?? null, text: `${daysText(w.days)}, ${fromMinutes(w.start)} às ${fromMinutes(w.end)}` };
      if (res.also) toast(res.also);
      else if (!res.conflicts?.length) toast.success(res.message);
      onDone([...list.filter((x) => x.id !== res.id), row], res.conflicts ?? []);
    });
  }
  const remove = () =>
    run("remove", async () => {
      const res = await removeWeeklyAction(f.id!);
      if (!res.ok) return setFailed(res.message);
      toast.success(res.message);
      onDone(
        list.filter((x) => x.id !== f.id),
        [],
      );
    });

  const at = (k: "start" | "end" | "startsOn" | "endsOn", title: string, type: "time" | "date") => (
    <label className="grid min-w-0 content-start gap-1.5 text-[14px] font-semibold text-ink">
      {title}
      <Input type={type} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} aria-invalid={errors[k] ? true : undefined} aria-describedby={errors[k] ? `fixo-${k}` : undefined} />
      <span className="font-normal empty:hidden">
        <Wrong id={`fixo-${k}`}>{errors[k]}</Wrong>
      </span>
    </label>
  );

  return (
    <Window
      title={f.id ? "Horário fixo" : "Ocupado toda semana"}
      note="Ninguém marca aula em cima dele."
      onClose={onClose}
      busy={busy !== null}
      footer={
        <>
          {f.id && (
            <button type="button" onClick={() => void remove()} disabled={busy !== null} aria-label="Liberar este horário" className="grid size-12 shrink-0 place-items-center rounded-full text-danger-deep transition-colors hover:bg-coral-soft disabled:opacity-40">
              {busy === "remove" ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Trash2 className="size-5" aria-hidden />}
            </button>
          )}
          <button type="submit" form={FORM} disabled={busy !== null} className={cn(dark, "flex-1")}>
            {busy === "save" && <Loader2 className="animate-spin" aria-hidden />}
            {busy === "save" ? "Salvando…" : "Salvar horário"}
          </button>
        </>
      }
    >
      <form id={FORM} ref={form} onSubmit={submit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {failed && (
          <p role="alert" className="rounded-[14px] bg-coral-soft px-3.5 py-2.5 text-[13.5px] font-medium leading-snug text-coral-deep">
            {failed}
          </p>
        )}
        <div className={CARD}>
          <div className="grid gap-1.5" data-wrong={errors.days ? "" : undefined}>
            <Title id="fixo-dias">Dias</Title>
            <div role="group" aria-labelledby="fixo-dias" aria-describedby={errors.days ? "fixo-dias-erro" : undefined} className="grid grid-cols-7 gap-1">
              {WEEK.map((d) => {
                const on = f.days.includes(d.day);
                return (
                  <button
                    key={d.day}
                    type="button"
                    aria-pressed={on}
                    aria-label={d.long}
                    onClick={() => set({ days: on ? f.days.filter((x) => x !== d.day) : [...f.days, d.day] })}
                    className={cn("h-11 min-w-0 rounded-[14px] border-[1.5px] text-[13px] font-semibold transition-colors", on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink")}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
            <Wrong id="fixo-dias-erro">{errors.days}</Wrong>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {at("start", "Das", "time")}
            {at("end", "Às", "time")}
          </div>
          {pros.length > 0 && (
            <div className="grid gap-2">
              <Title>Quem fica ocupado</Title>
              <Pills label="Quem fica ocupado" value={f.proId ?? ""} onPick={(v) => set({ proId: v || null })} options={[...pros.map((p) => ({ value: p.id, text: p.name })), { value: "", text: "Escola toda" }]} />
              <Wrong>{errors.proId}</Wrong>
            </div>
          )}
        </div>
        <div className={CARD}>
          <div className="grid gap-2">
            <Title htmlFor="fixo-nome" extra="(só você vê)">
              O que é
            </Title>
            <Input id="fixo-nome" value={f.note} maxLength={WEEKLY_NOTE_MAX} autoComplete="off" placeholder="Aula particular" onChange={(e) => set({ note: e.target.value })} aria-invalid={errors.note ? true : undefined} />
            <Wrong>{errors.note}</Wrong>
            <div className="flex flex-wrap gap-1.5">
              {NOTES.map((t) => (
                <button key={t} type="button" aria-pressed={f.note === t} onClick={() => set({ note: f.note === t ? "" : t })} className="hit-y relative h-9 rounded-full bg-sunken px-3 text-[13px] font-medium text-fg transition-colors hover:bg-raised aria-pressed:bg-ink aria-pressed:text-on-ink">
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div className="border-t border-line pt-1">
            <button type="button" aria-expanded={dates} onClick={() => setDates((v) => !v)} className="flex min-h-11 w-full items-center text-left text-[14px] font-semibold text-ink">
              Começa ou termina num dia <ChevronDown className={cn("ml-auto size-4 text-fg-3 transition-transform", dates && "rotate-180")} aria-hidden />
            </button>
            {dates && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                {at("startsOn", "Primeiro dia", "date")}
                {at("endsOn", "Último dia", "date")}
              </div>
            )}
          </div>
        </div>
      </form>
    </Window>
  );
}
