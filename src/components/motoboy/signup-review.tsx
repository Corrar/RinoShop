"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Check, FileUp, ListChecks, Loader2, Mail, MailCheck } from "lucide-react";
import { confirmCodeAction, sendCodeAction } from "@/app/(site)/motoboys/actions";
import type { ActionResult } from "@/components/painel/action-state";
import { CodeBoxes } from "@/components/ui/code-boxes";
import type { Place } from "@/lib/courier/places";
import { ANSWER_BY } from "@/lib/courier/rules";
import { COURIER_DUTY_TEXT, DUTY_ACCEPT, DUTY_TITLE } from "@/lib/legal";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import type { FileKind } from "./file-field";
import { GlassCard } from "./glass-card";
import { Tick } from "./sheets";
import { Box, FieldError, FoldPart, Question } from "./signup-kit";
import type { StepKey } from "./signup-steps";
import { inkButton, softButton, textButton } from "./ui";

/* Peças do cadastro: as duas últimas telas (quem responde pelo quê, e conferir antes de enviar) */

/** O aviso inteiro, à vista: o texto é de lib/legal.ts */
export function DutyStep({ id, checked, error, onChange }: { id: string; checked: boolean; error?: string; onChange: (on: boolean) => void }) {
  return (
    <>
      <Question id={id} title={DUTY_TITLE} text="Leia antes de enviar. É importante." />
      <Box>
        <ul className="grid gap-3.5">
          {COURIER_DUTY_TEXT.map((t) => (
            <li key={t} className="flex gap-3 text-[16px] leading-snug text-ink">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
              <span className="min-w-0">{t}</span>
            </li>
          ))}
        </ul>
        <div className="border-t border-line pt-2">
          <Tick name="liability" checked={checked} onChange={onChange} error={error}>
            <b className="font-semibold text-ink">{DUTY_ACCEPT}</b>
          </Tick>
        </div>
      </Box>
    </>
  );
}

/** O que foi respondido: uma linha por tela, e "Mudar" leva a ela */
export function Summary({ rows, onEdit }: { rows: [StepKey, string, (string | undefined)[]][]; onEdit: (k: StepKey) => void }) {
  return (
    <Box>
      <dl className="-my-2.5 grid divide-y divide-line">
        {rows.map(([step, label, values]) => (
          <div key={step} className="flex min-h-12 items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <dt className="text-[12.5px] leading-tight text-fg-2">{label}</dt>
              {values.filter(Boolean).map((v, i) => (
                <dd key={i} className={cn("mt-0.5 leading-snug [overflow-wrap:anywhere]", i ? "text-[13.5px] text-fg" : "text-[15px] font-semibold text-ink")}>
                  {v}
                </dd>
              ))}
            </div>
            <button type="button" onClick={() => onEdit(step)} aria-label={`Mudar: ${label}`} className={cn(textButton, "-my-1.5 shrink-0")}>
              Mudar
            </button>
          </div>
        ))}
      </dl>
    </Box>
  );
}

type MailAnswer = { done: true } | { done: false; /** o número digitado fica na tela */ keep: boolean; text: string };

/** O que a tela faz com a resposta. `null`: a internet falhou, e o código ainda pode estar certo */
export function mailAnswer(r: ActionResult | null): MailAnswer {
  if (!r) return { done: false, keep: true, text: "Não deu para conferir. Veja a internet e tente de novo." };
  if (r.ok) return { done: true };
  return { done: false, keep: false, text: r.errors?.code?.[0] ?? r.message ?? "Não deu para conferir. Peça outro código." };
}

/** Confirmação do e-mail por código, uma vez por conta. O sexto número já confere, sem botão */
export function MailCode({ email, done, error, onDone }: { email: string; done: boolean; error?: string; onDone: () => void }) {
  const [asked, setAsked] = useState(false);
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  /** por que não saiu outro código: o servidor diz quanto esperar */
  const [wait, setWait] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const focus = () => window.setTimeout(() => input.current?.focus(), 60);
  const send = () =>
    start(async () => {
      setWait(null);
      // a recusa fica escrita no cartão, com o tempo de espera, e não num balão que some
      let why: string | undefined;
      const r = await runAction(async () => {
        const x = await sendCodeAction();
        if (!x.ok) why = x.message;
        return x.ok ? x : { ...x, message: undefined };
      });
      if (!r) return;
      if (!r.ok) return setWait(why ?? "Não deu para mandar agora. Tente de novo.");
      setAsked(true);
      setCode("");
      setWrong(null);
      focus();
    });
  const confirm = (digits: string) => {
    if (busy) return;
    setChecking(true);
    start(async () => {
      const fd = new FormData();
      fd.set("code", digits);
      let reply: ActionResult | null = null;
      await runAction(async () => {
        reply = (await confirmCodeAction(null, fd)) ?? { ok: false };
        return { ok: reply.ok };
      });
      const a = mailAnswer(reply);
      setChecking(false);
      if (a.done) return onDone();
      setWrong(a.text);
      if (!a.keep) setCode("");
      focus();
    });
  };
  const bad = wrong ?? error;
  const waitNote = wait && (
    <p role="alert" className="text-[13.5px] font-medium leading-snug text-ink">
      {wait}
    </p>
  );
  return (
    <GlassCard tone={done ? "ok" : "brand"} label="Confirme seu e-mail">
      <div className="flex items-center gap-3">
        <GlassIcon>{done ? <Check strokeWidth={2.6} /> : <Mail />}</GlassIcon>
        <div className="min-w-0 flex-1" role="status">
          <h2 className="text-[17px] font-bold leading-tight tracking-[-0.02em]">{done ? "Tudo certo" : "Confirme seu e-mail"}</h2>
          <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{done ? `${email} confirmado` : asked ? `Mandamos para ${email}. Vale por 15 minutos.` : email}</p>
        </div>
      </div>
      {done ? null : asked ? (
        <div className="grid grid-cols-[minmax(0,1fr)]">
          {/* enviar sem confirmar aponta "email": a tela vem até este cartão */}
          <input type="hidden" name="email" />
          <label htmlFor="code" className="text-[15px] font-semibold">
            Código de 6 números
          </label>
          <CodeBoxes
            ref={input}
            id="code"
            name="code"
            glass
            autoComplete="one-time-code"
            value={code}
            busy={busy}
            bad={Boolean(bad)}
            describedBy="code-msg"
            onEnter={() => code.length === 6 && confirm(code)}
            onChange={(v) => {
              setCode(v);
              setWrong(null);
              if (v.length === 6 && v !== code) confirm(v);
            }}
          />
          <div id="code-msg" className="mt-2 grid gap-1.5 text-[13.5px] leading-snug">
            {bad ? <FieldError>{bad}</FieldError> : <p className="text-fg-2">{checking ? "Conferindo…" : "Confere sozinho no sexto número. Veja também o spam."}</p>}
            {waitNote}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {code.length === 6 && !busy && (
              <button type="button" onClick={() => confirm(code)} className={cn(inkButton, "flex-1")}>
                Tentar de novo
              </button>
            )}
            <button type="button" disabled={busy} onClick={send} className={cn(glassButton, "flex-1")}>
              Mandar outro
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <button type="button" name="email" disabled={busy} onClick={send} className={cn(glassButton, "w-full")}>
            {busy ? <Loader2 className="size-[18px] animate-spin" aria-hidden /> : <MailCheck className="size-[18px]" aria-hidden />} Receber o código por e-mail
          </button>
          {error && <FieldError>{error}</FieldError>}
          {waitNote}
        </div>
      )}
    </GlassCard>
  );
}

