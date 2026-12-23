"use client";

import { useTransition } from "react";
import { acceptInviteAction } from "@/app/equipe/actions";
import { runAction } from "@/lib/safe-action";

export function JoinButton({ token }: { token: string }) {
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => start(async () => void (await runAction(() => acceptInviteAction(token))))}
      className="h-12 w-full rounded-full bg-ink px-5 text-[15px] font-semibold text-on-ink transition-opacity hover:opacity-90 disabled:opacity-60"
    >
      {busy ? "Entrando…" : "Entrar na equipe"}
    </button>
  );
}
