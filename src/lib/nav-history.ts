"use client";

/**
 * Histórico de navegação dentro do app.
 *
 * O botão "Voltar" deve usar o histórico (instantâneo: a página anterior está guardada
 * no navegador) sempre que a pessoa veio de outra página do Vitraa; só quando abriu
 * o link direto (WhatsApp, Instagram, Google) ele leva para o início.
 */

import { sheetEntryDepth } from "@/lib/sheet-history";

const KEY = "vitraa:nav-depth";

type NavigationApi = { canGoBack?: boolean; currentEntry?: { index: number } | null; entries?: () => { url: string | null }[] };
const navigationApi = () => (window as unknown as { navigation?: NavigationApi }).navigation;

/** Endereço da página sem o #. A busca sai sempre escrita do mesmo jeito: "%20" e "+" são o mesmo espaço */
export function pageAddress(l: { pathname: string; search: string }): string {
  const search = new URLSearchParams(l.search).toString();
  return search ? `${l.pathname}?${search}` : l.pathname;
}

/**
 * Link # comum (<a href="#avaliacoes">) cria uma entrada sem o estado do Next, e no Voltar até ela ele não troca a
 * tela: o endereço era um e a página outra. "adopt" = a entrada é da página na tela (`shown`) e pode receber o
 * estado agora; "reload" = já voltou para uma dessas, de outra página; null = entrada normal.
 */
export function blankEntry(state: unknown, here: { pathname: string; search: string }, shown: string): "adopt" | "reload" | null {
  if (state) return null;
  return pageAddress(here) === shown ? "adopt" : "reload";
}

/** Quantas entradas voltar até sair do endereço atual (0 = não há página anterior) */
export function stepsToLeave(urls: (string | null)[], index: number): number {
  const page = (url: string | null) => url && pageAddress(new URL(url));
  for (let i = index - 1; i >= 0; i--) if (page(urls[i]) !== page(urls[index])) return index - i;
  return 0;
}

/** A página a que a volta leva é `href`? (uma seta "Voltar para o Perfil" não pode levar a outro lugar) */
export function leadsTo(urls: (string | null)[], index: number, href: string): boolean {
  const steps = stepsToLeave(urls, index);
  const url = steps ? urls[index - steps] : null;
  if (!url) return false;
  const to = new URL(url);
  return pageAddress(to) === pageAddress(new URL(href, to));
}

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

/**
 * Quantas entradas do histórico levam à página anterior do próprio Vitraa (0 = abriu o link direto, não há).
 * Quase sempre 1. Uma âncora (#avaliacoes) ou uma janela que deixou a entrada dela para trás são a mesma
 * página: voltar só uma parecia não fazer nada.
 * `only`: vale só se a página anterior for esta (navegador que não conta a história segue como sempre).
 */
export function stepsBackInApp(only?: string): number {
  if (typeof window === "undefined") return 0;
  // Navigation API (Chrome, Edge, Safari 26+): só conta entradas do mesmo site
  const nav = navigationApi();
  if (only && nav?.entries && nav.currentEntry && !leadsTo(nav.entries().map((e) => e.url), nav.currentEntry.index, only)) return 0;
  if (nav?.entries && nav.currentEntry) return stepsToLeave(nav.entries().map((e) => e.url), nav.currentEntry.index);
  if (nav && typeof nav.canGoBack === "boolean") return nav.canGoBack ? 1 : 0;
  // a entrada de uma janela ou das etapas de um formulário é desta mesma página
  if (readDepth() > 0) return 1 + sheetEntryDepth(window.history.state);
  try {
    return document.referrer && new URL(document.referrer).origin === window.location.origin && window.history.length > 1 ? 1 : 0;
  } catch {
    return 0;
  }
}
