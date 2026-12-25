"use client";

import { useEffect, useRef, useState } from "react";
import { Clock, CalendarDays, Phone, Trash2 } from "lucide-react";
import { deleteQuoteAction } from "@/app/painel/pedidos/orcamentos/actions";
import { TagPill } from "@/app/(site)/perfil/parts";
import { QuotePhotos } from "@/components/quote/quote-photos";
import { WhatsAppIcon } from "@/components/site/icons";
import { isOpenQuote, quotePriceText, quoteReplyMessage, QUOTE_STATUS_STORE, type BoardQuote } from "@/lib/quote";
import { runAction } from "@/lib/safe-action";
import type { StoreZone } from "@/lib/store-zone";
import { cn, whatsappLink } from "@/lib/utils";
import { ago } from "./order-format";
import { AnswerForm, RefuseForm } from "./quotes-forms";

export const QUOTE_BUTTON =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-center text-[14px] font-semibold leading-tight transition-[opacity,background-color,border-color] disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0";
const main = cn(QUOTE_BUTTON, "bg-ink text-on-ink hover:opacity-90");
const line = cn(QUOTE_BUTTON, "border-[1.5px] border-line-2 text-ink hover:border-ink");

/** Loja chama o cliente: cada situação tem o seu começo de conversa */
export function quoteWhatsappText(q: BoardQuote, storeName: string, origin: string): string {
  if (q.status === "ANSWERED")
    return quoteReplyMessage({ ...q, storeName, origin, photos: q.photos.length, price: quotePriceText(q) });
  const hi = `Oi, ${q.customerName.split(/\s+/)[0]}! Aqui é ${storeName}.`;
  return q.status === "ACCEPTED" ? `${hi} Vi que você aceitou o orçamento no Vitraa. Vamos combinar?` : `${hi} É sobre o seu pedido de orçamento no Vitraa.`;
}

