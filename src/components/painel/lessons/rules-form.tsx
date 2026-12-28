"use client";

import { useId, useState } from "react";
import { ChevronDown, Loader2, Sparkles } from "lucide-react";
import { saveRulesAction } from "@/app/painel/agenda/lesson-actions";
import { LIMIT_RANGE, rulesSummary, type LessonLimits, type LessonRules } from "@/lib/lesson-rules";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { dark, Window } from "../addons/window";
import { Pills, SwitchRow } from "../charge/ui";
import { HOLD_OPTIONS, limitText, presetOf, PRESETS, step, withPreset } from "./rules";
import { Stepper } from "./stepper";

export const CARD = "grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[24px] bg-card p-4 shadow-float";
const same = (a: LessonRules, b: LessonRules) => JSON.stringify(a) === JSON.stringify(b);

function LimitRow({ k, r, set, label, hint }: { k: keyof LessonLimits; r: LessonRules; set: (r: LessonRules) => void; label?: string; hint?: string }) {
  const name = label ?? LIMIT_RANGE[k].label;
  const go = (by: 1 | -1) => {
    const next = step(k, r[k], by);
    return next === undefined ? null : () => set({ ...r, [k]: next });
  };
  return (
    <div className="flex items-center gap-3 border-t border-line pt-3 first:border-0 first:pt-0">
      <p className="min-w-0 flex-1 text-[14px] font-semibold leading-snug text-ink">
        {name}
        {hint && <span className="mt-0.5 block text-[12.5px] font-normal text-fg-2">{hint}</span>}
      </p>
      <Stepper label={name} text={limitText(k, r[k])} less={go(-1)} more={go(1)} />
    </div>
  );
}

/** Regras das aulas: três modelos, a frase que resume, e o resto recolhido. O rascunho fica com quem mostra */
function RulesFields({ r, set }: { r: LessonRules; set: (r: LessonRules) => void }) {
  const preset = presetOf(r);
  const [custom, setCustom] = useState(preset === "CUSTOM");
  const [all, setAll] = useState(false);
  const id = useId();
  const pilot = (o: Partial<LessonRules["pilot"]>) => set({ ...r, pilot: { ...r.pilot, ...o } });
  const picked = custom ? "CUSTOM" : preset;
  return (
    <>
      <section aria-label="Limites" className={CARD}>
        <div role="radiogroup" aria-label="Ritmo das aulas" className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-4">
          {[...PRESETS, { id: "CUSTOM" as const, name: "Do seu jeito", text: "Você ajusta" }].map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={picked === p.id}
              onClick={() => {
                setCustom(p.id === "CUSTOM");
                if (p.id !== "CUSTOM") set(withPreset(r, p.id));
              }}
              className={cn("grid min-h-[58px] min-w-0 content-center gap-0.5 rounded-[16px] border-[1.5px] px-2 py-2 text-center leading-tight transition-colors", picked === p.id ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink")}
            >
              <span className="text-[13.5px] font-semibold">{p.name}</span>
              <span className={cn("text-[11.5px]", picked === p.id ? "opacity-75" : "text-fg-2")}>{p.text}</span>
            </button>
          ))}
        </div>
        {/* a frase muda a cada toque: é o resultado, dito inteiro */}
        <p aria-live="polite" className="rounded-[14px] bg-sunken px-3.5 py-2.5 text-[13.5px] leading-snug text-fg">
          {rulesSummary(r)}
        </p>
        {custom && (
          <div className="grid gap-3">
            <LimitRow k="perWeek" r={r} set={set} label="Por semana" hint="De cada aluno" />
            <LimitRow k="perDay" r={r} set={set} label="Por dia" hint="De cada aluno" />
            <LimitRow k="gapMin" r={r} set={set} label="Intervalo" hint="Entre uma aula e outra" />
            <LimitRow k="proPerDay" r={r} set={set} label="Máximo no dia" hint="De cada professor" />
            {all && (
              <>
                <LimitRow k="restDays" r={r} set={set} label="Descanso" hint="Entre as aulas do aluno" />
                <LimitRow k="trialsPerWeek" r={r} set={set} label="Experimentais" hint="Por semana, na escola toda" />
                <LimitRow k="leadHours" r={r} set={set} label="Antecedência" hint="Para marcar uma aula" />
                <LimitRow k="daysAhead" r={r} set={set} label="Agenda aberta" hint="Até quantos dias à frente" />
              </>
            )}
            <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="flex min-h-11 items-center justify-center gap-1.5 rounded-full text-[13.5px] font-semibold text-ink hover:bg-hover">
              {all ? "Mostrar menos" : "Mais limites"} <ChevronDown className={cn("size-4 transition-transform", all && "rotate-180")} aria-hidden />
            </button>
          </div>
        )}
      </section>

      <section aria-labelledby={id} className={cn(CARD, "gap-4!")}>
        <h2 id={id} className="flex items-center gap-2 text-[16px] font-semibold tracking-[-0.01em] text-ink">
          <Sparkles className="size-[17px]" aria-hidden /> O app faz sozinho
        </h2>
        <SwitchRow title="Lembrar o aluno" hint="Na véspera e 2 horas antes da aula." on={r.pilot.remind} onChange={(remind) => pilot({ remind })} />
        <SwitchRow title="Encerrar as aulas de ontem" hint="Sem falta marcada, a aula conta como dada." on={r.pilot.autoDone} onChange={(autoDone) => pilot({ autoDone })} />
        <div className="grid gap-2.5">
          <SwitchRow title="Chamar a fila de espera" hint="Abriu vaga, o primeiro da fila é avisado." on={r.pilot.queue} onChange={(queue) => pilot({ queue })} />
          {r.pilot.queue && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-[13px] text-fg-2">Guardar a vaga por</span>
              <Pills label="Guardar a vaga por" options={HOLD_OPTIONS} value={r.pilot.holdHours} onPick={(holdHours) => pilot({ holdHours })} />
            </div>
          )}
        </div>
        <SwitchRow title="Convidar para a matrícula" hint="Depois da última aula experimental." on={r.pilot.invite} onChange={(invite) => pilot({ invite })} />
      </section>
    </>
  );
}

