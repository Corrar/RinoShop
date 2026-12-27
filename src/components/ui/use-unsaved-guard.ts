"use client";

import { useEffect } from "react";
import { cancelNavProgress } from "./nav-progress";

const MESSAGE = "Você tem alterações não salvas. Sair desta tela e perder o que mudou?";

/**
 * Com alterações não salvas, pergunta antes de sair: fechar/recarregar a aba (beforeunload)
 * e também os links do próprio app (barra de abas, menu lateral), que trocam de página sem
 * recarregar e por isso não disparam o beforeunload. O voltar do celular não pergunta: para ele, a
 * tela guarda o que foi digitado com useFormDraft.
 *
 * `samePage`: a tela mantém o que foi digitado quando só muda a parte depois do "?" (ex.: Minha
 * loja, com um assunto por vez); nesse caso o link para o mesmo endereço não pergunta nada.
 *
 * `message`: o que se perde, quando não é "alterações não salvas". Fechar a aba mostra sempre o texto do navegador.
 */
export function useUnsavedGuard(dirty: boolean, { samePage = false, message = MESSAGE }: { samePage?: boolean; message?: string } = {}) {
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => askBeforeLeaving(e, samePage, message);
    window.addEventListener("beforeunload", onUnload);
    // captura: roda antes do onClick do <Link>, que respeita o preventDefault
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, samePage, message]);
}

/** link do app tocado com alterações por salvar: Cancelar para o clique, e ninguém está saindo */
export function askBeforeLeaving(e: MouseEvent, samePage: boolean, message = MESSAGE) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element | null)?.closest?.("a[href]");
  if (!(a instanceof HTMLAnchorElement) || a.target === "_blank" || a.hasAttribute("download")) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  // âncora na mesma página (ex.: #horarios) não sai da tela
  if (url.pathname === location.pathname && (samePage || url.search === location.search)) return;
  if (window.confirm(message)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  // o toque já tinha avisado que uma página vinha (nav-progress ouve antes): sem isto, a tela de
  // carregamento cobria o formulário por 45 segundos
  cancelNavProgress();
}
