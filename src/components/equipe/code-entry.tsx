"use client";

import { useId, useRef, useState, useTransition, type Ref } from "react";
import { Check, Clock, Hand, UserRound } from "lucide-react";
import { advanceDeliveryAction, askStoreAction } from "@/app/equipe/actions";
import { CODE_LENGTH, LEFT_WITH_MAX, type AskReason, type DeliveryHandoff } from "@/lib/handoff-text";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { Action, Actions, Window, dark } from "@/components/painel/addons/window";
import { toast } from "@/components/ui/toast";

/* Fim da entrega: o entregador digita o código que o cliente recebeu, ou pede para a loja confirmar */

/** O mesmo CODE_TRIES do servidor (lib/handoff.ts): com todas as tentativas, a tela não fala delas */
const TRIES = 5;
const triesText = (n: number) => (n === 1 ? "Resta 1 tentativa." : `Restam ${n} tentativas.`);
const field = "w-full rounded-[16px] border-[1.5px] bg-card text-ink outline-none transition-colors placeholder:text-fg-3";

/** Só os números do que foi digitado ou colado ("123 456" vale) */
export const codeDigits = (text: string) => text.replace(/\D/g, "").slice(0, CODE_LENGTH);

/** Um campo de verdade, transparente, por cima dos quadradinhos: colar, apagar e o leitor de tela funcionam como em qualquer campo */
function CodeField({ ref, id, value, busy, bad, describedBy, onChange }: { ref: Ref<HTMLInputElement>; id: string; value: string; busy: boolean; bad: boolean; describedBy: string; onChange: (code: string) => void }) {
  const now = Math.min(value.length, CODE_LENGTH - 1);
  return (
    <div className="group relative mx-auto mt-2.5 max-w-[372px]">
      <div aria-hidden="true" className="flex gap-1.5">
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <span
            key={i}
            data-quadradinho
            className={cn(
              "grid h-14 min-w-0 flex-1 place-items-center rounded-[14px] border-[1.5px] bg-card text-[26px] font-bold leading-none tabular-nums text-ink transition-[border-color,box-shadow]",
              i === CODE_LENGTH / 2 && "ml-2.5",
              bad ? "border-danger" : value[i] ? "border-ink" : "border-fg-3/60",
              i === now && (bad ? "group-focus-within:ring-[3px] group-focus-within:ring-danger/25" : "group-focus-within:border-ink group-focus-within:ring-[3px] group-focus-within:ring-ink/15"),
            )}
          >
            {value[i] ?? (i === now && <span className="hidden h-6 w-0.5 animate-pulse rounded-full bg-ink group-focus-within:block motion-reduce:animate-none" />)}
          </span>
        ))}
      </div>
      <input
        ref={ref}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        // sem disabled no envio: o teclado do celular fecharia a cada erro
        readOnly={busy}
        // sem maxLength: ele cortaria "123 456" antes de tirar o espaço
        onChange={(e) => onChange(codeDigits(e.target.value))}
        onPaste={(e) => {
          e.preventDefault();
          const pasted = codeDigits(e.clipboardData.getData("text"));
          if (pasted && !busy) onChange(pasted);
        }}
        // o cursor não aparece: fica sempre no fim, onde está o destaque
        onSelect={(e) => {
          const el = e.currentTarget;
          if (el.selectionStart === el.selectionEnd && el.selectionEnd !== el.value.length) el.setSelectionRange(el.value.length, el.value.length);
        }}
        aria-invalid={bad ? true : undefined}
        aria-describedby={describedBy}
        className="absolute inset-0 size-full cursor-text rounded-[14px] bg-transparent text-[16px] text-transparent caret-transparent outline-none selection:bg-transparent"
      />
    </div>
  );
}

