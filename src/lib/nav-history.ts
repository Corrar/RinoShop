"use client";

/**
 * Histórico de navegação dentro do app.
 *
 * O botão "Voltar" deve usar o histórico (instantâneo: a página anterior está guardada
 * no navegador) sempre que a pessoa veio de outra página do Vitraa; só quando abriu
 * o link direto (WhatsApp, Instagram, Google) ele leva para o início.
 */

const KEY = "vitraa:nav-depth";

type NavigationApi = { canGoBack?: boolean };

function readDepth(): number {
  try {
    return Number(window.sessionStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeDepth(n: number) {
  try {
    window.sessionStorage.setItem(KEY, String(Math.max(0, n)));
  } catch {}
}

/** Chamado a cada troca de página feita dentro do app (link, aba, voltar) */
export function recordInAppNavigation(kind: "push" | "pop") {
  writeDepth(kind === "push" ? readDepth() + 1 : readDepth() - 1);
}

/** Carregou a página do zero (link de fora, digitou o endereço): não há o que voltar no app.
 *  Recarregar ou voltar pelo navegador mantém a contagem. */
export function resetInAppHistory() {
  const entry = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (entry && entry.type !== "navigate") return;
  writeDepth(0);
}

/** Existe uma página anterior do próprio Vitraa para onde voltar? */
export function canGoBackInApp(): boolean {
  if (typeof window === "undefined") return false;
  // Navigation API (Chrome, Edge, Safari 26+): só conta entradas do mesmo site
  const nav = (window as unknown as { navigation?: NavigationApi }).navigation;
  if (nav && typeof nav.canGoBack === "boolean") return nav.canGoBack;
  if (readDepth() > 0) return true;
  try {
    return !!document.referrer && new URL(document.referrer).origin === window.location.origin && window.history.length > 1;
  } catch {
    return false;
  }
}
