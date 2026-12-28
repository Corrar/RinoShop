"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { CalendarDays, Check, CircleAlert, Clock, Phone, Search, Store as StoreIcon, X } from "lucide-react";
import { amIWatchingQuote, cancelMyQuote, decideMyQuote, unwatchMyQuote, watchMyQuote, type QuoteActionResult } from "@/app/(site)/orcamento/[id]/actions";
import { StoreLogo } from "@/components/brand/store-visuals";
import { QuotePhotos } from "@/components/quote/quote-photos";
import { WhatsAppIcon } from "@/components/site/icons";
import { PushToggle, type PushActions } from "@/components/site/push-toggle";
import { date } from "@/lib/format";
import { isOpenQuote, QUOTE_STATUS_LABEL, quoteAcceptedMessage, quotePriceText, quoteRequestMessage, type QuoteSnapshot, type QuoteStatus } from "@/lib/quote";
import { runAction } from "@/lib/safe-action";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";
import { cn, onlyDigits, whatsappLink } from "@/lib/utils";
import { useSaveOnChange } from "@/components/pwa/offline-copy";
import { newest, readQuote, startLive } from "./quote-live";

/* Acompanhamento do orçamento: situação, resposta da loja e a decisão do cliente.
   Enquanto pode mudar, consulta /api/orcamento/[id] de tempos em tempos. */

export type QuoteView = {
  id: string;
  text: string;
  wishDate: string;
  customerName: string;
  createdAt: string;
  photos: { id: string }[];
  /** pedido com conta: fica em Pedidos na conta, e não no aparelho */
  hasAccount: boolean;
  store: {
    name: string;
    logoUrl: string | null;
    brandColor: string;
    /** null = a página da loja não abre agora */
    href: string | null;
    whatsapp: string | null;
    phone: string | null;
    /** a loja saiu do Vitraa */
    gone: boolean;
    /** fuso da cidade da loja */
    tz?: StoreZone;
  };
};

const QUOTE_PUSH: PushActions = { watching: amIWatchingQuote, watch: watchMyQuote, unwatch: unwatchMyQuote, offText: "Avisos deste orçamento desligados." };

const LOOK: Record<QuoteStatus, { icon: typeof Clock; tone: string }> = {
  NEW: { icon: Clock, tone: "bg-sunken text-ink" },
  ANSWERED: { icon: Check, tone: "bg-mint-soft text-mint" },
  ACCEPTED: { icon: Check, tone: "bg-mint-soft text-mint" },
  DECLINED: { icon: X, tone: "bg-sunken text-fg-2" },
  REFUSED: { icon: X, tone: "bg-coral-soft text-coral" },
  CANCELLED: { icon: X, tone: "bg-sunken text-fg-2" },
};

function statusText(status: QuoteStatus, store: QuoteView["store"]): string {
  switch (status) {
    case "NEW":
      return store.gone ? "A loja saiu do Vitraa e não vai responder por aqui." : `${store.name} já recebeu seu pedido. O preço e o prazo aparecem aqui.`;
    case "ANSWERED":
      return store.gone ? "A loja saiu do Vitraa. Não dá mais para aceitar por aqui." : "Veja o preço e escolha se quer aceitar.";
    case "ACCEPTED":
      return store.gone ? "A loja saiu do Vitraa depois de você aceitar." : `${store.name} já sabe que você aceitou.`;
    case "DECLINED":
      return "Você não aceitou este orçamento. Se mudar de ideia, peça outro.";
    case "REFUSED":
      return "Desta vez a loja não pode atender seu pedido.";
    case "CANCELLED":
      return "Você desistiu deste pedido. Se ainda precisar, peça outro.";
  }
}

const card = "rounded-[20px] bg-card p-3.5 sm:p-5 ring-1 ring-line";
const main = "press inline-flex min-h-11 sm:min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-2 text-center text-[14.5px] sm:text-[15px] font-semibold text-on-ink disabled:opacity-60";
const soft = "press inline-flex min-h-11 sm:min-h-12 w-full items-center justify-center gap-2 rounded-full bg-sunken px-5 py-2 text-center text-[14.5px] sm:text-[15px] font-semibold text-ink hover:bg-raised disabled:opacity-60";
const pill = "hit relative press inline-flex min-h-9 sm:min-h-11 items-center gap-2 rounded-full bg-sunken px-4 text-[13px] sm:text-[13.5px] font-semibold text-ink hover:bg-raised";

