"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { whatsappLink } from "@/lib/utils";
import type { Invite } from "./invite-types";
import { USUAL_LOGIN } from "./texts";

export function inviteMessage(i: Invite) {
  const first = i.name.split(" ")[0];
  const pilot = i.pilotNumber ? `\n\nE tem mais: a sua é a loja piloto nº ${i.pilotNumber} de 10, uma das primeiras empresas da Região no app.` : "";
  if (i.existingAccount)
    return `Oi, ${first}! ${i.storeName} já está no ${i.platform} 🎉${pilot}\n\nEntre na conta que você já tem, ${USUAL_LOGIN}, para montar o cardápio e receber pedidos:\n${i.url}`;
  return i.reset
    ? `Oi, ${first}! Aqui está o link para criar uma nova senha no ${i.platform}:\n${i.url}\n\nEle vale por 2 horas e só funciona uma vez.`
    : `Oi, ${first}! ${i.storeName} já está no ${i.platform} 🎉${pilot}\n\nCrie sua senha por este link e entre no painel para montar o cardápio e receber pedidos:\n${i.url}\n\nO link vale por 7 dias.`;
}

/** Link de convite/acesso com copiar e enviar no WhatsApp */
export function InviteCard({ invite, onDone }: { invite: Invite; onDone?: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* navegador sem permissão: o campo continua selecionável */
    }
  };
  const wa = whatsappLink(invite.phone, inviteMessage(invite));
  return (
    <div className="grid gap-3 rounded-[20px] bg-sunken p-4">
      <div className="grid gap-0.5">
        <b className="text-[15px] font-semibold text-ink">{invite.reset ? "Link de acesso" : invite.existingAccount ? "Loja ligada à conta" : "Convite pronto"}</b>
        <span className="text-[13px] text-fg-2">
          {invite.existingAccount
            ? `Este e-mail já tinha conta. ${invite.name.split(" ")[0]} entra ${USUAL_LOGIN}; o link abaixo só abre o login.`
            : `${invite.reset ? "Vale por 2 horas" : "Vale por 7 dias"}, uso único. Quem abrir cria a senha de ${invite.name.split(" ")[0]}: envie só para a pessoa.`}
        </span>
      </div>
      <input
        readOnly
        value={invite.url}
        onFocus={(e) => e.currentTarget.select()}
        aria-label="Link"
        className="h-11 w-full rounded-[14px] border border-line-2 bg-card px-3 font-mono text-[12.5px] text-ink"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={copy}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? "Copiado" : "Copiar link"}
        </Button>
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonClass("coral", "sm")}>
            <MessageCircle className="size-4" />
            Enviar no WhatsApp
          </a>
        )}
        {invite.storeId && !invite.reset && (
          <Link href={`/admin/lojas/${invite.storeId}`} className={buttonClass("ghost", "sm")}>
            Ver loja
          </Link>
        )}
        {onDone && (
          <Button type="button" variant="ghost" size="sm" onClick={onDone}>
            Cadastrar outra
          </Button>
        )}
      </div>
    </div>
  );
}
