"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { track } from "@/components/site/track";
import { SheetHeader } from "@/components/site/store/sheet";
import { useStorePage } from "./cart-context";
import { orderNumber } from "@/lib/constants";

/* Tela de "pedido enviado" e a chave de idempotência de cada envio */

export type Placed = {
  number: number;
  href: string;
  whatsapp: string | null;
  /** o pedido que chegou não é o da sacola atual (reenvio depois de a rede cair, com a sacola mudada) */
  notice?: string;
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
  return (
    <>
      <SheetHeader title="Pedido enviado!" titleId={titleId} eyebrow={store.name} onClose={closeCart} />
      <div className="grid justify-items-center gap-2 px-6 pb-8 pt-8 text-center">
        <span className="pop-in mb-2 grid size-20 place-items-center rounded-full bg-mint text-white">
          <Check className="size-10" strokeWidth={2.6} />
        </span>
        <p className="text-[13px] font-semibold uppercase tracking-[.08em] text-fg-3">Pedido {orderNumber(placed.number)}</p>
        <p className="text-[21px] font-semibold tracking-[-0.02em] text-ink">A {store.name} já recebeu</p>
        {placed.notice && (
          <p role="status" className="max-w-[360px] rounded-[14px] bg-[#FFF4DB] p-3.5 text-left text-[13.5px] leading-snug text-fg">
            {placed.notice}
          </p>
        )}
        <p className="max-w-[340px] text-[13.5px] leading-relaxed text-fg-2">
          {store.kind === "food"
            ? "Assim que a loja aceitar, você vê aqui o tempo de preparo e quando sair para entrega ou ficar pronto."
            : store.kind === "service"
              ? "Assim que a loja aceitar, você acompanha aqui. Ela fala com você para combinar o atendimento."
              : "Assim que a loja aceitar, você vê aqui quando o pedido sair para entrega ou ficar pronto para retirar."}
        </p>
        <div className="mt-5 grid w-full max-w-[360px] gap-2">
          <Link
            href={placed.href}
            onClick={closeCart}
            className="grid h-12 place-items-center rounded-full bg-ink text-[15px] font-semibold text-on-ink transition-[filter] hover:brightness-110"
          >
            Acompanhar pedido
          </Link>
          {placed.whatsapp && (
            <a
              href={placed.whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track({ storeId: store.id, type: "WHATSAPP_CLICK", source: store.source, refId: "order" })}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-card text-[14.5px] font-semibold text-ink shadow-float transition-colors hover:bg-hover"
            >
              <WhatsAppIcon className="size-5 text-[#25D366]" /> Avisar a loja no WhatsApp
            </a>
          )}
          <p className="mt-1 text-[12.5px] text-fg-3">O link do pedido também fica salvo em Meus pedidos.</p>
        </div>
      </div>
    </>
  );
}