function useRules(initial: LessonRules, onSaved?: (r: LessonRules) => void) {
  const [saved, setSaved] = useState(initial);
  const [seen, setSeen] = useState(initial);
  const [r, set] = useState(initial);
  const [busy, setBusy] = useState(false);
  // salvou em outra aba: vale o do servidor, a não ser que haja mudança por salvar aqui
  if (seen !== initial && !same(seen, initial)) {
    setSeen(initial);
    setSaved(initial);
    if (same(r, saved)) set(initial);
  }
  const save = async (): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const res = await runAction(() => saveRulesAction(r));
    setBusy(false);
    if (!res?.ok || !res.rules) return false;
    setSaved(res.rules);
    set(res.rules);
    onSaved?.(res.rules);
    return true;
  };
  return { r, set, busy, save, changed: !same(r, saved), undo: () => set(saved) };
}

const SaveText = ({ busy }: { busy: boolean }) => (
  <>
    {busy && <Loader2 className="animate-spin" aria-hidden />}
    {busy ? "Salvando…" : "Salvar regras"}
  </>
);

/** Na página: o botão só aparece quando algo mudou */
export function RulesPanel({ initial }: { initial: LessonRules }) {
  const { r, set, busy, save, changed, undo } = useRules(initial);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-3">
      <RulesFields r={r} set={set} />
      {changed && (
        <div className="glass sticky! bottom-[calc(96px+env(safe-area-inset-bottom))] z-20 flex items-center gap-1 rounded-full p-1.5 transition-[translate,opacity] duration-200 motion-reduce:transition-none starting:translate-y-3 starting:opacity-0 lg:bottom-6">
          <button type="button" onClick={undo} disabled={busy} className="h-12 rounded-full px-5 text-[14.5px] font-semibold text-fg-2 hover:text-ink disabled:opacity-40">
            Desfazer
          </button>
          <button type="button" onClick={() => void save()} disabled={busy} className={cn(dark, "flex-1")}>
            <SaveText busy={busy} />
          </button>
        </div>
      )}
    </div>
  );
}

/** Em folha, para quem está no cadastro do curso */
export function RulesWindow({ initial, onClose, onSaved }: { initial: LessonRules; onClose: () => void; onSaved: (r: LessonRules) => void }) {
  const { r, set, busy, save } = useRules(initial, onSaved);
  return (
    <Window
      title="Regras das aulas"
      note="Valem para a escola toda."
      onClose={onClose}
      busy={busy}
      footer={
        <button type="button" disabled={busy} onClick={() => void save().then((ok) => ok && onClose())} className={cn(dark, "flex-1")}>
          <SaveText busy={busy} />
        </button>
      }
    >
      <RulesFields r={r} set={set} />
    </Window>
  );
}
