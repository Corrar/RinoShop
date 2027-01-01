"use client";

import { calledCustomer } from "@/app/painel/clientes/actions";
import { WhatsAppIcon } from "@/components/site/icons";
import { buttonClass } from "@/components/ui/button";
import { runAction } from "@/lib/safe-action";
import { whatsappLink } from "@/lib/utils";

/** Com `message`, a pessoa está para voltar: abrir a conversa já conta como chamada */
export function ChatButton({ id, phone, message }: { id: string; phone: string; message?: string }) {
  const href = whatsappLink(phone, message);
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={message ? () => void runAction(() => calledCustomer(id)) : undefined} className={buttonClass("ink", "lg", "w-full [&_svg]:size-[18px]")}>
      <WhatsAppIcon />
      {message ? "Chamar de volta" : "WhatsApp"}
    </a>
  );
}
