"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { opensWhatsAppApp, whatsappAppLink } from "@/lib/order-whatsapp";

export type SentEnrollment = {
  href: string;
  /** link pronto com o resumo (null = escola sem WhatsApp) */
  whatsapp: string | null;
  /** NEW, WAITLIST… como o servidor gravou */
  status: string;
  /** experimentais: quantas foram escolhidas e quando ("Ter e qui, 19:00"). `asked`: a escola é que vai marcar */
  trial?: { count: number; when: string; asked: boolean };
};

/** "Pedido enviado!", dentro da folha */
export function EnrollSent({ sent, storeName, onNavigate, onWhatsApp }: { sent: SentEnrollment; storeName: string; onNavigate: () => void; onWhatsApp: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const t = sent.trial;
  const confirmed = Boolean(t) && sent.status === "CONFIRMED" && !t?.asked;
  const many = (t?.count ?? 1) > 1;
  const [tried, setTried] = useState(false);
  // o botão de enviar sumiu: leva o foco (e o leitor de tela) para a confirmação
  useEffect(() => box.current?.focus({ preventScroll: true }), []);

  return (
    <div ref={box} tabIndex={-1} className="no-scrollbar grid min-h-0 justify-items-center gap-2 overflow-y-auto overscroll-contain px-5 pb-6 pt-6 text-center outline-none sm:pb-8 sm:pt-8">
      <span className="pop-in mb-2 grid size-16 place-items-center rounded-full bg-mint text-white" aria-hidden>
        <Check className="size-9" strokeWidth={2.6} />
      </span>
      <p role="status" className="text-[18px] font-semibold tracking-[-0.02em] text-ink [overflow-wrap:anywhere] sm:text-[20px]">
        {confirmed ? (many ? `${t?.count} aulas confirmadas` : "Aula confirmada") : sent.status === "WAITLIST" ? "Você está na lista de espera" : `${storeName} já recebeu`}
      </p>
      {t && <p className="max-w-full rounded-[18px] bg-sunken px-4 py-1.5 text-[14px] font-semibold leading-snug tabular-nums text-ink">{t.when}</p>}
      <p className="max-w-[340px] text-[13px] leading-relaxed text-fg-2 sm:text-[14px]">
        {confirmed
          ? `É só aparecer. Para trocar ou desmarcar, toque em ${many ? "Ver minhas aulas" : "Ver minha aula"}.`
          : t?.asked
            ? "A escola vai marcar nos horários que você disse. A resposta aparece em Acompanhar."
            : `${sent.status === "WAITLIST" ? "Se abrir uma vaga, a escola chama você." : `A escola vai confirmar ${t ? (many ? "as aulas" : "a aula") : "a matrícula"}.`} A resposta aparece em Acompanhar.`}
      </p>
      <div className="mt-4 grid w-full max-w-[360px] gap-2">
        <Link href={sent.href} onClick={onNavigate} className="grid h-12 place-items-center rounded-full bg-ink text-[15px] font-semibold text-on-ink transition-[filter] hover:brightness-110">
          {confirmed ? (many ? "Ver minhas aulas" : "Ver minha aula") : "Acompanhar"}
        </Link>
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
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-sunken px-3 py-2 text-[14.5px] font-semibold text-ink transition-colors hover:bg-raised"
          >
            <WhatsAppIcon className="size-[18px] shrink-0" /> Avisar no WhatsApp
          </a>
        )}
        {tried && <p className="text-[12.5px] text-fg-2 sm:text-[13px]">Não abriu? Toque de novo.</p>}
      </div>
    </div>
  );
}