const FILES = [
  ["CNH", "CNH"],
  ["SELFIE", "Selfie"],
  ["PHOTO", "Foto"],
] as const;

/** Os três arquivos que o cadastro precisa. Só marca o que o servidor confirmou que recebeu */
export function FilesGlass({ got, onMissing }: { got: readonly FileKind[]; /** no resumo: volta para mandar */ onMissing?: () => void }) {
  const n = FILES.filter(([k]) => got.includes(k)).length;
  const all = n === FILES.length;
  return (
    <GlassCard tone={all ? "ok" : onMissing ? "fix" : "brand"} label="Documentos e fotos">
      <div className="flex items-center gap-3">
        <GlassIcon>{all ? <Check strokeWidth={2.6} /> : <FileUp />}</GlassIcon>
        <div className="min-w-0 flex-1">
          <p role="status" className="text-[17px] font-bold leading-tight tracking-[-0.02em]">
            {all ? "Os três chegaram" : `${n} de ${FILES.length} enviados`}
          </p>
          {(all || onMissing) && <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">{all ? "A conferência começa depois que você enviar o cadastro." : "Sem eles não dá para enviar."}</p>}
        </div>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-2">
        {FILES.map(([k, name]) => {
          const ok = got.includes(k);
          return (
            <li key={k} data-chegou={ok} className={cn("flex items-center gap-2 text-[14px]", ok ? "font-semibold text-ink" : "font-medium text-fg-2")}>
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full transition-colors duration-300", ok ? "bg-mint-deep text-card" : "border-[1.5px] border-fg-3")} aria-hidden>
                {ok && <Check className="size-3.5" strokeWidth={3} />}
              </span>
              {name}
              <span className="sr-only">{ok ? ", chegou" : ", falta"}</span>
            </li>
          );
        })}
      </ul>
      {!all && onMissing && (
        <button type="button" onClick={onMissing} className={cn(glassButton, "w-full")}>
          Mandar o que falta
        </button>
      )}
    </GlassCard>
  );
}

const glassButton = cn(softButton, "bg-card/85!");
const GlassIcon = ({ children }: { children: ReactNode }) => (
  <span className="vf-orb grid size-10 shrink-0 place-items-center rounded-full text-ink [&_svg]:size-5" aria-hidden>
    {children}
  </span>
);

/** O que acontece depois, e o que o Vitraa só pergunta quando for preciso */
export function NextUp({ byPerson, at }: { byPerson?: boolean; at: Place }) {
  const steps = [
    ["Conferência", byPerson ? `Uma pessoa do Vitraa confere, ${ANSWER_BY}.` : `A resposta aparece no ${at === "app" ? "Perfil" : "seu perfil"}. Se precisar de uma pessoa, sai ${ANSWER_BY}.`],
    ["Chave Pix", `Você guarda no ${at === "app" ? "Perfil" : "seu perfil"}. É para onde a loja paga.`],
    ["Contato de emergência, seguro e INSS", "A gente pergunta no primeiro trabalho, porque vão no contrato."],
  ];
  return (
    <FoldPart title="Depois de enviar" text="Conferência, Pix e o primeiro trabalho" icon={<ListChecks />} start={false} force={false}>
      <ol className="grid gap-3">
        {steps.map(([title, text], i) => (
          <li key={title} className="flex gap-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-sunken text-[12.5px] font-bold text-ink" aria-hidden>
              {i + 1}
            </span>
            <span className="min-w-0 pt-0.5 text-[13.5px] leading-snug text-fg-2">
              <b className="block text-[14px] font-semibold text-ink">{title}</b>
              {text}
            </span>
          </li>
        ))}
      </ol>
    </FoldPart>
  );
}
