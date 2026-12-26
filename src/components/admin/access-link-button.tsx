"use client";

import { useRef, useState, useTransition } from "react";
import { KeyRound, Loader2, X } from "lucide-react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { failureMessage } from "@/lib/safe-action";
import { InviteCard } from "./invite-card";
import type { Invite, InviteState } from "./invite-types";
import { useModal } from "@/components/ui/use-modal";
import { useBackToClose } from "@/components/ui/use-back-to-close";

/** Gera um link de acesso (troca de senha) e mostra para copiar/enviar no WhatsApp */
export function AccessLinkButton({
  userId,
  action,
  variant = "ghost",
  size = "sm",
  label = "Link de acesso",
}: {
  userId: string;
  action: (userId: string) => Promise<InviteState>;
  variant?: ButtonVariant;
  size?: ButtonSize;
  label?: string;
}) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      try {
        const r = await action(userId);
        if (r?.ok && r.invite) setInvite(r.invite);
        else toast(r?.message ?? "Não foi possível gerar o link.", "error");
      } catch (e) {
        toast(failureMessage(e), "error");
      }
    });

  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={run} disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
        {label}
      </Button>
      {invite && <AccessLinkDialog invite={invite} onClose={() => setInvite(null)} />}
    </>
  );
}

function AccessLinkDialog({ invite, onClose }: { invite: Invite; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useModal(box, onClose);
  useBackToClose(true, onClose);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/35 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={onClose}>
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Link de acesso"
        onClick={(e) => e.stopPropagation()}
        // a tabela de onde ela abre não quebra linha, e a janela herdaria isso
        className="grid w-full max-w-[520px] grid-cols-[minmax(0,1fr)] gap-3 whitespace-normal rounded-t-[26px] bg-bg p-5 text-left shadow-2xl outline-none sm:rounded-[26px]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">{invite.name}</h2>
            <p className="text-[13px] text-fg-2">Os links anteriores deste usuário deixaram de valer.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-fg-2 hover:bg-raised">
            <X className="size-4" />
          </button>
        </div>
        <InviteCard invite={invite} />
      </div>
    </div>
  );
}
