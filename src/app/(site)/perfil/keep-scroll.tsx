"use client";

import { useEffect, useLayoutEffect } from "react";

/** onde a pessoa estava na lista ao abrir uma tela do Perfil, e se ela voltou pelo histórico */
let left: { y: number; back: boolean } | null = null;

/**
 * Voltar para a lista no ponto em que ela estava. O navegador tenta sozinho, mas com a tela curta (Dados, Endereços)
 * ainda aberta: a rolagem não cabe nela e a pessoa caía no topo.
 */
export function KeepScroll() {
  useLayoutEffect(() => {
    const at = left;
    left = null;
    if (at?.back) window.scrollTo({ top: at.y, behavior: "instant" });
  }, []);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("main a[href^='/perfil?']");
      if (!link || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      left = { y: window.scrollY, back: false };
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}

if (typeof window !== "undefined")
  window.addEventListener("popstate", () => {
    if (left) left.back = window.location.pathname === "/perfil" && !window.location.search;
  });
