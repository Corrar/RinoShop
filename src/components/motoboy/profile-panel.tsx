"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { askPersonAction, availableAction, defenseAction, noShowAction, pixAction, reviewDecisionAction } from "@/app/(site)/motoboys/actions";
import type { ActionResult } from "@/components/painel/action-state";
import { Field, Input, Textarea } from "@/components/ui/field";
import { dayText } from "@/lib/courier/rules";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { card, inkButton, softButton, textButton } from "./ui";
import { useAct } from "./use-act";

/** "Disponível": só põe ou tira da lista das lojas */
export function Available({ on: saved, away = null }: { on: boolean; /** de folga até este dia */ away?: string | null }) {
  const { busy, act } = useAct();
  const [on, setOn] = useState(saved);
  return (
    <label className="flex min-h-[56px] cursor-pointer items-center justify-between gap-4">
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-tight text-ink">Disponível</span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">{on ? "As lojas te acham na lista." : away ? `De folga até ${dayText(away)}. Nesse dia você volta para a lista. Para voltar antes, ligue aqui.` : "Você não aparece na lista. O que já combinou continua."}</span>
      </span>
      <span className="relative inline-flex shrink-0">
        <input
          type="checkbox"
          role="switch"
          checked={on}
          disabled={busy}
          onChange={(e) => {
            const next = e.target.checked;
            setOn(next);
            act(async () => {
              const r = await availableAction(next);
              if (!r.ok) setOn(!next);
              return r;
            });
          }}
          className="peer sr-only"
        />
        <span className="vd-trilho h-7 w-12 rounded-full bg-raised transition-colors peer-checked:bg-[#2e7d4f] peer-focus-visible:ring-4 peer-focus-visible:ring-ink/15" />
        <span className="vd-bola absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.25)] transition-transform duration-300 ease-spring peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

/** A chave nunca volta para a tela: só se sabe que existe e quando foi trocada */
export function PixForm({ set, changed }: { set: boolean; changed: string | null }) {
  const { busy, act } = useAct();
  const [open, setOpen] = useState(!set);
  const [pix, setPix] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-tight text-ink">Chave Pix</h2>
          <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">{set ? `Guardada. ${changed ? `Trocada em ${changed}. ` : ""}Só a loja do dia vê, para te pagar.` : "É para onde a loja paga."}</p>
        </div>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className={cn(softButton, "hit relative min-h-10! shrink-0 text-[13px]!")}>
            Trocar
          </button>
        )}
      </div>
      {open && (
        <form
          className="grid gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData();
            fd.set("pix", pix);
            act(
              async () => {
                const r = (await pixAction(null, fd)) ?? { ok: false };
                setError(r.errors?.pix?.[0] ?? null);
                return r.errors ? { ...r, message: undefined } : r;
              },
              () => (setOpen(false), setPix("")),
            );
          }}
        >
          <Field label="CPF, celular, e-mail ou chave aleatória" htmlFor="pix" hint="Confira duas vezes. A loja paga para esta chave." error={error}>
            <Input id="pix" name="pix" value={pix} onChange={(e) => (setPix(e.target.value), setError(null))} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={error ? true : undefined} />
          </Field>
          <div className="flex gap-2">
            {set && (
              <button type="button" onClick={() => setOpen(false)} className={cn(softButton, "flex-1")}>
                Cancelar
              </button>
            )}
            <button type="submit" disabled={busy || !pix.trim()} className={cn(inkButton, "flex-1")}>
              Guardar
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

/** "Não apareceu", marcado por uma loja: 48 horas para responder */
export function AbsenceAnswer({ dayId }: { dayId: string }) {
  const { busy, act } = useAct();
  return (
    <div className="mt-2 grid grid-cols-2 gap-2 [&>*]:px-2">
      <button type="button" disabled={busy} onClick={() => act(() => noShowAction(dayId, "CAME"))} className={cn(inkButton, "hit-y relative min-h-10!")}>
        Fui sim
      </button>
      <button type="button" disabled={busy} onClick={() => act(() => noShowAction(dayId, "PROBLEM"))} className={cn(softButton, "hit-y relative min-h-10!")}>
        Tive um problema
      </button>
    </div>
  );
}

/** Não concorda com o pedido de correção automático: a próxima conferência é de uma pessoa */
export function AskPerson() {
  const { busy, act } = useAct();
  return (
    <div className="grid justify-items-center gap-0.5 text-center">
      <p className="text-[12.5px] leading-snug text-fg-2">Esta resposta foi automática. Não concorda?</p>
      <button type="button" disabled={busy} onClick={() => act(askPersonAction)} className={textButton}>
        Quero que uma pessoa confira
      </button>
    </div>
  );
}

/** Conte o seu lado (pausa) e Contestar (não aprovado ou fora da rede): um texto e um botão */
function Tell({ label, cta, hint, send, onDone }: { label: string; cta: string; hint: string; send: (text: string) => Promise<ActionResult>; onDone?: () => void }) {
  const [text, setText] = useState("");
  const { act } = useAct();
  const [busy, start] = useTransition();
  return (
    <form
      className="grid gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await runAction(() => send(text));
          if (!r?.ok) return;
          setText("");
          onDone?.();
          act(async () => ({ ok: true }));
        });
      }}
    >
      <label className="grid gap-1.5">
        <span className="text-[13px] font-medium text-fg-2">{label}</span>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={2000} />
      </label>
      <p className="text-[12.5px] leading-snug text-fg-2">{hint}</p>
      <button type="submit" disabled={busy || text.trim().length < 10} className={inkButton}>
        {busy && <Loader2 className="size-4 animate-spin" aria-hidden />} {cta}
      </button>
    </form>
  );
}

export const Defense = ({ caseId, said }: { caseId: string; said: boolean }) => (
  <Tell label={said ? "Quer contar mais alguma coisa?" : "Conte o seu lado"} cta="Enviar" hint="Quem lê é uma pessoa do Vitraa. Diga o dia, a loja e o que aconteceu." send={(t) => defenseAction(caseId, t)} />
);

export function Contest() {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${textButton} justify-self-start`}>
        Contestar
      </button>
    );
  return (
    <Tell label="O que é novo?" cta="Pedir nova análise" hint="Quem vai rever é a mesma pessoa. Mande o que for novo. Você também pode procurar a Justiça." send={reviewDecisionAction} onDone={() => setOpen(false)} />
  );
}
