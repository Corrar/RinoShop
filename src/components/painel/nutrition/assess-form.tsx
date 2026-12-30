"use client";

import { useState } from "react";
import { saveAssessment } from "@/app/painel/pacientes/[id]/avaliar/actions";
import { Pills } from "@/components/painel/charge/ui";
import { Button } from "@/components/ui/button";
import { FormSection, PendingButton, useActionForm } from "@/components/painel/fields";
import { Field, Input, Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { ageOn, assess, foldsNote, foldsStale, foldsTooHigh, type Person } from "@/lib/nutrition/calc";
import { bmiText, dayText, kg, pct } from "@/lib/nutrition/format";
import { cn } from "@/lib/utils";
import { before, CONDUCT_MAX, FOLD_NAMES, foldsBlock, freshBack, measuresSoFar, noBandsReason, readAssessment, RETURN_CHOICES, returnDay, type AssessForm as Form, type NumKey, type Past } from "@/lib/nutrition/form";
import { Fold, NumField, TALL } from "./parts";
import { useEntryExit } from "./use-entry-exit";
import { GROW, useGrow } from "./use-grow";
import { useLiveErrors } from "./use-live-errors";
import { VoidButton } from "./void-button";

const BASIC = ["weight", "height", "waist", "hip"] as const;
const MORE = ["arm", "abdomen", "thigh", "calf"] as const;
const FOLDS = ["foldA", "foldB", "foldC"] as const;
const FAT = [{ value: "BIO", text: "Bioimpedância" }, { value: "JP3", text: "Três dobras" }] as const;
const BACK = RETURN_CHOICES.map((value) => ({ value, text: value === "0" ? "Não" : value }));

const measureError = (form: Form, key: NumKey) => {
  const read = readAssessment(form);
  return read.ok ? undefined : read.errors[key];
};

export function AssessForm({
  clientId,
  person,
  foldSex = null,
  past,
  start,
  today,
  returnOn,
  lastBack = "0",
  editing,
  visit,
}: {
  clientId: string;
  person: Person;
  /** corrigindo: o sexo que estava na ficha quando as dobras guardadas foram medidas */
  foldSex?: Person["sex"];
  /** as outras avaliações que valem, da mais nova para a mais antiga */
  past: Past[];
  start: Form;
  today: string;
  returnOn: string | null;
  /** o último prazo de volta usado para a pessoa, ou o costume da profissão: já vem marcado */
  lastBack?: string;
  /** avaliação aberta para corrigir */
  editing?: { id: string; voided: boolean };
  /** consulta da agenda que esta avaliação conclui */
  visit?: string;
}) {
  const { state, pending, onSubmit } = useActionForm(saveAssessment);
  const { err, clear, done } = useLiveErrors(state?.errors);
  const [origin] = useState(start);
  const [form, setForm] = useState(start);
  /** o prazo que ela tocou; null = o que já vem marcado */
  const [picked, setPicked] = useState<string | null>(null);
  const [voided, setVoided] = useState(false);
  const saved = Boolean(state?.ok) || voided;
  const day = form.day || today;
  const usual = editing ? "" : freshBack(lastBack, day, today);
  const back = picked ?? usual;
  const dirty = JSON.stringify(form) !== JSON.stringify(origin) || (picked !== null && picked !== usual);
  useEntryExit(`/painel/pacientes/${clientId}`, { dirty, busy: pending, saved });

  const conduct = useGrow(form.conduct);
  const set = (key: keyof Form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    clear(key);
    // peso e altura que não combinam erram juntos: mudou um, o outro só continua errado se já estava sozinho
    const pair = key === "weight" ? "height" : key === "height" ? "weight" : null;
    if (pair && !measureError({ ...form, [key]: "" }, pair)) clear(pair);
  };
  const age = ageOn(person.birth, day);
  const number = (key: NumKey, label?: string) => (
    <NumField key={key} name={key} label={label} value={form[key]} was={before(past, day, key)} age={age} error={err(key)} onChange={(v) => set(key, v)} />
  );
  const wrong = (keys: readonly NumKey[]) => (keys.some((k) => err(k)) ? state : null);
  const used = (keys: readonly NumKey[]) => keys.some((k) => start[k] || (past[0] && before(past.slice(0, 1), day, k) !== null));

  const typed = measuresSoFar(form);
  // sem mexer nas dobras, elas são as guardadas: outro sexo na ficha, outros pontos do corpo
  const fat = typed?.fat?.method === "JP3" && FOLDS.every((k) => form[k] === origin[k]) ? { ...typed.fat, sex: foldSex } : (typed?.fat ?? null);
  const measures = typed && { ...typed, fat };
  const stale = foldsStale(fat, person.sex);
  const view = measures && assess(measures, day, person);
  const bmi = view?.readings.find((r) => r.key === "bmi");
  const noBands = noBandsReason(person, age);
  const block = foldsBlock(person);
  const folds = measures?.fat?.method === "JP3" ? measures.fat.folds : null;
  const tooHigh = !stale && folds !== null && person.sex !== null && foldsTooHigh(person.sex, folds);

  // o retorno é assunto da avaliação mais nova que vale
  const newest = !editing?.voided && past.every((p) => p.day <= day);
  const next = returnDay(back, day);
  const drops = next === null && returnOn !== null && returnOn > day;

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <input type="hidden" name="clientId" value={clientId} />
      {editing && <input type="hidden" name="id" value={editing.id} />}
      {visit && <input type="hidden" name="visita" value={visit} />}

      <FormSection label="Medidas">
        <Field label="Dia" error={err("day")}>
          <Input type="date" name="day" value={form.day} max={today} min={person.birth ?? undefined} onChange={(e) => set("day", e.target.value)} className="text-[16px]" />
        </Field>
        <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4">{BASIC.map((k) => number(k))}</div>
        {view && (
          <div aria-live="polite" className="border-t border-line pt-4">
            <p className="flex flex-wrap items-baseline gap-x-2.5">
              <span className="text-[13px] font-medium text-fg-2">IMC</span>
              <b className="text-[24px] font-bold leading-none tracking-[-0.02em] text-ink tabular-nums">{bmiText(view)}</b>
              {bmi && bmi.band !== null && <span className="text-[15px] font-semibold text-ink">{bmi.bands[bmi.band].label}</span>}
            </p>
            <p className="mt-1.5 text-[12px] leading-snug text-fg-3">
              {noBands ?? (
                <>
                  {view.healthyKg && `Faixa de peso: ${kg(view.healthyKg[0])} a ${kg(view.healthyKg[1])}. `}
                  {bmi?.source}
                </>
              )}
            </p>
          </div>
        )}
      </FormSection>

      <Fold title="Mais medidas" start={used(MORE)} errors={wrong(MORE)}>
        <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4">{MORE.map((k) => number(k))}</div>
      </Fold>

      <Fold title="% de gordura" start={used(["bio", ...FOLDS])} errors={wrong(["bio", ...FOLDS])}>
        <input type="hidden" name="fat" value={form.fat} />
        <Pills className={TALL} label="Como mediu a gordura" options={FAT} value={form.fat} onPick={(v) => set("fat", v)} />
        {form.fat === "BIO" ? (
          number("bio", "O que o aparelho mostrou")
        ) : block || stale || !person.sex ? (
          <>
            {/* o que já estava guardado não se perde ao corrigir outro campo */}
            {FOLDS.map((k) => (
              <input key={k} type="hidden" name={k} value={form[k]} />
            ))}
            <p className="text-[13.5px] leading-snug text-fg-2">{block ?? "O sexo na ficha mudou. Meça as dobras de novo."}</p>
            {!block && (
              <Button type="button" variant="secondary" className="h-11 justify-self-start" onClick={() => setForm((f) => ({ ...f, foldA: "", foldB: "", foldC: "" }))}>
                Medir de novo
              </Button>
            )}
          </>
        ) : (
          <div className="grid grid-cols-3 items-start gap-2.5">{FOLDS.map((k, i) => number(k, FOLD_NAMES[person.sex!][i]))}</div>
        )}
        {view && view.fatPct !== null && (
          <p aria-live="polite" className="text-[13.5px] leading-snug text-fg-2 tabular-nums">
            {form.fat === "JP3" && <b className="font-semibold text-ink">{pct(view.fatPct)}. </b>}
            {kg(view.fatKg!)} de gordura e {kg(view.leanKg!)} de massa magra.
          </p>
        )}
        {form.fat === "JP3" && !block && !stale && (
          <p className="text-[12px] leading-snug text-fg-3">{tooHigh ? "A soma das dobras é alta demais para a fórmula. O % não é calculado." : (foldsNote({ sex: person.sex, age }) ?? "Pollock 3 dobras, com Siri.")}</p>
        )}
      </Fold>

      <FormSection label="Conduta e retorno">
        <Field label="Conduta" error={err("conduct")}>
          <Textarea ref={conduct} name="conduct" value={form.conduct} maxLength={CONDUCT_MAX} rows={5} onChange={(e) => set("conduct", e.target.value)} className={cn(GROW, "min-h-[156px] text-[16px]")} />
        </Field>
        {newest && (
          <div className="grid gap-2">
            <p className="text-[13px] font-medium text-fg-2">Voltar em quantos dias?</p>
            <input type="hidden" name="back" value={back} />
            <Pills className={TALL} label="Voltar em quantos dias?" options={BACK} value={back} onPick={setPicked} />
            {(next || drops || (back === "" && returnOn)) && (
              <p className="text-[12px] text-fg-3">{next ? `Retorno em ${dayText(next)}.` : drops ? `O retorno de ${dayText(returnOn!)} sai.` : `Retorno marcado para ${dayText(returnOn!)}.`}</p>
            )}
          </div>
        )}
      </FormSection>

      <FormMessage state={state?.ok || done ? null : state} />
      <PendingButton pending={pending || saved} pendingText="Salvando…" size="lg" variant="ink" className="w-full">
        {editing ? "Salvar correção" : "Salvar avaliação"}
      </PendingButton>
      {editing && <VoidButton clientId={clientId} {...editing} what="avaliação" onDone={() => setVoided(true)} />}
    </form>
  );
}
