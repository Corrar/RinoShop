"use client";

import { BellOff, BellRing, Check } from "lucide-react";
import Link from "next/link";
import { PushWay, UnblockSteps, pushAskText, type OrderPush, type PushAsk } from "@/components/site/push-toggle";
import { WhatsAppIcon } from "@/components/site/icons";
import { SheetHeader } from "@/components/site/store/sheet";
import { cn } from "@/lib/utils";

const BIG = "press inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-on-ink transition-[filter] hover:brightness-110 disabled:opacity-60 sm:h-[52px]";
const PLAIN = "press inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-sunken text-[15px] font-semibold text-ink sm:h-[52px]";

/**
 * Logo depois do envio, antes de tudo: ativar os avisos do pedido. O pedido já está com a loja, então a tela pode
 * insistir sem custar a venda. Só depois dela, ao ativar ou em
 * "Continuar sem avisos", o WhatsApp da loja abre.
 */
export function AlertsStep({ titleId, number, storeName, ask, push, save, email, sample, href, whatsapp, onSkip }: {
  titleId: string;
  number: string;
  storeName: string;
  ask: PushAsk;
  push: OrderPush;
  /** pedido feito sem conta: onde guardá-lo. O app do iPhone só enxerga o que está na conta */
  save: string | null;
  /** quem não ativa recebe por e-mail */
  email: boolean;
  /** o aviso de exemplo: "Seu pedido saiu para entrega" */
  sample: string;
  href: string;
  /** falta mandar a mensagem para a loja */
  whatsapp: boolean;
  onSkip: () => void;
}) {
  const blocked = ask === "blocked";
  // no iPhone sem conta, guardar o pedido vem antes de instalar
  const saveFirst = ask === "install" ? save : null;
  const Icon = blocked ? BellOff : BellRing;
  return (
    <>
      <SheetHeader title="Pedido enviado" titleId={titleId} eyebrow={storeName} onClose={onSkip} />
      <div className="no-scrollbar grid min-h-0 justify-items-center gap-2 overflow-y-auto overscroll-contain px-5 pb-6 pt-5 text-center sm:px-6 sm:pb-8 sm:pt-7">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3 py-1.5 text-[12.5px] font-semibold text-mint-deep sm:text-[13px]">
          <Check className="size-4" strokeWidth={2.6} aria-hidden /> Pedido {number} enviado para a loja
        </p>
        <span className="pop-in mb-1 mt-4 grid size-16 place-items-center rounded-full bg-ink text-on-ink sm:size-20">
          <Icon className="size-8 sm:size-9" strokeWidth={2} aria-hidden />
        </span>
        <p className="text-[20px] font-semibold tracking-[-0.02em] text-ink sm:text-[23px]">{blocked ? "Libere os avisos do pedido" : "Ative os avisos do pedido"}</p>
        <p className="max-w-[330px] text-balance text-[13.5px] leading-snug text-fg-2 sm:text-[14.5px]">{ask === "off" ? "É por eles que você fica sabendo quando o pedido andar." : blocked ? "Eles estão bloqueados neste aparelho." : pushAskText(ask, !save)}</p>
        {ask === "install" && email && <p className="max-w-[330px] text-[13px] leading-snug text-fg-2">Sem o app, avisamos por e-mail quando ficar pronto.</p>}
        {blocked ? (
          <UnblockSteps className="mt-3 w-full max-w-[330px] rounded-[18px] bg-sunken p-4 text-[13.5px] leading-snug text-ink" />
        ) : (
          <Example text={sample} storeName={storeName} />
        )}
        <div className="mt-5 grid w-full max-w-[360px] justify-items-center gap-1">
          {saveFirst && (
            // em outra aba: a mensagem para a loja continua nesta
            <Link href={saveFirst} target="_blank" prefetch={false} className={cn(BIG, "mb-1.5")}>
              Guardar na minha conta
            </Link>
          )}
          <PushWay
            ask={ask}
            push={push}
            href={href}
            primary="Ativar avisos"
            className={saveFirst ? PLAIN : BIG}
          />
          <button type="button" onClick={onSkip} className="h-11 rounded-full px-4 text-[13.5px] font-medium text-fg-2 hover:text-ink sm:text-[14px]">
            Continuar sem avisos
          </button>
          {whatsapp && <p className="text-[12px] text-fg-3 sm:text-[12.5px]">Depois abrimos o WhatsApp da loja.</p>}
        </div>
      </div>
    </>
  );
}

/** Ligou, mas demorou a responder: o navegador só abre o WhatsApp da loja com um toque novo */
export function AlertsReady({ titleId, number, storeName, onGo }: { titleId: string; number: string; storeName: string; onGo: () => void }) {
  return (
    <>
      <SheetHeader title="Pedido enviado" titleId={titleId} eyebrow={storeName} onClose={onGo} />
      <div className="grid justify-items-center gap-2 px-5 pb-6 pt-7 text-center sm:px-6 sm:pb-8">
        <span className="pop-in mb-1 grid size-16 place-items-center rounded-full bg-mint text-white sm:size-20">
          <BellRing className="size-8 sm:size-9" strokeWidth={2} aria-hidden />
        </span>
        <p role="status" className="text-[20px] font-semibold tracking-[-0.02em] text-ink sm:text-[23px]">Avisos ligados</p>
        <p className="max-w-[330px] text-balance text-[13.5px] leading-snug text-fg-2 sm:text-[14.5px]">Falta mandar o pedido {number} no WhatsApp da loja.</p>
        <button type="button" onClick={onGo} className={cn(BIG, "mt-4 max-w-[360px]")}>
          <WhatsAppIcon className="size-5" /> Abrir o WhatsApp da loja
        </button>
      </div>
    </>
  );
}

/** Como o aviso chega no celular */
function Example({ text, storeName }: { text: string; storeName: string }) {
  return (
    <div aria-hidden className="mt-3 flex w-full max-w-[330px] items-center gap-3 rounded-[20px] bg-card p-3 text-left shadow-float ring-1 ring-line">
      <img src="/icons/icon-192.png?v=2" alt="" width={40} height={40} className="size-10 shrink-0 rounded-[11px]" />
      <span className="min-w-0 flex-1 leading-snug">
        <span className="flex items-baseline gap-2">
          <b className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">{text}</b>
          <span className="text-[11.5px] text-fg-3">agora</span>
        </span>
        <span className="block truncate text-[12.5px] text-fg-2">{storeName}</span>
      </span>
    </div>
  );
}
