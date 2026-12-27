"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/components/painel/action-state";
import { runAction } from "@/lib/safe-action";

/** Toque num botão que muda algo: espera o servidor, mostra a mensagem dele e lê a tela de novo, também quando recusa */
export function useAct() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const act = (fn: () => Promise<ActionResult>, done?: (r: ActionResult) => void) =>
    start(async () => {
      const r = await runAction(fn);
      if (!r) return;
      if (r.ok) done?.(r);
      router.refresh();
    });
  return { busy, act };
}
