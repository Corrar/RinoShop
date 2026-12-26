"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { stepsBackInApp } from "@/lib/nav-history";

/**
 * Fechar uma tela que é uma página (X, Esc, concluir): volta para a página de onde a pessoa veio, em vez de
 * abrir outra por cima, e o Voltar seguinte não cai na tela fechada. Aberta direto pelo link, vai para `href`.
 */
export function useLeave(href: string) {
  const router = useRouter();
  return useCallback(() => {
    const steps = stepsBackInApp();
    if (!steps) router.replace(href);
    else if (steps === 1) router.back();
    else window.history.go(-steps);
  }, [router, href]);
}
