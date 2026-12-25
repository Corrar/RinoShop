"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { opensWhatsAppApp, whatsappAppLink } from "@/lib/order-whatsapp";

export type SentQuote = {
  href: string;
  /** link pronto com o resumo (null = loja sem WhatsApp) */
  whatsapp: string | null;
  /** o que chegou na loja foi um envio anterior, com outro conteúdo */
  outdated: boolean;
  /** ficou ligado à conta da pessoa */
  linked: boolean;
};

/** "Pedido enviado!", dentro da folha */
export function QuoteSent({
  sent,
  storeName,
  onNavigate,
  onWhatsApp,
  onResend,
}: {
  sent: SentQuote;
  storeName: string;
  onNavigate: () => void;
  onWhatsApp: () => void;
  onResend: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [tried, setTried] = useState(false);
  // o botão de enviar sumiu: leva o foco (e o leitor de tela) para a confirmação
  useEffect(() => box.current?.focus({ preventScroll: true }), []);

  return (
    <div ref={box} tabIndex={-1} className="no-scrollbar grid min-h-0 justify-items-center gap-2 overflow-y-auto overscroll-contain px-5 pb-6 pt-6 sm:pb-8 sm:pt-8 text-center outline-none">
      <span className="pop-in mb-2 grid size-16 sm:size-20 place-items-center rounded-full bg-mint text-white" aria-hidden>
        <Check className="size-9 sm:size-10" strokeWidth={2.6} />
      </span>
      <p role="status" className="text-[18px] sm:text-[21px] font-semibold tracking-[-0.02em] text-ink [overflow-wrap:anywhere]">
        {storeName} já recebeu
      </p>
      {sent.outdated && (
        <p className="max-w-[360px] rounded-[14px] bg-sunken p-3 sm:p-3.5 text-left text-[13px] sm:text-[14px] leading-snug text-fg">
          Este pedido já tinha chegado na loja num envio anterior, sem as mudanças que você fez depois. O que você mudou continua aqui: você pode enviar como outro pedido.
        </p>
      )}
      <p className="max-w-[340px] text-[13px] sm:text-[14px] leading-relaxed text-fg-2">
        Quando a loja responder, o preço aparece em Acompanhar. O pedido também fica em Pedidos, {sent.linked ? "na sua conta" : "neste aparelho"}.
      </p>
      <div className="mt-4 grid w-full max-w-[360px] gap-2">
        <Link
          href={sent.href}
          onClick={onNavigate}
          className="grid h-11 sm:h-12 place-items-center rounded-full bg-ink text-[14.5px] sm:text-[15px] font-semibold text-on-ink transition-[filter] hover:brightness-110"
        >
          Acompanhar
        </Link>
        {sent.outdated && (
          <button type="button" onClick={onResend} className="min-h-11 sm:min-h-12 rounded-full bg-sunken px-4 py-2 text-[14.5px] sm:text-[15px] font-semibold text-ink transition-colors hover:bg-raised">
            Enviar como outro pedido
          </button>
        )}
        {sent.whatsapp && (
          <a
            href={sent.whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              onWhatsApp();
              const app = !tried && opensWhatsAppApp(navigator.userAgent) ? whatsappAppLink(sent.whatsapp) : null;
              if (!app) return;
              // no celular abre o aplicativo sem sair daqui; sem ele instalado, o segundo toque vai pelo site
              e.preventDefault();
              setTried(true);
              window.location.href = app;
            }}
            className="inline-flex min-h-11 sm:min-h-12 items-center justify-center gap-2 rounded-full bg-sunken px-3 py-2 text-[14px] sm:text-[14.5px] font-semibold text-ink transition-colors hover:bg-raised"
          >
            <WhatsAppIcon className="size-[18px] sm:size-5 shrink-0" /> Mandar também no WhatsApp
          </a>
        )}
        {tried && <p className="text-[12.5px] sm:text-[13px] text-fg-2">Não abriu? Toque de novo.</p>}
      </div>
    </div>
  );
}
