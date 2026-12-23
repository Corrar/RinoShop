"use client";

import { useTransition } from "react";
import { acceptReferralAction } from "@/app/(site)/indica/actions";
import { runAction } from "@/lib/safe-action";

export function AcceptReferral({ code }: { code: string }) {
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => start(async () => void (await runAction(() => acceptReferralAction(code))))}
      className="h-12 w-full rounded-full bg-coral px-5 text-[15px] font-semibold text-white transition-[filter] hover:brightness-95 disabled:opacity-60"
    >
      {busy ? "Um instante…" : "Pegar meu desconto"}
    </button>
  );
}