export function QuoteTracker({
  quote,
  initial,
  token,
  pushKey,
  origin,
}: {
  quote: QuoteView;
  initial: QuoteSnapshot;
  token: string | null;
  pushKey: string | null;
  /** endereço do site, para o link do painel na mensagem à loja */
  origin: string;
}) {
  const { store } = quote;
  const [live, setLive] = useState<QuoteSnapshot | null>(null);
  // o servidor pode ter mandado uma versão mais nova que a última consulta
  const snap = live ? newest(live, initial) : initial;
  useSaveOnChange(snap.updatedAt);
  const [pending, start] = useTransition();
  // pergunta aberta antes de recusar ou desistir; vale só para a versão que estava na tela
  const [ask, setAsk] = useState<string | null>(null);
  const asking = ask === snap.updatedAt;
  const title = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const open = isOpenQuote(snap.status);
  const price = quotePriceText(snap);

  // resposta corrigida com a tela aberta: guarda o preço de antes para mostrar a mudança
  const [seen, setSeen] = useState<{ at: string | null; price: string; before: string | null }>({ at: snap.answeredAt, price, before: null });
  if (seen.at !== snap.answeredAt) setSeen({ at: snap.answeredAt, price, before: seen.at ? seen.price : null });
  const changed = snap.status === "ANSWERED" ? seen.before : null;

  // vindo do formulário, a página pode abrir no meio: o cabeçalho fixo cobriria a loja
  useEffect(() => {
    const id = requestAnimationFrame(() => window.scrollTo({ top: 0 }));
    return () => cancelAnimationFrame(id);
  }, []);

  const check = useCallback(async () => {
    const next = await readQuote(quote.id, token);
    if (next && next !== "gone") setLive((prev) => (prev ? newest(prev, next) : next));
  }, [quote.id, token]);

  useEffect(() => (open ? startLive(check) : undefined), [open, check]);

  const act = (run: () => Promise<QuoteActionResult>, to: QuoteStatus) =>
    start(async () => {
      // sem aviso flutuante quando dá certo: ele cobriria o botão do WhatsApp, e a situação já muda na tela
      const r = await runAction(async () => {
        const done = await run();
        return done.ok ? { ...done, message: "" } : done;
      });
      setAsk(null);
      // recusado (preço mudou, loja respondeu antes) ou sem resposta: mostra a situação de agora
      if (!r?.ok) return check();
      // mantém o updatedAt antigo: a versão do servidor, mais nova, entra por cima
      setLive({ ...snap, status: to });
      title.current?.focus();
    });
  const closeAsk = () => {
    setAsk(null);
    opener.current?.focus();
  };

  const about = { id: quote.id, storeName: store.name, customerName: quote.customerName, text: quote.text, wishDate: quote.wishDate, photos: quote.photos.length, origin };
  const waText =
    snap.status === "NEW"
      ? quoteRequestMessage(about)
      : snap.status === "ACCEPTED"
        ? quoteAcceptedMessage({ ...about, price, term: snap.term })
        : `Oi! Tenho uma dúvida sobre o orçamento que pedi pelo Vitraa. Nome: ${quote.customerName}`;
  const wa = whatsappLink(store.whatsapp, waText);
  const tel = onlyDigits(store.phone);
  const { icon: Icon, tone } = LOOK[snap.status];

  const logo = <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={52} className="max-sm:!size-11" />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5">
      <header className="flex items-center gap-3">
        {store.href ? (
          <Link href={store.href} className="press shrink-0" aria-label={`Abrir a loja ${store.name}`}>
            {logo}
          </Link>
        ) : (
          logo
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] sm:text-[13px] font-medium text-fg-2">Pedido de orçamento</p>
          <h1 className="truncate text-[18px] sm:text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink md:text-[26px]">{store.name}</h1>
          <p className="text-[12.5px] sm:text-[13px] text-fg-2">Enviado em {date(quote.createdAt, { day: "numeric", month: "long", timeZone: store.tz ?? DEFAULT_ZONE })}</p>
        </div>
      </header>

      <section className={card} aria-label="Situação do orçamento">
        <div className="flex items-start gap-3" aria-live="polite">
          <span className={cn("grid size-10 sm:size-11 shrink-0 place-items-center rounded-full", tone)}>
            <Icon className="size-[18px] sm:size-5" strokeWidth={2.4} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 ref={title} tabIndex={-1} className="scroll-mt-32 text-[18px] sm:text-[19px] font-semibold leading-tight tracking-[-0.01em] text-ink outline-none">
              {QUOTE_STATUS_LABEL[snap.status]}
            </h2>
            <p className="mt-1 text-[13px] sm:text-[14px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{statusText(snap.status, store)}</p>
          </div>
          {open && !store.gone && <span className="live-pulse mr-1 mt-2" role="img" aria-label="Atualizando ao vivo" title="Atualizando ao vivo" />}
        </div>

        {/* fica sempre na página: leitor de tela só anuncia mudança dentro do que já existe */}
        <div role="status">
          {changed !== null && (
            <p className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-coral-soft p-3 sm:p-3.5 text-[13px] sm:text-[14px] leading-snug text-ink">
              <CircleAlert className="mt-px size-4 sm:size-[18px] shrink-0 text-coral" />
              <span>
                <b className="font-semibold">A loja mudou a resposta.</b> {changed === price ? "Confira de novo antes de escolher." : `O preço era ${changed} e agora é ${price}.`}
              </span>
            </p>
          )}
        </div>

        {snap.status === "ACCEPTED" && !store.gone && (
          <div className="mt-4 sm:mt-5 rounded-[16px] bg-mint-soft p-3 sm:p-4">
            <h3 className="text-[15px] sm:text-[17px] font-semibold text-ink">Combine com a loja</h3>
            <p className="mt-1 text-[13px] sm:text-[14px] leading-snug text-fg-2">
              {wa || tel ? "Falta acertar o dia e o pagamento, direto com a loja." : "A loja tem seu WhatsApp e chama você para acertar o dia e o pagamento."}
            </p>
            {wa ? (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(main, "mt-3.5")}>
                <WhatsAppIcon className="size-[18px] sm:size-5 text-[#25D366]" /> Combinar no WhatsApp
              </a>
            ) : (
              tel && (
                <a href={`tel:${tel}`} className={cn(main, "mt-3.5")}>
                  <Phone className="size-4 sm:size-[18px]" /> Ligar para a loja
                </a>
              )
            )}
          </div>
        )}

        {(snap.status === "ANSWERED" || snap.status === "ACCEPTED" || snap.status === "DECLINED") && <Answer snap={snap} price={price} big={snap.status !== "DECLINED"} />}
        {snap.status === "REFUSED" && snap.reason && <Quoted label="Motivo" text={snap.reason} />}

        {snap.status === "ANSWERED" && !store.gone && snap.answeredAt && (
          <>
            <p className="mt-4 text-[12.5px] sm:text-[13.5px] leading-snug text-fg-2">O pagamento é combinado direto com a loja.</p>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              <button type="button" disabled={pending} onClick={() => act(() => decideMyQuote(quote.id, token, "ACCEPTED", snap.answeredAt!), "ACCEPTED")} className={main}>
                Aceitar orçamento
              </button>
              <button ref={opener} type="button" disabled={pending} aria-expanded={asking} onClick={() => setAsk(asking ? null : snap.updatedAt)} className={soft}>
                Recusar
              </button>
            </div>
            {asking && (
              <Confirm
                question="Recusar este orçamento? Depois não dá para voltar atrás."
                yes="Sim, recusar"
                pending={pending}
                onYes={() => act(() => decideMyQuote(quote.id, token, "DECLINED", snap.answeredAt!), "DECLINED")}
                onNo={closeAsk}
              />
            )}
          </>
        )}

        {open && !store.gone && (
          <div className="mt-4 sm:mt-5 flex flex-wrap gap-2 border-t border-line pt-3.5 sm:pt-4">
            {snap.status === "NEW" && pushKey && <PushToggle id={quote.id} token={token} pushKey={pushKey} actions={QUOTE_PUSH} tall />}
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className={pill}>
                <WhatsAppIcon className="size-4 text-[#25D366]" /> {snap.status === "NEW" ? "Mandar também no WhatsApp" : "Tirar dúvida no WhatsApp"}
              </a>
            )}
            {tel && (
              <a href={`tel:${tel}`} className={pill}>
                <Phone className="size-4" /> Ligar
              </a>
            )}
          </div>
        )}

        {snap.status === "NEW" && (
          <>
            <button
              ref={opener}
              type="button"
              disabled={pending}
              aria-expanded={asking}
              onClick={() => setAsk(asking ? null : snap.updatedAt)}
              className="hit relative press -mb-2 mt-2 inline-flex min-h-9 sm:min-h-11 items-center rounded-full px-4 text-[13px] sm:text-[14px] font-semibold text-coral hover:bg-coral-soft disabled:opacity-60"
            >
              Desistir do pedido
            </button>
            {asking && (
              <Confirm question="Desistir deste pedido de orçamento?" yes="Sim, desistir" pending={pending} onYes={() => act(() => cancelMyQuote(quote.id, token), "CANCELLED")} onNo={closeAsk} />
            )}
          </>
        )}

        {(!open || store.gone) && snap.status !== "ACCEPTED" && <NextStep status={snap.status} href={store.href} />}
      </section>

      <section className={card}>
        <h2 className="text-[15px] sm:text-[16px] font-semibold text-ink">O que você pediu</h2>
        <p className="mt-2 whitespace-pre-line text-[14px] sm:text-[15px] leading-relaxed text-fg [overflow-wrap:anywhere]">{quote.text}</p>
        {quote.wishDate && (
          <p className="mt-3 flex items-start gap-2 text-[13px] sm:text-[14px] text-fg">
            <CalendarDays className="mt-0.5 size-4 shrink-0 text-fg-3" />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="text-fg-2">Para quando:</span> {quote.wishDate}
            </span>
          </p>
        )}
        {quote.photos.length > 0 && (
          <div className="mt-4">
            <QuotePhotos quoteId={quote.id} token={token} photos={quote.photos} />
          </div>
        )}
      </section>

      <p className="px-2 text-center text-[12.5px] sm:text-[13px] leading-snug text-fg-2">
        {quote.hasAccount ? "Este orçamento também fica em Pedidos, na sua conta." : "Guarde este link: é por ele que você acompanha o orçamento. Ele também fica em Pedidos, no aparelho em que você pediu."}
      </p>
    </div>
  );
}

