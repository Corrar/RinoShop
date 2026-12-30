"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Check, Loader2, Plus } from "lucide-react";
import { sendIntake } from "@/app/ficha/[id]/actions";
import { Button } from "@/components/ui/button";
import { useLiveErrors } from "@/components/painel/nutrition/use-live-errors";
import { Field, Input, Textarea } from "@/components/ui/field";
import type { SentIntake } from "@/lib/clients/intake";
import { careText, consentText, INTAKE_QUESTIONS, isMinor } from "@/lib/clients/intake-text";
import { focusFirstError } from "@/lib/form-focus";
import { failureMessage } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { IntakeGone } from "./intake-gone";

type Key = (typeof INTAKE_QUESTIONS)[number]["key"];
/** `open`: "Sim", ou a pergunta aberta para escrever; false = "Não"; ausente = sem resposta */
type Answer = { open: boolean; text: string };
type State = SentIntake | { state: "failed"; message: string } | null;

const CARD = "grid gap-4 rounded-[22px] bg-card p-4 shadow-float sm:p-5";
const field = "h-12 text-[16px]";
const said = (a: Answer | undefined, yes: boolean) => (!a ? "" : a.open ? a.text.trim() || (yes ? "Sim" : "") : "Não");

/** As respostas só saem no toque em Enviar. Nada fica guardado no aparelho. `of`: quem responde é o responsável por esta pessoa */
export function IntakeForm({ id, token, pro, today, of = null }: { id: string; token: string; pro: string; today: string; of?: string | null }) {
  const [birth, setBirth] = useState("");
  const [sex, setSex] = useState<"" | "F" | "M">("");
  const [goal, setGoal] = useState("");
  const [guardian, setGuardian] = useState("");
  const [about, setAbout] = useState<Partial<Record<Key, Answer>>>({});
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<State>(null);
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLDivElement>(null);
  const minor = of !== null || isMinor(birth || null, today);
  const { err: wrong, clear } = useLiveErrors(state?.state === "invalid" ? state.errors : undefined);

  useEffect(() => {
    if (state?.state === "invalid" && form.current) focusFirstError(form.current, state.errors);
    // quem usa leitor de tela continua da resposta, e não de um botão que sumiu
    if (state?.state === "ok") done.current?.focus();
  }, [state]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    start(async () => {
      const answers = Object.fromEntries(INTAKE_QUESTIONS.map((q) => [q.key, said(about[q.key], q.yes)]));
      try {
        setState(await sendIntake(id, token, { birth, sex, goal, guardian: minor ? guardian : "", ...answers, consent }));
      } catch (err) {
        setState({ state: "failed", message: failureMessage(err) });
      }
    });
  };

  if (state?.state === "gone") return <IntakeGone />;
  if (state?.state === "ok")
    return (
      <div ref={done} tabIndex={-1} className="text-center outline-none">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-mint-soft text-mint">
          <Check className="size-7" aria-hidden />
        </span>
        <h1 className="mt-4 text-[28px] font-bold leading-tight tracking-[-0.03em] text-ink">Tudo certo</h1>
        <p className="mt-2 text-[15px] leading-snug text-fg-2">{pro ? `${pro} já recebeu suas respostas.` : "Suas respostas já chegaram."}</p>
      </div>
    );

  const error = state?.state === "failed" ? state.message : state?.state === "wait" ? "Muitas tentativas. Espere um pouco ou peça outro link." : null;
  return (
    <form ref={form} onSubmit={send} onChange={(e) => clear((e.target as HTMLFormElement).name)} noValidate autoComplete="off" className="mx-auto grid w-full max-w-[440px] grid-cols-[minmax(0,1fr)] gap-4">
      <header className="mb-1 text-center">
        <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-ink">Adiante {of === null ? "seu atendimento" : careText(of)}</h1>
        <p className="mt-2 text-[15px] leading-snug text-fg-2">
          {of && `Responda sobre ${of}, não sobre você. `}Só {pro || "quem vai fazer o atendimento"} vê suas respostas.
        </p>
      </header>

      <section className={CARD} aria-label={of || "Você"}>
        <Field label={of ? `Nascimento de ${of}` : "Nascimento"} error={wrong("birth")}>
          <Input name="birth" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} min="1900-01-01" max={today} className={field} />
        </Field>
        {minor && (
          <Field label={of === null ? "Nome do responsável" : "Seu nome"} hint={of === null ? "Menor de 18: quem responde é o responsável." : "Você responde como responsável."} error={wrong("guardian")}>
            <Input name="guardian" value={guardian} onChange={(e) => setGuardian(e.target.value)} maxLength={80} autoCapitalize="words" className={field} />
          </Field>
        )}
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-[13px] font-medium text-fg-2">Sexo</legend>
          <div className="grid grid-cols-2 gap-2">
            <Pill name="sex" checked={sex === "F"} onPick={() => setSex("F")}>
              Feminino
            </Pill>
            <Pill name="sex" checked={sex === "M"} onPick={() => setSex("M")}>
              Masculino
            </Pill>
          </div>
        </fieldset>
        <Field label={of === null ? "Seu objetivo" : "Objetivo"} error={wrong("goal")}>
          <Input name="goal" value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={200} placeholder="Ter mais energia" className={field} />
        </Field>
      </section>

      <section className="divide-y divide-line rounded-[22px] bg-card px-4 shadow-float sm:px-5" aria-label="Saúde">
        {INTAKE_QUESTIONS.map((q) => {
          const a = about[q.key];
          const ask = of !== null && "askOf" in q ? q.askOf : q.ask;
          const answer = (next: Partial<Answer>) => setAbout((all) => ({ ...all, [q.key]: { open: true, text: "", ...all[q.key], ...next } }));
          const err = wrong(q.key)?.[0];
          return (
            <div key={q.key} role="group" aria-label={ask} className="grid gap-3 py-3">
              <div className="flex min-h-11 items-center justify-between gap-3">
                <p className="min-w-0 text-[15px] font-medium leading-snug text-ink">{ask}</p>
                {q.yes ? (
                  <div className="flex shrink-0 gap-1.5">
                    <Pill name={`${q.key}-r`} checked={a?.open === false} onPick={() => answer({ open: false })}>
                      Não
                    </Pill>
                    <Pill name={`${q.key}-r`} checked={a?.open === true} onPick={() => answer({ open: true })}>
                      Sim
                    </Pill>
                  </div>
                ) : (
                  !a?.open && (
                    <button type="button" onClick={() => answer({ open: true })} aria-label="Contar a rotina" className="grid size-11 shrink-0 place-items-center rounded-full border border-line-2 text-ink active:bg-hover">
                      <Plus className="size-5" aria-hidden />
                    </button>
                  )
                )}
              </div>
              {a?.open && (
                <>
                  <Textarea name={q.key} aria-label={ask} aria-invalid={err ? true : undefined} autoFocus value={a.text} onChange={(e) => answer({ text: e.target.value })} maxLength={q.max} rows={2} placeholder={q.hint} className="field-sizing-content min-h-16 text-[16px]" />
                  {err && <p className="text-xs text-danger">{err}</p>}
                </>
              )}
            </div>
          );
        })}
      </section>

      <div className="grid gap-1.5 px-1">
        <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
          <input name="consent" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-invalid={wrong("consent") ? true : undefined} className="mt-px size-6 shrink-0 accent-ink" />
          <span className="text-[14.5px] leading-snug text-ink">{consentText(minor)}</span>
        </label>
        {wrong("consent") && <p className="text-xs text-danger-deep">{wrong("consent")![0]}</p>}
        <a href="/privacidade#pacientes" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-self-start text-[13px] text-fg-2 underline underline-offset-4">
          Como cuidamos dos seus dados
        </a>
      </div>

      <p role="alert" className="text-center text-[14px] font-medium text-danger-deep empty:hidden">
        {error}
      </p>
      <Button type="submit" variant="ink" size="lg" disabled={pending} className="w-full">
        {pending && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
        {pending ? "Enviando" : "Enviar"}
      </Button>
    </form>
  );
}

function Pill({ name, checked, onPick, children }: { name: string; checked: boolean; onPick: () => void; children: ReactNode }) {
  return (
    <label
      className={cn(
        "relative inline-flex min-h-11 min-w-[60px] cursor-pointer items-center justify-center rounded-full border px-4 text-[14.5px] font-medium transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10 motion-reduce:transition-none",
        checked ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-ink",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onPick} className="sr-only" />
      {children}
    </label>
  );
}
