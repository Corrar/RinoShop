"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Check, ClipboardCheck, ListChecks, Mail, MailCheck, Scale } from "lucide-react";
import { confirmCodeAction, sendCodeAction } from "@/app/(site)/motoboys/actions";
import type { Place } from "@/lib/courier/places";
import { ANSWER_BY } from "@/lib/courier/rules";
import { COURIER_DUTY_TEXT, DUTY_ACCEPT, DUTY_TITLE } from "@/lib/legal";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { Tick } from "./sheets";
import { FieldError, Part, Question, said, SField, SInput } from "./signup-kit";
import type { StepKey } from "./signup-steps";
import { inkButton, softButton, textButton } from "./ui";

/* Peças do cadastro: as duas últimas telas (quem responde pelo quê, e conferir antes de enviar) */

/** O aviso inteiro, à vista: o texto é de lib/legal.ts */
export function DutyStep({ id, checked, error, onChange }: { id: string; checked: boolean; error?: string; onChange: (on: boolean) => void }) {
  return (
    <>
      <Question id={id} title={DUTY_TITLE} text="Leia antes de enviar. É importante." />
      <Part title="Você, a loja e o Vitraa" icon={<Scale />}>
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
      </Part>
    </>
  );
}

/** O que foi respondido, com "Mudar" uma vez por tela */
export function Summary({ rows, onEdit }: { rows: [StepKey, string, string][]; onEdit: (k: StepKey) => void }) {
  return (
    <Part title="Seu cadastro" icon={<ClipboardCheck />}>
      <dl className="-my-2 grid divide-y divide-line">
        {rows.map(([step, label, value], i) => (
          <div key={label} className="flex min-h-11 items-center gap-3 py-1.5">
            <dt className="w-[92px] shrink-0 text-[13px] leading-tight text-fg-2">{label}</dt>
            <dd className="flex min-w-0 flex-1 items-center justify-between gap-2 text-[14px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              <span className="min-w-0">{value}</span>
              {rows[i - 1]?.[0] !== step && (
                <button type="button" onClick={() => onEdit(step)} aria-label={`Mudar: ${label}`} className={cn(textButton, "-my-1.5 shrink-0")}>
                  Mudar
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Part>
  );
}

/** Confirmação do e-mail por código, uma vez por conta */
export function MailCode({ email, done, error, onDone }: { email: string; done: boolean; error?: string; onDone: () => void }) {
  const [asked, setAsked] = useState(false);
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const send = () =>
    start(async () => {
      const r = await runAction(sendCodeAction);
      if (r?.ok) setAsked(true);
    });
  const confirm = () =>
    start(async () => {
      const fd = new FormData();
      fd.set("code", code);
      const r = await runAction(async () => {
        const x = (await confirmCodeAction(null, fd)) ?? { ok: false };
        return !x.ok && x.errors ? { ...x, message: undefined } : x;
      });
      if (r?.ok) return onDone();
      setWrong(r?.errors?.code?.[0] ?? null);
      window.setTimeout(() => document.getElementById("code")?.focus(), 60);
    });
  return (
    <Part title="Confirme seu e-mail" icon={<Mail />}>
      {done ? (
        <Done>{email} confirmado</Done>
      ) : asked ? (
        <div className="grid gap-2.5">
          <SField id="code" label="Código de 6 números" hint={`Mandamos para ${email}. Vale por 15 minutos.`} error={wrong ?? error}>
            <SInput id="code" name="code" value={code} onChange={(x) => (setCode(x.target.value.replace(/\D/g, "").slice(0, 6)), setWrong(null))} onKeyDown={(x) => x.key === "Enter" && (x.preventDefault(), code.length === 6 && !busy && confirm())} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" className="text-center text-[22px]! font-bold tracking-[0.3em]" {...said("code", wrong ?? error, 1)} />
          </SField>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={send} className={cn(softButton, "flex-1")}>
              Mandar outro
            </button>
            <button type="button" disabled={busy || code.length !== 6} onClick={confirm} className={cn(inkButton, "flex-1")}>
              Confirmar
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          <button type="button" name="email" disabled={busy} onClick={send} className={cn(softButton, "w-full")}>
            <MailCheck className="size-[18px]" aria-hidden /> Receber o código por e-mail
          </button>
          {error && <FieldError>{error}</FieldError>}
        </div>
      )}
    </Part>
  );
}

/** O que acontece depois, e o que o Vitraa só pergunta quando for preciso */
export function NextUp({ byPerson, at }: { byPerson?: boolean; at: Place }) {
  const steps = [
    ["Conferência", byPerson ? `Uma pessoa do Vitraa confere, ${ANSWER_BY}.` : `A resposta aparece no ${at === "app" ? "Perfil" : "seu perfil"}. Se precisar de uma pessoa, sai ${ANSWER_BY}.`],
    ["Chave Pix", `Você guarda no ${at === "app" ? "Perfil" : "seu perfil"}. É para onde a loja paga.`],
    ["Contato de emergência, seguro e INSS", "A gente pergunta no primeiro trabalho, porque vão no contrato."],
  ];
  return (
    <Part title="Depois de enviar" icon={<ListChecks />}>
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
    </Part>
  );
}

const Done = ({ children }: { children: ReactNode }) => (
  <p className="flex items-center gap-2.5 text-[14px] font-semibold text-ink">
    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-mint-soft text-mint-deep" aria-hidden>
      <Check className="size-3.5" strokeWidth={3} />
    </span>
    <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
  </p>
);
