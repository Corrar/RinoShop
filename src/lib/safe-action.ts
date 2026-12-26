"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { toast } from "@/components/ui/toast";

/**
 * A página foi aberta antes de um deploy e chamou uma ação que não existe mais no servidor
 * (o Next responde "action not found"). Só recarregar a página resolve.
 */
export function isNewVersionError(e: unknown) {
  return unstable_isUnrecognizedActionError(e) || (e instanceof Error && e.name === "UnrecognizedActionError");
}

/** Versão nova no ar: avisa e recarrega a página (o que estava na tela vem de novo do servidor). */
export function reloadForNewVersion() {
  toast("O Vitraa foi atualizado. Recarregando a página…", "info");
  window.setTimeout(() => window.location.reload(), 1200);
}

/**
 * Para a tela que explica a falha com o próprio texto ("Sem conexão…"): se foi versão nova, recarrega e devolve
 * true, porque tentar de novo daria sempre no mesmo. `reopen` é o parâmetro do endereço que abre a janela outra vez.
 */
export function reloadIfNewVersion(e: unknown, reopen?: string, value = "1"): boolean {
  console.error(e);
  if (!isNewVersionError(e)) return false;
  if (reopen) {
    const url = new URL(window.location.href);
    url.searchParams.set(reopen, value);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }
  reloadForNewVersion();
  return true;
}

/** Texto amigável para uma falha inesperada (rede, servidor fora, erro interno). */
export function failureMessage(e: unknown) {
  if (isNewVersionError(e)) return "O Vitraa foi atualizado. Recarregue a página e tente de novo.";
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
 * Nunca lança erro: dá para usar dentro de startTransition sem cair na tela de erro.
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
    reportActionFailure(e);
    return null;
  }
}

/**
 * Trata a falha de uma server action chamada à mão (fora de runAction): mostra o aviso ou,
 * se saiu versão nova, recarrega. Redirecionamentos e notFound seguem adiante.
 */
export function reportActionFailure(e: unknown) {
  unstable_rethrow(e);
  console.error(e);
  if (isNewVersionError(e)) reloadForNewVersion();
  else toast.error(failureMessage(e));
}