/** Preço, prazo e recado da loja */
function Answer({ snap, price, big }: { snap: QuoteSnapshot; price: string; big: boolean }) {
  return (
    <>
      <dl className="mt-4 grid gap-3">
        <div>
          <dt className="text-[12.5px] sm:text-[13px] text-fg-2">Preço</dt>
          <dd className={cn("font-bold tabular-nums leading-tight tracking-[-0.03em] text-ink", big ? "text-[24px] sm:text-[30px]" : "text-[18px] sm:text-[20px]")}>{price}</dd>
        </div>
        {snap.term && (
          <div>
            <dt className="text-[12.5px] sm:text-[13px] text-fg-2">Prazo</dt>
            <dd className="text-[15px] sm:text-[16px] font-medium text-ink [overflow-wrap:anywhere]">{snap.term}</dd>
          </div>
        )}
      </dl>
      {snap.answer && <Quoted label="Recado da loja" text={snap.answer} />}
    </>
  );
}

function Quoted({ label, text }: { label: string; text: string }) {
  return (
    <div className="mt-4 rounded-[14px] bg-sunken p-3 sm:p-3.5">
      <p className="text-[12.5px] sm:text-[13px] text-fg-2">{label}</p>
      <p className="mt-0.5 whitespace-pre-line text-[14px] sm:text-[15px] leading-snug text-ink [overflow-wrap:anywhere]">{text}</p>
    </div>
  );
}

