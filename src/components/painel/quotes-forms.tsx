"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { answerQuoteAction, refuseQuoteAction, type QuoteField, type QuoteResult } from "@/app/painel/pedidos/orcamentos/actions";
import { Input, Label, Textarea } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { centsToInput } from "@/lib/format";
import { QUOTE_ANSWER_MAX, QUOTE_REASON_MAX, QUOTE_TERM_MAX, type BoardQuote } from "@/lib/quote";
import { reportActionFailure } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { MoneyInput } from "./fields";

type FormProps = {
  q: BoardQuote;
  autoFocus: boolean;
  /** avisa o cartão que a resposta saiu (ou voltou recusada): dando certo, ele muda de grupo na lista */
  onSending: (on: boolean) => void;
  onClose: () => void;
};

/**
 * Envio dos dois formulários. O que foi digitado vive no estado do formulário: recusa do servidor,
 * falta de internet ou resposta de outra pessoa da loja não apagam nada.
 */
function useSend({ q, onSending, onClose }: FormProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<QuoteResult | null>(null);
  const form = useRef<HTMLFormElement>(null);
  /** a resposta que esta pessoa viu ao abrir o formulário */
  const [seen, setSeen] = useState(q.answeredAt);

  async function send(action: (seen: string | null) => Promise<QuoteResult>) {
    if (busy) return;
    setBusy(true);
    setFailed(null);
    onSending(true);
    try {
      const r = await action(seen);
      if (r.ok) {
        toast.success(r.message);
        onClose();
        return;
      }
      onSending(false);
      setFailed(r);
      if (r.stale) {
        setSeen(r.stale.answeredAt);
        // se o cliente desistiu, o formulário some com a lista nova: o aviso explica
        toast.error(r.message);
        router.refresh();
      }
      const first = r.errors && Object.keys(r.errors)[0];
      if (first) form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    } catch (e) {
      onSending(false);
      reportActionFailure(e);
    } finally {
      setBusy(false);
    }
  }
  return { busy, failed, form, send };
}

/** Rótulo, campo e erro ligados entre si */
function Labeled({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({ id, ...(error ? { "aria-invalid": true as const } : {}), ...(note ? { "aria-describedby": `${id}-nota` } : {}) })}
      {note && (
        <p id={`${id}-nota`} role={error ? "alert" : undefined} className={cn("text-[13px] leading-snug", error ? "text-danger" : "text-fg-2")}>
          {note}
        </p>
      )}
    </div>
  );
}

const button = "inline-flex h-12 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-opacity disabled:opacity-60";

function Footer({ busy, failed, label, tone, onClose }: { busy: boolean; failed: QuoteResult | null; label: string; tone: string; onClose: () => void }) {
  return (
    <>
      {failed && !failed.errors && (
        <p role="alert" className="text-[14px] font-medium leading-snug text-danger">
          {failed.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={cn(button, tone, "hover:opacity-90 max-sm:flex-1")}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {busy ? "Enviando…" : label}
        </button>
        <button type="button" disabled={busy} onClick={onClose} className={cn(button, "text-fg-2 hover:bg-hover")}>
          Voltar
        </button>
      </div>
    </>
  );
}

const box = "mt-4 grid gap-4 border-t border-line pt-4";

export function AnswerForm(props: FormProps) {
  const { q, autoFocus, onClose } = props;
  const { busy, failed, form, send } = useSend(props);
  const [start] = useState({ priceMin: centsToInput(q.priceMin), priceMax: centsToInput(q.priceMax), term: q.term, answer: q.answer });
  const [v, setV] = useState(start);
  const error = (k: QuoteField) => failed?.errors?.[k];
  const bind = (k: keyof typeof v) => ({
    name: k,
    value: v[k],
    onChange: (e: { target: { value: string } }) => {
      const { value } = e.target;
      setV((old) => ({ ...old, [k]: value }));
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    // nada mudou: reenviar avisaria o cliente à toa e trocaria a resposta que ele está lendo
    if (q.status === "ANSWERED" && (Object.keys(v) as (keyof typeof v)[]).every((k) => v[k].trim() === start[k].trim()) && !failed) return onClose();
    void send((seen) => answerQuoteAction({ quoteId: q.id, seen, ...v }));
  }

  return (
    <form ref={form} onSubmit={submit} noValidate aria-label={`Responder ${q.customerName}`} className={box}>
      <div className="grid gap-4 min-[360px]:grid-cols-2 min-[360px]:gap-3">
        <Labeled label="Preço" error={error("priceMin")}>
          {(a) => <MoneyInput {...a} {...bind("priceMin")} maxLength={16} autoFocus={autoFocus} />}
        </Labeled>
        <Labeled label="Até (opcional)" error={error("priceMax")}>
          {(a) => <MoneyInput {...a} {...bind("priceMax")} maxLength={16} />}
        </Labeled>
      </div>
      <p className="-mt-2 text-[13px] leading-snug text-fg-2">Ainda não sabe o valor? Deixe o preço vazio e escreva um recado. O cliente vê “A combinar”.</p>
      <Labeled label="Prazo (opcional)" error={error("term")}>
        {(a) => <Input {...a} {...bind("term")} maxLength={QUOTE_TERM_MAX} placeholder="Ex.: 3 dias" autoComplete="off" />}
      </Labeled>
      <Labeled label="Recado (opcional)" error={error("answer")}>
        {(a) => <Textarea {...a} {...bind("answer")} rows={3} maxLength={QUOTE_ANSWER_MAX} placeholder="Ex.: o material já está incluso" />}
      </Labeled>
      <Footer busy={busy} failed={failed} label={q.status === "ANSWERED" ? "Salvar correção" : "Enviar resposta"} tone="bg-ink text-on-ink" onClose={onClose} />
    </form>
  );
}

export const REFUSE_REASONS = ["Não faço esse serviço", "Agenda cheia", "Fora da minha região"];

export function RefuseForm(props: FormProps) {
  const { q, autoFocus, onClose } = props;
  const { busy, failed, form, send } = useSend(props);
  const [reason, setReason] = useState("");

  return (
    <form
      ref={form}
      noValidate
      aria-label={`Recusar o orçamento de ${q.customerName}`}
      className={box}
      onSubmit={(e) => {
        e.preventDefault();
        void send((seen) => refuseQuoteAction({ quoteId: q.id, seen, reason }));
      }}
    >
      <div>
        <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink">Recusar este orçamento?</p>
        <p className="mt-0.5 text-[13.5px] leading-snug text-fg-2">O cliente fica sabendo e vê o motivo, se você escrever um.</p>
      </div>
      <div role="group" aria-label="Motivos prontos" className="flex flex-wrap gap-2">
        {REFUSE_REASONS.map((r, i) => (
          <button
            key={r}
            type="button"
            autoFocus={autoFocus && i === 0}
            aria-pressed={reason === r}
            onClick={() => setReason(reason === r ? "" : r)}
            className={cn("min-h-11 rounded-full border-[1.5px] px-4 text-[14px] font-semibold transition-colors", reason === r ? "border-ink bg-ink text-on-ink" : "border-line-2 text-fg-2 hover:border-ink hover:text-ink")}
          >
            {r}
          </button>
        ))}
      </div>
      <Labeled label="Motivo (opcional)" error={failed?.errors?.reason}>
        {(a) => <Input {...a} name="reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={QUOTE_REASON_MAX} autoComplete="off" />}
      </Labeled>
      <Footer busy={busy} failed={failed} label="Recusar orçamento" tone="bg-coral text-white" onClose={onClose} />
    </form>
  );
}