export function QuoteCard({
  q,
  now,
  tz,
  storeName,
  origin,
  highlight,
  canDelete,
}: {
  q: BoardQuote;
  now: number;
  tz: StoreZone;
  storeName: string;
  origin: string;
  highlight: boolean;
  canDelete: boolean;
}) {
  const card = useRef<HTMLElement>(null);
  const [mode, setMode] = useState<"answer" | "refuse" | "delete" | null>(highlight && q.status === "NEW" ? "answer" : null);
  /** abriu por um toque: o foco vai para o primeiro campo (vindo do aviso, o teclado cobriria o pedido) */
  const [tapped, setTapped] = useState(false);
  const [lit, setLit] = useState(highlight);
  if (lit !== highlight) {
    setLit(highlight);
    if (highlight && q.status === "NEW") setMode("answer");
  }
  const open = isOpenQuote(q.status);
  const [deleting, setDeleting] = useState(false);

  const show = () => {
    card.current?.scrollIntoView({ block: "start" });
    card.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (highlight) show();
  }, [highlight]);

  // respondido ou recusado aqui: o cartão troca de grupo, e a tela vai junto
  const moving = useRef(false);
  useEffect(() => {
    if (!moving.current) return;
    moving.current = false;
    show();
  }, [q.status, q.answeredAt]);
  const form = {
    q,
    autoFocus: tapped,
    onSending: (on: boolean) => void (moving.current = on),
    onClose: () => {
      setMode(null);
      card.current?.focus({ preventScroll: true });
    },
  };
  const choose = (m: "answer" | "refuse" | "delete") => {
    setTapped(true);
    setMode(m);
  };

  const wa = whatsappLink(q.customerPhone, quoteWhatsappText(q, storeName, origin));
  const phone = q.customerPhone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
  const chat = q.status === "ANSWERED" ? "Avisar no WhatsApp" : q.status === "ACCEPTED" ? "Combinar no WhatsApp" : "WhatsApp";

  return (
    <article
      ref={card}
      id={`orcamento-${q.id}`}
      tabIndex={-1}
      aria-labelledby={`orcamento-${q.id}-nome`}
      className={cn("scroll-mt-24 rounded-[20px] bg-card p-4 outline-none sm:p-5", highlight ? "ring-2 ring-ink" : "ring-1 ring-line")}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <h3 id={`orcamento-${q.id}-nome`} className="min-w-0 text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">
          {q.customerName}
        </h3>
        <TagPill size="sm" muted={q.status !== "NEW" && q.status !== "ACCEPTED"}>
          {QUOTE_STATUS_STORE[q.status]}
        </TagPill>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] text-fg-2">
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5" aria-hidden /> {ago(q.createdAt, now, tz)}
        </span>
        <span>{phone}</span>
      </p>

      <p className="mt-3 whitespace-pre-line text-[15.5px] leading-relaxed text-ink [overflow-wrap:anywhere]">{q.text}</p>
      {q.wishDate && (
        <p className="mt-2 flex items-start gap-1.5 text-[14px] leading-snug text-fg [overflow-wrap:anywhere]">
          <CalendarDays className="mt-px size-4 shrink-0 text-fg-2" aria-hidden />
          <span className="min-w-0">Para quando: {q.wishDate}</span>
        </p>
      )}
      {q.photos.length > 0 && (
        <div className="mt-3">
          <QuotePhotos quoteId={q.id} photos={q.photos} />
        </div>
      )}

      {q.answeredAt && (
        <div className="mt-4 rounded-[16px] bg-sunken px-4 py-3 text-[14px] leading-snug text-fg [overflow-wrap:anywhere]">
          <p className="text-[13px] font-medium text-fg-2">Sua resposta</p>
          <p className="mt-0.5 text-[18px] font-bold tracking-[-0.02em] text-ink tabular-nums">{quotePriceText(q)}</p>
          {q.term && <p className="mt-1">Prazo: {q.term}</p>}
          {q.answer && <p className="mt-1 whitespace-pre-line">{q.answer}</p>}
        </div>
      )}
      {q.status === "REFUSED" && q.reason && <p className="mt-3 text-[14px] leading-snug text-fg-2 [overflow-wrap:anywhere]">Motivo: {q.reason}</p>}

      {open && mode === "answer" ? (
        <AnswerForm {...form} />
      ) : open && mode === "refuse" ? (
        <RefuseForm {...form} />
      ) : (
        <>
          {q.status === "ANSWERED" && <p className="mt-4 text-[13.5px] leading-snug text-fg-2">Quem não ligou os avisos do app só fica sabendo se você chamar.</p>}
          <div className={cn("flex flex-wrap gap-2", q.status === "ANSWERED" ? "mt-2" : "mt-4")}>
            {q.status === "NEW" && (
              <button type="button" onClick={() => choose("answer")} className={cn(main, "max-sm:w-full")}>
                Responder
              </button>
            )}
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={q.status === "ANSWERED" || q.status === "ACCEPTED" ? cn(main, "max-sm:w-full") : line}>
                <WhatsAppIcon className="text-[#25D366]" /> {chat}
              </a>
            )}
            {q.status === "ANSWERED" && (
              <button type="button" onClick={() => choose("answer")} className={line}>
                Corrigir resposta
              </button>
            )}
            <a href={`tel:${q.customerPhone}`} className={line}>
              <Phone aria-hidden /> Ligar
            </a>
            {open && (
              <button type="button" onClick={() => choose("refuse")} className={cn(QUOTE_BUTTON, "text-coral hover:bg-coral-soft")}>
                Recusar
              </button>
            )}
            {!open && canDelete && mode !== "delete" && (
              <button type="button" onClick={() => choose("delete")} className={cn(QUOTE_BUTTON, "text-fg-2 hover:bg-coral-soft hover:text-coral")}>
                <Trash2 aria-hidden /> Apagar
              </button>
            )}
          </div>
        </>
      )}

      {!open && canDelete && mode === "delete" && (
        <div role="alertdialog" aria-labelledby={`apagar-${q.id}`} aria-describedby={`apagar-${q.id}-nota`} className="mt-4 rounded-[16px] p-4 ring-[1.5px] ring-coral/40">
          <p id={`apagar-${q.id}`} className="text-[15.5px] font-semibold text-ink">
            Apagar este orçamento de vez?
          </p>
          <p id={`apagar-${q.id}-nota`} className="mt-1 text-[13.5px] leading-snug text-fg-2">
            Ele some do painel com as fotos, e o cliente também deixa de ver. Não dá para desfazer.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              autoFocus
              disabled={deleting}
              onClick={async () => {
                setDeleting(true);
                const r = await runAction(() => deleteQuoteAction({ quoteId: q.id }));
                // deu certo: o cartão sai com a lista nova
                if (!r?.ok) setMode(null);
                setDeleting(false);
              }}
              className={cn(QUOTE_BUTTON, "bg-coral text-white hover:opacity-90")}
            >
              Apagar de vez
            </button>
            <button type="button" disabled={deleting} onClick={form.onClose} className={cn(QUOTE_BUTTON, "text-fg-2 hover:bg-hover")}>
              Voltar
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