function Confirm({ question, yes, pending, onYes, onNo }: { question: string; yes: string; pending: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div role="group" aria-label={question} className="mt-3 rounded-[16px] bg-sunken/70 p-3 sm:p-4">
      <p className="text-[14px] sm:text-[14.5px] font-medium leading-snug text-ink">{question}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={onYes} className="hit relative press inline-flex min-h-9 sm:min-h-11 items-center rounded-full bg-card px-4 text-[13px] sm:text-[14px] font-semibold text-coral ring-1 ring-line-2 disabled:opacity-60">
          {yes}
        </button>
        <button type="button" disabled={pending} onClick={onNo} className="hit relative press inline-flex min-h-9 sm:min-h-11 items-center rounded-full px-4 text-[13px] sm:text-[14px] font-semibold text-ink disabled:opacity-60">
          Voltar
        </button>
      </div>
    </div>
  );
}

/** Orçamento encerrado sem acordo: o caminho seguinte */
function NextStep({ status, href }: { status: QuoteStatus; href: string | null }): ReactNode {
  const other = (
    <Link href="/buscar" className={status === "REFUSED" || !href ? main : soft}>
      <Search className="size-4 sm:size-[18px]" /> Procurar outra loja
    </Link>
  );
  if (status === "REFUSED" || !href) return <div className="mt-4 sm:mt-5 grid">{other}</div>;
  return (
    <div className="mt-4 sm:mt-5 grid gap-2.5 sm:grid-cols-2">
      <Link href={href} className={main}>
        <StoreIcon className="size-4 sm:size-[18px]" /> Ver a loja
      </Link>
      {other}
    </div>
  );
}
