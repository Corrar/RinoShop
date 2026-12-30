"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useLeave } from "@/components/ui/use-leave";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { stepsBackInApp } from "@/lib/nav-history";
import { afterWindows } from "@/lib/sheet-history";

const ASK = "O que você escreveu ainda não foi salvo. Sair e perder?";

/**
 * Sair da avaliação ou do plano. É dado de saúde, então não fica rascunho no aparelho: com mudança por salvar,
 * a tela pergunta antes, no link e também no Voltar do celular. Depois de salvar, vai para a ficha.
 */
export function useEntryExit(ficha: string, { dirty, busy, saved }: { dirty: boolean; busy: boolean; saved: boolean }) {
  const router = useRouter();
  const leave = useLeave(ficha);
  const [page] = useState(() => (typeof window === "undefined" ? "" : window.location.pathname));
  const open = dirty && !saved;
  useUnsavedGuard(open, { message: ASK });
  useBackToClose(
    open,
    // um link pode já ter trocado de página: aí não há mais o que voltar
    () => {
      if (window.location.pathname === page) leave();
    },
    { busy, onStep: () => !window.confirm(ASK) },
  );
  useEffect(() => {
    if (!saved) return;
    afterWindows(() => {
      const steps = stepsBackInApp(ficha);
      if (steps) window.history.go(-steps);
      else router.replace(ficha);
    });
  }, [saved, ficha, router]);
}