export function CodeEntry({ orderId, handoff, onChanged }: { orderId: string; handoff: DeliveryHandoff; onChanged: () => Promise<void> }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  // o que o servidor acabou de responder vale mesmo que a lista nova não chegue
  const [known, setKnown] = useState(TRIES);
  const [sent, setSent] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  const tries = Math.min(handoff.triesLeft, known);
  const waiting = sent || handoff.asked !== null;

  const deliver = () => {
    if (busy) return;
    if (code.length < CODE_LENGTH) {
      setError("Digite os 6 números do código.");
      input.current?.focus();
      return;
    }
    start(async () => {
      try {
        const r = await advanceDeliveryAction({ orderId, from: "READY", code });
        if (r.ok) toast.success(r.message);
        else if (r.triesLeft !== undefined) {
          setKnown(r.triesLeft);
          setError("Código errado. Confira com o cliente.");
          setCode("");
          input.current?.focus();
          // não segura o botão pela lista: a próxima tentativa já pode ir
          void onChanged();
          return;
        }
        // o cartão some com a lista nova: esta falha não pode ficar só nele
        else toast.error(r.message);
      } catch (e) {
        // o número digitado fica, para tentar de novo quando a internet voltar
        return reportActionFailure(e);
      }
      await onChanged();
    });
  };

  /** Devolve o erro para a janela mostrar; null = deu certo ou já foi avisado */
  const ask = async (reason: AskReason, leftWith = ""): Promise<string | null> => {
    try {
      const r = await askStoreAction({ orderId, reason, leftWith });
      if (!r.ok) return r.message;
      toast.success(r.message);
      setSent(true);
      setAsking(false);
    } catch (e) {
      reportActionFailure(e);
      return null;
    }
    await onChanged();
    return null;
  };

  return (
    <div className="mt-3 border-t border-line pt-4">
      {waiting && (
        <p role="status" className="mb-3 flex items-start gap-2 rounded-[16px] bg-amber-soft p-3 text-[14px] leading-snug text-amber-deep">
          <Clock className="mt-px size-[17px] shrink-0" />
          <span>
            <b className="block font-semibold">Esperando a loja confirmar</b>
            {tries > 0 && "Se o cliente achar o código, você ainda pode digitar aqui."}
          </span>
        </p>
      )}
      {tries === 0 ? (
        <>
          <p role="alert" className="text-[15px] font-semibold text-danger-deep">
            Acabaram as tentativas.
          </p>
          {!waiting && (
            <button type="button" onClick={() => setAsking(true)} className={cn(dark, "mt-3 w-full")}>
              Pedir para a loja confirmar
            </button>
          )}
        </>
      ) : (
        <>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              deliver();
            }}
          >
            <label htmlFor={id} className="block text-[15px] font-semibold text-ink">
              Código do cliente
            </label>
            <p id={`${id}-dica`} className="text-[13.5px] leading-snug text-fg-2">
              São 6 números, na tela do pedido do cliente.
            </p>
            <CodeField
              ref={input}
              id={id}
              value={code}
              busy={busy}
              bad={error !== null}
              describedBy={`${id}-dica ${id}-erro`}
              onChange={(v) => {
                setCode(v);
                setError(null);
              }}
            />
            <div id={`${id}-erro`} className="text-[13.5px] font-medium leading-snug">
              {error && (
                <p role="alert" className="mt-1.5 text-danger-deep">
                  {error}
                </p>
              )}
              {tries < TRIES && <p className="mt-1 text-fg-2">{triesText(tries)}</p>}
            </div>
            <button type="submit" disabled={busy} className={cn(dark, "mt-3 w-full")}>
              <Check /> {busy ? "Salvando…" : "Marcar como entregue"}
            </button>
          </form>
          <button type="button" disabled={busy} onClick={() => setAsking(true)} className="mt-1 h-11 w-full text-[14px] font-semibold text-fg-2 underline underline-offset-4 disabled:opacity-60">
            Cliente sem o código?
          </button>
        </>
      )}
      {asking && <AskStore locked={tries === 0} onAsk={ask} onClose={() => setAsking(false)} />}
    </div>
  );
}

/** `locked`: acabaram as tentativas. O cliente pode ter o código, então a janela não diz que ele está sem */
export function AskStore({ locked, onAsk, onClose }: { locked: boolean; onAsk: (reason: AskReason, leftWith?: string) => Promise<string | null>; onClose: () => void }) {
  const id = useId();
  const [other, setOther] = useState(false);
  const [who, setWho] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const send = (reason: AskReason) => {
    if (busy) return;
    if (reason === "LEFT_WITH" && who.trim().length < 2) return setError("Diga com quem ficou o pedido.");
    setError(null);
    start(async () => setError(await onAsk(reason, reason === "LEFT_WITH" ? who : "")));
  };
  const problem = error && (
    <p id={`${id}-erro`} role="alert" className="mt-1.5 text-[14px] font-medium leading-snug text-danger-deep">
      {error}
    </p>
  );
  return (
    <Window title={locked ? "Pedir para a loja confirmar" : "Cliente sem o código?"} note="Conte o que aconteceu. A loja recebe o aviso e confirma a entrega." onClose={onClose} busy={busy}>
      <Actions>
        <Action icon={<Hand />} label={locked ? "Estou com o cliente, e o código não deu certo" : "Estou com o cliente, e ele não tem o código"} onClick={() => send("NO_CODE")} busy={busy} />
        {!other && <Action icon={<UserRound />} label="Deixei com outra pessoa" onClick={() => setOther(true)} busy={busy} />}
      </Actions>
      {other && (
        <form
          noValidate
          className="rounded-[22px] bg-card p-4 shadow-float"
          onSubmit={(e) => {
            e.preventDefault();
            send("LEFT_WITH");
          }}
        >
          <p className="text-[15.5px] font-semibold text-ink">Deixei com outra pessoa</p>
          <label htmlFor={id} className="mt-2 block text-[14px] font-medium text-fg-2">
            Com quem ficou?
          </label>
          <input
            id={id}
            autoFocus
            autoComplete="off"
            maxLength={LEFT_WITH_MAX}
            placeholder="Ex.: porteiro, vizinha"
            value={who}
            readOnly={busy}
            onChange={(e) => {
              setWho(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-erro` : undefined}
            className={cn(field, "mt-1.5 h-12 px-4 text-[16px]", error ? "border-danger" : "border-line-2 focus:border-ink")}
          />
          {problem}
          <p className="mt-1.5 text-[13px] leading-snug text-fg-2">O cliente e a loja vão ver o que você escrever.</p>
          <button type="submit" disabled={busy} className={cn(dark, "mt-3 w-full")}>
            {busy ? "Enviando…" : "Pedir para a loja confirmar"}
          </button>
        </form>
      )}
      {!other && problem}
    </Window>
  );
}
