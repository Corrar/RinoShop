"use client";

import Link from "next/link";
import { useState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { askEntryAction, confirmCodeAction, defenseAction, sendCodeAction } from "@/app/painel/motoboys/actions";
import type { OwnCase } from "@/lib/courier/cases";
import { cn } from "@/lib/utils";
import { PendingButton, useActionForm } from "@/components/painel/fields";
import { Field, Input, Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { useAct } from "./act";
import { pillInk, pillLine } from "./ui";

/** Confirma o e-mail da conta com um código de 6 números. Fica fora do pedido: o código não viaja com o CPF */
export function EmailCode() {
  const { state, pending, onSubmit, err } = useActionForm(confirmCodeAction);
  const { run, pending: sending } = useAct();
  const [sent, setSent] = useState(false);
  return (
    <form onSubmit={onSubmit} className="grid gap-3 rounded-[24px] bg-card p-4 shadow-float">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink"><MailCheck className="size-[18px]" /></span>
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold text-ink">Confirme seu e-mail</h2>
          <p className="text-[13px] leading-snug text-fg-2">{sent ? "Digite os 6 números que mandamos. Valem por 15 minutos." : "É com ele que você assina os contratos."}</p>
        </div>
      </div>
      {sent && (
        <Field label="Código" htmlFor="code" error={err("code")}>
          <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="text-center text-[20px]! font-semibold tracking-[.3em]" />
        </Field>
      )}
      <FormMessage state={state?.ok || state?.errors ? null : state} />
      <div className="flex flex-wrap gap-2">
        {sent && <button type="submit" disabled={pending} className={cn(pillInk, "flex-1")}>{pending && <Loader2 className="size-4 animate-spin" />} Confirmar</button>}
        <button type="button" disabled={sending} onClick={() => run("send", sendCodeAction, () => setSent(true))} className={cn(sent ? pillLine : pillInk, "flex-1")}>
          {sending && <Loader2 className="size-4 animate-spin" />} {sent ? "Mandar outro" : "Receber o código"}
        </button>
      </div>
    </form>
  );
}

const cpfMask = (v: string) => v.replace(/\D/g, "").slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/(\d{3})(\d{1,2})$/, "$1-$2");

/** Quem assina pela loja. O CPF vai cifrado e só aparece no contrato fechado; não entra em rascunho */
export function EntryForm({ signerName, emailConfirmed }: { signerName: string; emailConfirmed: boolean }) {
  const { state, pending, onSubmit, err } = useActionForm(askEntryAction);
  const [cpf, setCpf] = useState("");
  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-[24px] bg-card p-4 shadow-float sm:p-5">
      <div>
        <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-ink">Quem assina pela loja</h2>
        <p className="mt-0.5 text-[13px] leading-snug text-fg-2">O nome e o CPF aparecem só no contrato fechado.</p>
      </div>
      <Field label="Nome completo" htmlFor="signerName" error={err("signerName")}>
        <Input id="signerName" name="signerName" defaultValue={signerName} autoComplete="name" />
      </Field>
      <Field label="CPF" htmlFor="signerCpf" error={err("signerCpf")}>
        <Input id="signerCpf" name="signerCpf" inputMode="numeric" autoComplete="off" value={cpf} onChange={(e) => setCpf(cpfMask(e.target.value))} placeholder="000.000.000-00" />
      </Field>
      <div className="grid gap-1">
        <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-[14px] leading-snug text-ink">
          <input type="checkbox" name="terms" className="size-5 shrink-0 accent-[var(--color-ink)]" />
          <span>Li quem responde pelo quê e aceito os <Link href="/termos#motoboys" target="_blank" className="font-semibold underline underline-offset-2">termos da rede de motoboys</Link>.</span>
        </label>
        {err("terms") && <p className="text-xs text-danger">{err("terms")![0]}</p>}
      </div>
      {err("email") && <p role="alert" className="text-[13px] text-danger">{err("email")![0]}</p>}
      <FormMessage state={state?.errors ? null : state} />
      <PendingButton pending={pending} pendingText="Enviando…" variant="ink" size="lg" className="w-full" disabled={!emailConfirmed}>Quero usar a rede</PendingButton>
      {!emailConfirmed && <p className="-mt-2 text-center text-[13px] text-fg-2">Confirme seu e-mail para continuar.</p>}
    </form>
  );
}

/** Relato contra a loja: o que foi, até quando responder, e o espaço para contar o lado dela. Sem dizer quem relatou */
export function CaseBox({ c, due }: { c: OwnCase; due: string | null }) {
  const { state, pending, onSubmit } = useActionForm(defenseAction.bind(null, c.id));
  return (
    <section className="grid gap-3 rounded-[24px] bg-card p-4 shadow-float">
      <div>
        <h3 className="text-[16px] font-semibold text-ink">{c.appeal ? "Seu pedido de nova análise" : `Relato sobre a loja: ${c.reason}`}</h3>
        <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">
          {c.closed ? `Encerrado. ${c.resolution}` : c.appeal ? "Uma pessoa do Vitraa vai responder." : `Isso não é decisão final. Conte o seu lado${due ? ` até ${due}` : ""}.`}
        </p>
      </div>
      {c.said && <p className="rounded-[16px] bg-sunken/70 px-3.5 py-2.5 text-[13.5px] leading-snug text-fg [overflow-wrap:anywhere]"><b className="font-semibold text-ink">O que você contou:</b> {c.said}</p>}
      {c.canDefend && (
        <form onSubmit={onSubmit} key={c.said} className="grid gap-2">
          <Textarea name="text" aria-label="Conte o seu lado" placeholder={c.said ? "Quer contar mais?" : "Conte o que aconteceu"} maxLength={2000} required />
          <FormMessage state={state} />
          <PendingButton pending={pending} pendingText="Enviando…" variant="ink" className="h-11! w-full">Enviar</PendingButton>
        </form>
      )}
    </section>
  );
}

/** Loja pausada por decisão: pedir para rever, uma vez */
export function AppealBox() {
  const { state, pending, onSubmit } = useActionForm(defenseAction.bind(null, null));
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form onSubmit={onSubmit} className="grid gap-2 rounded-[24px] bg-card p-4 shadow-float">
      <h3 className="text-[16px] font-semibold text-ink">Não concorda? Peça nova análise</h3>
      <Textarea name="text" aria-label="O que é novo" placeholder="Conte o que é novo" maxLength={2000} required />
      <FormMessage state={state} />
      <PendingButton pending={pending} pendingText="Enviando…" variant="ink" className="h-11! w-full">Pedir nova análise</PendingButton>
    </form>
  );
}
