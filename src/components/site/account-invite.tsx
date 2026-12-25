"use client";

import Link from "next/link";
import { ChevronRight, UserRound } from "lucide-react";
import { saveHref, signupToSaveHref } from "@/app/(site)/pedido/[id]/guardar/links";
import { cn } from "@/lib/utils";

/**
 * Pedido feito sem conta: convite discreto para guardar numa conta (tela do pedido enviado e
 * acompanhamento). Quem já entrou vai direto à confirmação, por link comum (<a>), sem
 * pré-carregamento: o destino depende do login.
 */
export function AccountInvite({
  orderId,
  token,
  loggedIn,
  onNavigate,
  className,
}: {
  orderId: string;
  token: string | null;
  loggedIn: boolean;
  onNavigate?: () => void;
  className?: string;
}) {
  const box = cn("press flex items-start gap-3 rounded-[14px] bg-sunken p-3 sm:p-3.5 text-left transition-colors hover:bg-raised", className);
  const body = (
    <>
      <UserRound className="mt-0.5 size-[18px] sm:size-5 shrink-0 text-fg-2" aria-hidden />
      <span className="min-w-0 flex-1 text-[12.5px] sm:text-[13.5px] leading-snug text-fg-2">
        <b className="block font-semibold text-ink">Guarde este pedido na sua conta</b>
        {loggedIn ? "Ele aparece em Meus pedidos, em qualquer aparelho." : "Veja seus pedidos em qualquer aparelho, peça de novo com facilidade e salve suas lojas favoritas."}
        <span className="mt-1.5 flex items-center gap-0.5 font-semibold text-ink underline underline-offset-4">
          {loggedIn ? "Guardar" : "Criar conta grátis"} <ChevronRight className="size-4" aria-hidden />
        </span>
      </span>
    </>
  );
  if (loggedIn)
    return (
      <a href={saveHref(orderId, token)} className={box}>
        {body}
      </a>
    );
  return (
    <Link href={signupToSaveHref(orderId, token)} prefetch={false} onClick={onNavigate} className={box}>
      {body}
    </Link>
  );
}
