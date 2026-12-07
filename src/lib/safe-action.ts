"use client";

import { unstable_rethrow } from "next/navigation";
import { toast } from "@/components/ui/toast";

/** Texto amigável para uma falha inesperada (rede, servidor fora, erro interno). */
export function failureMessage(e: unknown) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "Sem internet — nada foi salvo. Confira sua conexão e tente de novo.";
  }
  const digest = typeof e === "object" && e && "digest" in e ? String((e as { digest?: unknown }).digest ?? "") : "";
  return `Não foi possível concluir agora. Tente de novo em instantes.${digest ? ` (código ${digest.slice(0, 12)})` : ""}`;
}

type Result = { ok: boolean; message?: string } | null | undefined;

/**
 * Envolve uma server action de formulário (useActionState) para que QUALQUER falha
 * inesperada vire mensagem no formulário — sem tela de erro e sem perder o que foi
 * digitado. Redirecionamentos e notFound continuam funcionando (unstable_rethrow).
 */
export function safeAction<S extends Result, P>(action: (prev: S, payload: P) => Promise<S>) {
  return async (prev: S, payload: P): Promise<S> => {
    try {
      return await action(prev, payload);
    } catch (e) {
      unstable_rethrow(e);
      console.error(e);
      return { ...(prev ?? {}), ok: false, message: failureMessage(e), errors: undefined } as unknown as S;
    }
  };
}

/**
 * Executa uma server action disparada por botão (pausar, excluir, favoritar…). Falhas
 * e respostas { ok: false } aparecem num aviso; retorna o resultado ou null.
 */
export async function runAction<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    const r = await fn();
    const res = r as Result;
    if (res && typeof res === "object" && res.message) {
      if (res.ok === false) toast.error(res.message);
      else if (res.ok === true) toast.success(res.message);
    }
    return r;
  } catch (e) {
    unstable_rethrow(e);
    console.error(e);
    toast.error(failureMessage(e));
    return null;
  }
}
