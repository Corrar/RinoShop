"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Clock, MapPinOff, MessageSquare, PackageX, Phone, PhoneOff, RotateCcw, Undo2 } from "lucide-react";
import { reportFailAction } from "@/app/motoboy/fail-actions";
import { FAIL_LABEL, FAIL_NOTE_MAX, FAIL_REASONS, type DeliveryFailView } from "@/lib/delivery-fail-text";
import { orderNumber } from "@/lib/constants";
import { reportActionFailure } from "@/lib/safe-action";
import type { Delivery } from "@/lib/staff";
import { cn, whatsappLink } from "@/lib/utils";
import { Window, dark } from "@/components/painel/addons/window";
import { WhatsAppIcon } from "@/components/site/icons";
import { toast } from "@/components/ui/toast";
import { noteProblem, type FailDraft } from "./fail-state";

/* "Não consegui entregar": a janela do motivo e a faixa com a resposta da loja */

const ICON = { NO_ANSWER: PhoneOff, ADDRESS: MapPinOff, REFUSED: PackageX, OTHER: MessageSquare };
const talk = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-[1.5px] border-current px-4 text-[14.5px] font-semibold [&_svg]:size-[17px]";

/** Ligar e WhatsApp, lado a lado */
function Talk({ phone, message, who }: { phone: string; message: string; who: string }) {
  const wa = whatsappLink(phone, message);
  return (
    <div className="mt-1.5 flex flex-wrap gap-2">
      <a href={`tel:${phone}`} aria-label={`Ligar: ${who}`} className={talk}>
        <Phone aria-hidden /> Ligar
      </a>
      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp: ${who}`} className={talk}>
          <WhatsAppIcon /> WhatsApp
        </a>
      )}
    </div>
  );
}

/** `change`: a loja já foi avisada, e a pessoa está corrigindo o motivo. O rascunho fica com o cartão: fechar a janela sem internet não apaga nada */
export function FailWindow({ d, change, draft, onDraft, onSent, onClose }: { d: Delivery; change: boolean; draft: FailDraft; onDraft: (draft: FailDraft) => void; onSent: (fail: DeliveryFailView) => Promise<void>; onClose: () => void }) {
  const id = useId();
  const more = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const problem = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<{ text: string; note: boolean } | null>(null);
  const [busy, start] = useTransition();
  const { reason, note } = draft;
  const edit = (patch: Partial<FailDraft>) => {
    onDraft({ ...draft, ...patch, sent: false });
    setError(null);
  };
  useEffect(() => {
    // em celular baixo, o que abriu para o motivo escolhido fica atrás do botão
    if (reason) more.current?.scrollIntoView({ block: "nearest" });
  }, [reason]);
  useEffect(() => {
    if (error) problem.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  const send = () => {
    if (busy || !reason) return;
    const wrong = noteProblem(reason, note);
    if (wrong) {
      setError({ text: wrong, note: true });
      return field.current?.focus();
    }
    setError(null);
    start(async () => {
      try {
        const r = await reportFailAction({ orderId: d.id, reason, note });
        if (!r.ok) return setError({ text: r.message, note: false });
        toast.success(change ? "Motivo trocado. A loja já vê o novo." : r.message);
      } catch (e) {
        reportActionFailure(e);
        return setError({ text: "Não foi enviado. O que você escolheu continua aqui: tente de novo.", note: false });
      }
      await onSent({ reason, note: note.trim() || null, state: "WAITING" });
    });
  };

  return (
    <Window
      title={change ? "Mudar o motivo" : "Não consegui entregar"}
      note={change ? "O novo motivo fica no lugar do que você mandou antes." : "O pedido continua com você. A loja recebe o aviso e responde aqui."}
      onClose={onClose}
      busy={busy}
      footer={
        <button type="submit" form={id} disabled={busy || !reason} className={cn(dark, "w-full")}>
          {busy ? "Enviando…" : !reason ? "Escolha o que aconteceu" : change ? "Mudar o motivo" : "Avisar a loja"}
        </button>
      }
    >
      <form
        id={id}
        noValidate
        className="grid grid-cols-[minmax(0,1fr)] gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <fieldset disabled={busy} className="grid gap-2">
          <legend className="sr-only">O que aconteceu?</legend>
          {FAIL_REASONS.map((r) => {
            const Icon = ICON[r];
            return (
              <label key={r} className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-[18px] border-[1.5px] bg-card px-4 py-2 transition-colors has-focus-visible:ring-[3px] has-focus-visible:ring-ink/20", reason === r ? "border-ink" : "border-line-2")}>
                <Icon className="size-5 shrink-0 text-fg-2" aria-hidden />
                <span className="min-w-0 flex-1 text-[16px] font-semibold leading-snug text-ink">{FAIL_LABEL[r]}</span>
                <input type="radio" name={`${id}-motivo`} checked={reason === r} onChange={() => edit({ reason: r })} className="size-5 shrink-0 accent-ink" />
              </label>
            );
          })}
        </fieldset>
        {reason && (
          <div ref={more} className="grid grid-cols-[minmax(0,1fr)] gap-3">
            {(reason === "NO_ANSWER" || reason === "ADDRESS") && (
              <div className="rounded-[18px] bg-sunken px-4 py-3 text-ink">
                <p className="text-[14.5px] font-medium leading-snug">{reason === "NO_ANSWER" ? "Se ainda não tentou, chame o cliente mais uma vez." : "O cliente pode explicar o caminho."}</p>
                <Talk phone={d.customerPhone} who={d.customerName} message={`Olá, ${d.customerName.split(" ")[0]}! Estou com a entrega do seu pedido ${orderNumber(d.number)} feito pelo Vitraa. ${reason === "NO_ANSWER" ? "Você consegue receber?" : "Pode me ajudar a achar o endereço?"}`} />
              </div>
            )}
            <div>
              <label htmlFor={`${id}-recado`} className="block text-[14.5px] font-semibold text-ink">
                {reason === "OTHER" ? "O que aconteceu?" : "Recado para a loja (opcional)"}
              </label>
              <input
                ref={field}
                id={`${id}-recado`}
                autoComplete="off"
                maxLength={FAIL_NOTE_MAX}
                value={note}
                readOnly={busy}
                onChange={(e) => edit({ note: e.target.value })}
                aria-invalid={error?.note ? true : undefined}
                aria-describedby={`${id}-dica ${id}-erro`}
                className={cn("mt-1.5 h-12 w-full rounded-[16px] border-[1.5px] bg-card px-4 text-[16px] text-ink outline-none transition-colors", error?.note ? "border-danger" : "border-line-2 focus:border-ink")}
              />
              <p id={`${id}-dica`} className="mt-1 text-[13px] leading-snug text-fg-2">
                Só a loja lê.
              </p>
            </div>
          </div>
        )}
        <div ref={problem} id={`${id}-erro`}>
          {error && (
            <p role="alert" className="text-[14px] font-medium leading-snug text-danger-deep">
              {error.text}
            </p>
          )}
        </div>
      </form>
    </Window>
  );
}

const strip = "flex items-start gap-2.5 rounded-[16px] bg-amber-soft p-3 text-[14px] leading-snug text-amber-deep";

/** O que a loja respondeu, ou que ainda não respondeu */
export function FailNotice({ d, fail, storePhone, onChange }: { d: Delivery; fail: DeliveryFailView; storePhone?: string | null; onChange?: () => void }) {
  const n = orderNumber(d.number);
  if (fail.state === "RETRY")
    return (
      <p role="status" className={cn(strip, "mt-3 font-semibold")}>
        <RotateCcw className="mt-px size-[17px] shrink-0" aria-hidden /> A loja pediu para tentar de novo
      </p>
    );
  const back = fail.state === "RETURN";
  const Icon = back ? Undo2 : Clock;
  const code = d.handoff && (d.handoff.triesLeft > 0 ? "digite o código." : "peça para a loja confirmar.");
  return (
    <div className={cn(strip, "mt-3")}>
      <Icon className="mt-px size-[17px] shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <div role="status">
          <b className="block text-[15px] font-semibold">{back ? "Volte com o pedido para a loja" : "Esperando a loja responder"}</b>
          {back ? "A loja marca quando receber o pedido." : `${fail.reason === "OTHER" ? "" : "Motivo: "}${FAIL_LABEL[fail.reason]}. Se o cliente aparecer, ${code || "entregue e marque aqui."}`}
        </div>
        {storePhone && (
          <>
            <p className="mt-2 font-medium">Falar com a loja:</p>
            <Talk phone={storePhone} who="a loja" message={back ? `Olá! Estou voltando com o pedido ${n}.` : `Olá! Estou com o pedido ${n} e não consegui entregar.`} />
          </>
        )}
        {!back && onChange && (
          <button type="button" onClick={onChange} className="-mb-2 mt-1 flex min-h-11 items-center text-left text-[14px] font-semibold underline underline-offset-4">
            Mudar o motivo
          </button>
        )}
      </div>
    </div>
  );
}
