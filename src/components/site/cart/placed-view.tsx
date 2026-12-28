"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { opensWhatsAppApp, whatsappAppLink } from "@/lib/order-whatsapp";
import { Check, Info } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { track } from "@/components/site/track";
import { SheetHeader } from "@/components/site/store/sheet";
import { AccountInvite } from "@/components/site/account-invite";
import { PushInvite, usePush } from "@/components/site/push-toggle";
import { orderPushKey } from "@/app/(site)/pedido/[id]/actions";
import { ORDER_PUSH } from "@/app/(site)/pedido/[id]/push-actions";
import { useStorePage } from "./cart-context";
import type { PlacedBooking } from "./booking-texts";
import { placedOutcome, type PlacedOutcome } from "./placed-outcome";
import { orderNumber } from "@/lib/constants";
import { cn } from "@/lib/utils";

/* Tela de "pedido enviado" */

export { newKey } from "./order-key";

export type Placed = {
  number: number;
  href: string;
  whatsapp: string | null;
  /** o que o servidor respondeu (vazio = pedido novo, enviado agora) */
  outcome?: PlacedOutcome;
  /** pedido agendado: "amanhã, às 18:30" */
  scheduledWhen?: string;
  /** serviço com hora marcada: até quando muda e o que os avisos lembram */
  booked?: PlacedBooking;
  /** abre o WhatsApp da loja sozinho assim que a tela aparece (o toque em "Enviar pedido pelo WhatsApp") */
  autoOpen?: boolean;
  /** para ligar os avisos deste pedido, com ou sem conta (o servidor confere de quem ele é) */
  order?: { id: string; token: string } | null;
  /** pedido feito sem conta: convida a criar uma e guardar este pedido */
  guest?: { id: string; token: string } | null;
};

