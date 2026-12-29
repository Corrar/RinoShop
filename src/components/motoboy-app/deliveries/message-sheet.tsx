"use client";

import { useState } from "react";
import { ChevronRight, MessageSquareText } from "lucide-react";
import { ActSheet, MainButton } from "@/components/motoboy/sheets";
import type { Delivery } from "@/lib/staff";
import { whatsappLink } from "@/lib/utils";
import { readyMessages } from "./ready-messages";

/** Botão e janela com as mensagens prontas. Sem WhatsApp do cliente, não aparece */
export function MessageButton({ d, store }: { d: Delivery; store: string | null }) {
  const [open, setOpen] = useState(false);
  const all = readyMessages(d, store).flatMap((m) => {
    const href = whatsappLink(d.customerPhone, m.text);
    return href ? [{ ...m, href }] : [];
  });
  if (!all.length) return null;
  const close = () => setOpen(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="press mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-sunken px-4 py-2 text-[14px] font-semibold text-ink transition-colors hover:bg-raised">
        <MessageSquareText className="size-[17px]" aria-hidden /> Mensagens prontas
      </button>
      <ActSheet open={open} onClose={close} busy={false} title="Mensagens prontas" foot={<MainButton busy={false} onClick={close}>Fechar</MainButton>}>
        <p className="text-[14px] leading-snug text-fg-2">Abre o WhatsApp com o texto pronto. Você confere e envia. Use com a moto parada.</p>
        <ul className="grid gap-2">
          {all.map((m) => (
            <li key={m.key}>
              <a href={m.href} target="_blank" rel="noopener noreferrer" onClick={close} className="flex min-h-14 items-center gap-3 rounded-[16px] bg-sunken px-3.5 py-2.5 transition-colors hover:bg-raised">
                <span className="min-w-0 flex-1">
                  <b className="block text-[15px] font-semibold leading-snug text-ink">{m.label}</b>
                  <span className="block text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{m.text}</span>
                </span>
                <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      </ActSheet>
    </>
  );
}
