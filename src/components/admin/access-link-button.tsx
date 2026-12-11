"use client";

import { useEffect, useState, useTransition } from "react";
import { KeyRound, Loader2, X } from "lucide-react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { failureMessage } from "@/lib/safe-action";
import { InviteCard } from "./invite-card";
import type { Invite, InviteState } from "./invite-types";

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

  useEffect(() => {
    if (!invite) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setInvite(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [invite]);

  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={run} disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
        {label}
      </Button>
      {invite && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/35 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={() => setInvite(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Link de acesso"
            onClick={(e) => e.stopPropagation()}
            className="grid w-full max-w-[520px] gap-3 rounded-t-[26px] bg-bg p-5 text-left shadow-2xl sm:rounded-[26px]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-ink">{invite.name}</h2>
                <p className="text-[13px] text-fg-2">Os links anteriores deste usuário deixaram de valer.</p>
              </div>
              <button type="button" onClick={() => setInvite(null)} aria-label="Fechar" className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-fg-2 hover:bg-raised">
                <X className="size-4" />
              </button>
            </div>
            <InviteCard invite={invite} />
          </div>
        </div>
      )}
    </>
  );
}
