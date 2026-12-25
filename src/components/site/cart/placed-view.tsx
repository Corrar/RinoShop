"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { opensWhatsAppApp, whatsappAppLink } from "@/lib/order-whatsapp";
import { Check } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { track } from "@/components/site/track";
import { SheetHeader } from "@/components/site/store/sheet";
import { AccountInvite } from "@/components/site/account-invite";
import { useStorePage } from "./cart-context";
import { orderNumber } from "@/lib/constants";
import { cn } from "@/lib/utils";

/* Tela de "pedido enviado" e a chave de idempotência de cada envio */

export type Placed = {
  number: number;
  href: string;
  whatsapp: string | null;
  /** o pedido que chegou não é o da sacola atual (reenvio depois de a rede cair, com a sacola mudada) */
  notice?: string;
  /** pedido agendado: "amanhã, às 18:30" */
  scheduledWhen?: string;
  /** abre o WhatsApp da loja sozinho assim que a tela aparece (o toque em "Enviar pedido pelo WhatsApp") */
  autoOpen?: boolean;
  /** pedido feito sem conta: convida a criar uma e guardar este pedido */
  guest?: { id: string; token: string } | null;
};

/**
 * Chave do envio guardada na aba (sessionStorage), por loja: se a resposta do pedido se
 * perder (rede, sacola fechada no meio), o próximo toque reenvia a mesma chave e o
 * servidor devolve o pedido já criado, em vez de criar outro ou recusar o cupom.
 */
const pendingName = (storeId: string) => `vitraa:order-key:${storeId}`;
export function pendingKey(storeId: string): string {
  try {
    return sessionStorage.getItem(pendingName(storeId)) ?? "";
  } catch {
    return "";
  }
}
export function setPendingKey(storeId: string, key: string | null) {
  try {
    if (key) sessionStorage.setItem(pendingName(storeId), key);
    else sessionStorage.removeItem(pendingName(storeId));
  } catch {
    /* aba sem storage: fica só na memória */
  }
}

export function newKey() {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }
}

export function PlacedView({ titleId, placed }: { titleId: string; placed: Placed }) {
  const { store, closeCart } = useStorePage();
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
      <SheetHeader title="Pedido enviado!" titleId={titleId} eyebrow={store.name} onClose={closeCart} />
      {/* tela baixa: rola dentro da folha em vez de cortar os botões */}
      <div className="no-scrollbar grid min-h-0 justify-items-center gap-2 overflow-y-auto overscroll-contain px-5 pb-6 pt-6 sm:px-6 sm:pb-8 sm:pt-8 text-center">
        <span className="pop-in mb-2 grid size-16 sm:size-20 place-items-center rounded-full bg-mint text-white">
          <Check className="size-9 sm:size-10" strokeWidth={2.6} />
        </span>
        <p className="text-[12.5px] sm:text-[13px] font-semibold uppercase tracking-[.08em] text-fg-3">Pedido {orderNumber(placed.number)}</p>
        <p className="text-[18px] sm:text-[21px] font-semibold tracking-[-0.02em] text-ink">A {store.name} já recebeu</p>
        {placed.notice && (
          <p role="status" className="max-w-[360px] rounded-[14px] bg-[#FFF4DB] p-3 sm:p-3.5 text-left text-[12.5px] sm:text-[13.5px] leading-snug text-fg">
            {placed.notice}
          </p>
        )}
        {wa && (
          <p className="max-w-[340px] rounded-[14px] bg-mint-soft p-3 text-[12.5px] sm:text-[13.5px] leading-snug text-fg">
            <b className="font-semibold text-ink">Agora toque em Enviar no WhatsApp</b> para a loja receber o pedido lá também.
            Se ele não abriu, use o botão abaixo.
          </p>
        )}
        <p className="max-w-[340px] text-[12.5px] sm:text-[13.5px] leading-relaxed text-fg-2">
          {placed.scheduledWhen
            ? `Agendado para ${placed.scheduledWhen}. A loja confirma quando abrir e você acompanha tudo aqui.`
            : store.kind === "food"
            ? "Assim que a loja aceitar, você vê aqui o tempo de preparo e quando sair para entrega ou ficar pronto."
            : store.kind === "service"
              ? "Assim que a loja aceitar, você acompanha aqui. Ela fala com você para combinar o atendimento."
              : "Assim que a loja aceitar, você vê aqui quando o pedido sair para entrega ou ficar pronto para retirar."}
        </p>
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
          <Link
            href={placed.href}
            onClick={closeCart}
            className={cn(
              "grid h-11 sm:h-12 place-items-center rounded-full text-[14.5px] sm:text-[15px] font-semibold transition-[filter,background-color]",
              wa ? "bg-card text-ink shadow-float hover:bg-hover" : "bg-ink text-on-ink hover:brightness-110",
            )}
          >
            Acompanhar pedido
          </Link>
          <p className="mt-1 text-[12px] sm:text-[12.5px] text-fg-3">O link do pedido também fica salvo em Meus pedidos.</p>
        </div>
        {/* secundário: o que a pessoa precisa fazer agora são os botões de cima */}
        {placed.guest && <AccountInvite orderId={placed.guest.id} token={placed.guest.token} loggedIn={false} onNavigate={closeCart} className="mt-4 w-full max-w-[360px]" />}
      </div>
    </>
  );
}
