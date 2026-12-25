"use client";

import type { ReactNode } from "react";
import { Phone, Store as StoreIcon } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { track } from "@/components/site/track";
import type { EventSource } from "@/lib/constants";
import { emptyStoreCopy } from "@/lib/empty-store";
import type { StoreKind } from "@/lib/verticals";

const SECOND =
  "mt-2 inline-flex h-11 w-full max-w-[360px] items-center justify-center gap-2 rounded-full bg-sunken px-4 text-[14.5px] sm:h-12 sm:gap-2.5 sm:text-[15px] font-semibold text-ink transition-[background-color,transform] hover:bg-raised active:scale-[.97]";

/** Loja sem nenhum produto: no lugar do cardápio, o convite para falar com ela (vale também com a loja fechada) */
export function EmptyStore({
  storeId,
  source,
  storeName,
  kind,
  health,
  closed,
  whatsapp,
  phone,
  quote,
}: {
  storeId: string;
  source: EventSource;
  storeName: string;
  kind: StoreKind;
  /** saúde: consulta se marca, não se orça */
  health: boolean;
  closed: boolean;
  /** links prontos dos contatos da loja (null = a loja não tem) */
  whatsapp: string | null;
  phone: string | null;
  /** botão "Pedir orçamento" (loja que recebe pelo app): vira o principal, e o contato, a segunda opção */
  quote?: ReactNode;
}) {
  const channel = whatsapp ? "whatsapp" : phone ? "phone" : null;
  const copy = emptyStoreCopy({ kind, storeName, channel, health, quote: Boolean(quote) });
  return (
    <section className="mt-6 grid justify-items-center rounded-[20px] bg-card px-4 py-6 text-center ring-1 ring-line sm:mt-8 sm:px-8 sm:py-10" aria-labelledby="empty-store-title">
      <span className="grid size-11 place-items-center sm:size-14 rounded-full bg-sunken text-ink" aria-hidden>
        <StoreIcon className="size-5 sm:size-6" strokeWidth={2} />
      </span>
      <h2 id="empty-store-title" className="mt-3 text-[16px] font-semibold sm:mt-4 sm:text-[20px] leading-tight text-ink">
        {copy.title}
      </h2>
      <p className="mt-1.5 max-w-[420px] text-[13px] sm:text-[14.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{copy.text}</p>
      {quote && <div className="mt-4 grid w-full max-w-[360px] sm:mt-5 max-sm:[&>button]:h-12 max-sm:[&>button]:text-[15px]">{quote}</div>}
      {whatsapp ? (
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track({ storeId, type: "WHATSAPP_CLICK", source })}
          className={
            quote
              ? SECOND
              : "mt-4 inline-flex h-12 w-full max-w-[360px] items-center justify-center gap-2 rounded-full bg-[#25D366] px-4 text-[15px] sm:mt-5 sm:h-14 sm:gap-2.5 sm:text-[16px] font-semibold text-[#06301A] shadow-[0_8px_18px_-8px_rgb(37_211_102/.7)] transition-[background-color,transform] hover:bg-[#1fbe5b] active:scale-[.97]"
          }
        >
          <WhatsAppIcon className="size-[18px] sm:size-[22px]" /> Chamar no WhatsApp
        </a>
      ) : phone ? (
        <a
          href={phone}
          onClick={() => track({ storeId, type: "PHONE_CLICK", source })}
          className={
            quote
              ? SECOND
              : "mt-4 inline-flex h-12 w-full max-w-[360px] items-center justify-center gap-2 rounded-full bg-ink px-4 text-[15px] sm:mt-5 sm:h-14 sm:gap-2.5 sm:text-[16px] font-semibold text-on-ink transition-transform active:scale-[.97]"
          }
        >
          <Phone className="size-[18px] sm:size-5" /> Ligar para a loja
        </a>
      ) : null}
      {(channel || quote) && closed && <p className="mt-3 text-[12.5px] text-fg-2 sm:text-[13px]">A loja está fechada agora: a resposta pode vir só quando ela abrir.</p>}
    </section>
  );
}