/** onBack: volta para a sacola, quando o pedido anterior já acabou e nada foi enviado agora */
export function PlacedView({ titleId, placed, onBack }: { titleId: string; placed: Placed; onBack?: () => void }) {
  const { store, closeCart } = useStorePage();
  const o = placed.outcome ?? placedOutcome({ storeName: store.name, number: orderNumber(placed.number) });
  const opened = useRef(false);
  const wa = placed.whatsapp;
  // o mesmo toque que fez o pedido abre o WhatsApp da loja: no celular, o aplicativo (a tela do
  // pedido fica aqui); no computador, o WhatsApp Web em outra aba. Se o navegador barrar, o botão
  // grande abaixo faz o mesmo com um toque.
  useEffect(() => {
    if (!placed.autoOpen || !wa || opened.current) return;
    opened.current = true;
    track({ storeId: store.id, type: "WHATSAPP_CLICK", source: store.source, refId: "order-auto" });
    const app = opensWhatsAppApp(navigator.userAgent) ? whatsappAppLink(wa) : null;
    if (app) window.location.href = app;
    else window.open(wa, "_blank", "noopener,noreferrer");
  }, [placed.autoOpen, wa, store.id, store.source]);
  return (
    <>
      <SheetHeader title={o.title} titleId={titleId} eyebrow={store.name} onClose={closeCart} />
      {/* tela baixa: rola dentro da folha em vez de cortar os botões */}
      <div className="no-scrollbar grid min-h-0 justify-items-center gap-2 overflow-y-auto overscroll-contain px-5 pb-6 pt-6 sm:px-6 sm:pb-8 sm:pt-8 text-center">
        <span className={cn("pop-in mb-2 grid size-16 sm:size-20 place-items-center rounded-full", o.live ? "bg-mint text-white" : "bg-sunken text-fg-2")}>
          {o.live ? <Check className="size-9 sm:size-10" strokeWidth={2.6} /> : <Info className="size-9 sm:size-10" strokeWidth={2} />}
        </span>
        <p className="text-[12.5px] sm:text-[13px] font-semibold uppercase tracking-[.08em] text-fg-3">Pedido {orderNumber(placed.number)}</p>
        <p className="text-[18px] sm:text-[21px] font-semibold tracking-[-0.02em] text-ink">{o.lead}</p>
        {o.notice && (
          <p role="status" className="max-w-[360px] rounded-[14px] bg-amber-soft p-3 sm:p-3.5 text-left text-[12.5px] sm:text-[13.5px] leading-snug text-fg">
            {o.notice}
          </p>
        )}
        {wa && (
          <p className="max-w-[340px] rounded-[14px] bg-mint-soft p-3 text-[12.5px] sm:text-[13.5px] leading-snug text-fg">
            <b className="font-semibold text-ink">Agora toque em Enviar no WhatsApp</b> para a loja receber o pedido lá também.
            Se ele não abriu, use o botão abaixo.
          </p>
        )}
        {o.live && (
          <p className="max-w-[340px] text-balance text-[12.5px] sm:text-[13.5px] leading-relaxed text-fg-2">
            {placed.booked
              ? placed.booked.note
              : !o.waiting
              ? "Você acompanha cada etapa por aqui."
              : placed.scheduledWhen
              ? `Agendado para ${placed.scheduledWhen}. A loja confirma quando abrir e você acompanha tudo aqui.`
              : store.kind === "food"
              ? "Assim que a loja aceitar, você vê aqui o tempo de preparo e quando sair para entrega ou ficar pronto."
              : store.kind === "service"
                ? "Assim que a loja aceitar, você acompanha aqui. Ela fala com você para combinar o atendimento."
                : "Assim que a loja aceitar, você vê aqui quando o pedido sair para entrega ou ficar pronto para retirar."}
          </p>
        )}
        <div className="mt-4 sm:mt-5 grid w-full max-w-[360px] gap-2">
          {wa && (
            <a
              href={wa}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track({ storeId: store.id, type: "WHATSAPP_CLICK", source: store.source, refId: "order" })}
              className="inline-flex h-11 sm:h-12 items-center justify-center gap-2 rounded-full bg-[#0E7A3C] text-[14.5px] sm:text-[15px] font-semibold text-white transition-[filter] hover:brightness-110"
            >
              <WhatsAppIcon className="size-[18px] sm:size-5" /> Enviar no WhatsApp da loja
            </a>
          )}
          {!o.live && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="h-11 sm:h-12 rounded-full bg-ink text-[14.5px] sm:text-[15px] font-semibold text-on-ink transition-[filter] hover:brightness-110"
            >
              Voltar para a sacola
            </button>
          )}
          <Link
            href={placed.href}
            onClick={closeCart}
            className={cn(
              "grid h-11 sm:h-12 place-items-center rounded-full text-[14.5px] sm:text-[15px] font-semibold transition-[filter,background-color]",
              wa || !o.live ? "bg-card text-ink shadow-float hover:bg-hover" : "bg-ink text-on-ink hover:brightness-110",
            )}
          >
            {!o.live ? "Ver pedido" : placed.booked && !o.waiting ? "Ver meu horário" : "Acompanhar pedido"}
          </Link>
          {placed.booked && o.live && (
            <Link href="/agenda" onClick={closeCart} className="grid h-11 place-items-center rounded-full bg-sunken text-[14.5px] font-semibold text-ink transition-colors hover:bg-raised sm:h-12 sm:text-[15px]">
              Ver minha agenda
            </Link>
          )}
          {o.live && !placed.booked && <p className="mt-1 text-[12px] sm:text-[12.5px] text-fg-3">O link do pedido também fica salvo em Meus pedidos.</p>}
        </div>
        {/* secundário: o que a pessoa precisa fazer agora são os botões de cima */}
        {o.live && placed.order && <PushOffer order={placed.order} saved={!placed.guest} reminder={placed.booked?.reminder} onNavigate={closeCart} />}
        {o.live && placed.guest && <AccountInvite orderId={placed.guest.id} token={placed.guest.token} loggedIn={false} onNavigate={closeCart} className="mt-2 w-full max-w-[360px]" />}
      </div>
    </>
  );
}

function PushOffer({ order, saved, reminder, onNavigate }: { order: { id: string; token: string }; saved: boolean; reminder?: string; onNavigate: () => void }) {
  const push = usePush({ id: order.id, token: order.token, pushKey: orderPushKey, actions: ORDER_PUSH, fresh: true });
  return <PushInvite push={push} saved={saved} reminder={reminder} onNavigate={onNavigate} className="mt-4 w-full max-w-[360px]" />;
}
