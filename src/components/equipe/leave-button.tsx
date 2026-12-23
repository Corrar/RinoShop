"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { leaveTeamAction } from "@/app/equipe/actions";
import { runAction } from "@/lib/safe-action";

/** "Sair desta equipe", com confirmação */
export function LeaveButton({ slug }: { slug: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, start] = useTransition();
  if (!asking)
    return (
      <button type="button" onClick={() => setAsking(true)} className="mx-auto mt-8 block h-11 rounded-full px-4 text-[13.5px] font-semibold text-fg-3 transition-colors hover:bg-hover hover:text-ink">
        Sair desta equipe
      </button>
    );
  return (
    <div role="alertdialog" aria-label="Sair desta equipe" className="mx-auto mt-8 max-w-[420px] rounded-[24px] bg-card p-5 text-center shadow-float">
      <p className="text-[15.5px] font-semibold text-ink">Sair da equipe?</p>
      <p className="mt-1 text-[13.5px] leading-snug text-fg-2">Você deixa de ver os pedidos. Para voltar, a loja precisa mandar outro convite.</p>
      <div className="mt-4 flex justify-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const r = await runAction(() => leaveTeamAction(slug));
              if (r?.ok) router.replace("/equipe");
            })
          }
          className="h-11 rounded-full bg-coral px-5 text-[14px] font-semibold text-white disabled:opacity-60"
        >
          Sair da equipe
        </button>
        <button type="button" onClick={() => setAsking(false)} className="h-11 rounded-full px-4 text-[14px] font-semibold text-fg-2 hover:bg-hover">
          Voltar
        </button>
      </div>
    </div>
  );
}
