"use client";

import { useId, useState } from "react";
import { flushSync } from "react-dom";
import { ClipboardList, Navigation, Phone } from "lucide-react";
import { listItems, listMessage, LIST_MAX_ITEMS } from "@/lib/catalog-mode";
import { whatsappLink } from "@/lib/utils";
import { useStorePage } from "@/components/site/cart/cart-context";
import { WhatsAppIcon } from "@/components/site/icons";
import { track } from "@/components/site/track";

/**
 * "Produtos sob consulta" (mercado, farmácia…): no lugar do catálogo, mostra como perguntar
 * e a caixa "Mande sua lista", que abre o WhatsApp da loja com a lista já escrita.
 * Não cria pedido: é a conversa de sempre, só que mais fácil de começar.
 * `compact`: a loja já tem o cardápio pronto (menuFirst), e isto vem depois dele, só para quem não achou.
 */
export function OnRequestPanel({ maps, phone, hasOffers, compact = false }: { maps: string | null; phone: string | null; hasOffers: boolean; compact?: boolean }) {
  const { store } = useStorePage();
  const [list, setList] = useState("");
  const [open, setOpen] = useState(!compact);
  const listId = useId();
  const count = listItems(list).length;
  const ask = whatsappLink(store.whatsapp, listMessage(store.name, ""));
  const send = whatsappLink(store.whatsapp, listMessage(store.name, list));
  const ping = (refId: string) => track({ storeId: store.id, type: "WHATSAPP_CLICK", source: store.source, refId });
  // sem nenhum jeito de perguntar, o convite não leva a lugar nenhum
  if (compact && !ask && !phone) return null;

  return (
    <section className="mt-6 sm:mt-8" aria-labelledby="on-request-title">
      <div className="rounded-[20px] bg-card p-3.5 ring-1 ring-line sm:p-6">
        <div className="flex items-start gap-3 sm:gap-3.5">
          <span className="grid size-9 shrink-0 sm:size-11 place-items-center rounded-full bg-sunken text-ink" aria-hidden>
            <ClipboardList className="size-[18px] sm:size-[22px]" strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <h2 id="on-request-title" className="text-[16px] sm:text-[20px] font-semibold leading-tight text-ink">
              {compact ? "Não achou o que procura?" : "Produtos sob consulta"}
            </h2>
            <p className="mt-1 text-[13px] sm:text-[14.5px] leading-snug text-fg-2">
              {compact ? "Pergunte para a loja. Ela pode ter mais do que está aqui." : "Esta loja tem muitos itens. Pergunte se tem o que você procura ou passe lá."}
              {!compact && hasOffers && " Algumas ofertas estão logo abaixo."}
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-2 sm:mt-5 sm:flex sm:gap-2.5 sm:flex-wrap">
          {ask && (
            <a
              href={ask}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => ping("ask")}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 text-[14.5px] sm:h-12 sm:px-6 sm:text-[15px] font-semibold text-[#06301A] shadow-[0_8px_18px_-8px_rgb(37_211_102/.7)] transition-transform active:scale-[.97]"
            >
              <WhatsAppIcon className="size-[18px] sm:size-[19px]" /> Perguntar no WhatsApp
            </a>
          )}
          {!ask && phone && (
            <a
              href={phone}
              onClick={() => track({ storeId: store.id, type: "PHONE_CLICK", source: store.source })}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[14.5px] sm:h-12 sm:px-6 sm:text-[15px] font-semibold text-on-ink transition-transform active:scale-[.97]"
            >
              <Phone className="size-[17px] sm:size-[18px]" /> Ligar para a loja
            </a>
          )}
          {compact && store.whatsapp && !open && (
            <button
              type="button"
              onClick={() => {
                // o campo aparece no lugar do botão: o foco vai junto
                flushSync(() => setOpen(true));
                document.getElementById(listId)?.focus();
              }}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-sunken px-5 text-[14.5px] sm:h-12 sm:px-6 sm:text-[15px] font-semibold text-ink transition-[background-color,transform] hover:bg-raised active:scale-[.97]"
            >
              <ClipboardList className="size-[17px] sm:size-[18px]" aria-hidden /> Mandar uma lista
            </button>
          )}
          {maps && !compact && (
            <a
              href={maps}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track({ storeId: store.id, type: "MAP_CLICK", source: store.source })}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-sunken px-5 text-[14.5px] sm:h-12 sm:px-6 sm:text-[15px] font-semibold text-ink transition-[background-color,transform] hover:bg-raised active:scale-[.97]"
            >
              <Navigation className="size-[17px] sm:size-[18px]" /> Como chegar
            </a>
          )}
        </div>

        {store.whatsapp && open && (
          <div className="mt-4 border-t border-line pt-3.5 sm:mt-6 sm:pt-5">
            <label htmlFor={listId} className="text-[15px] sm:text-[16px] font-semibold text-ink">
              Mande sua lista
            </label>
            <p className="mt-0.5 text-[12.5px] sm:text-[13.5px] text-fg-2">Um item por linha ou separados por vírgula. A loja responde com o que tem e o preço.</p>
            <textarea
              id={listId}
              value={list}
              onChange={(e) => setList(e.target.value)}
              rows={4}
              maxLength={3000}
              placeholder={"2 leite integral\n1 kg de arroz\npão francês"}
              className="mt-2.5 block w-full resize-y sm:mt-3 rounded-[16px] border-[1.5px] border-transparent bg-sunken px-3.5 py-2.5 text-[16px] sm:px-4 sm:py-3 leading-snug text-ink outline-none transition-[background-color,border-color,box-shadow] placeholder:text-fg-3 focus:border-ink focus:bg-card focus:ring-4 focus:ring-ink/[.06]"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12.5px] tabular-nums text-fg-3 sm:text-[13px]" aria-live="polite">
                {count === 0 ? "Nenhum item ainda" : `${count} ${count === 1 ? "item" : "itens"}${count >= LIST_MAX_ITEMS ? " (máximo)" : ""}`}
              </p>
              {count > 0 && send ? (
                <a
                  href={send}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => ping("list")}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[14.5px] sm:h-12 sm:px-6 sm:text-[15px] font-semibold text-on-ink transition-[background-color,transform] hover:bg-ink/90 active:scale-[.97]"
                >
                  <WhatsAppIcon className="size-[17px] sm:size-[18px]" /> Enviar lista pelo WhatsApp
                </a>
              ) : (
                <span
                  aria-disabled
                  className="inline-flex h-11 cursor-not-allowed items-center justify-center gap-2 rounded-full bg-raised px-5 text-[14.5px] sm:h-12 sm:px-6 sm:text-[15px] font-semibold text-fg-2"
                >
                  <WhatsAppIcon className="size-[17px] sm:size-[18px]" /> Enviar lista pelo WhatsApp
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
