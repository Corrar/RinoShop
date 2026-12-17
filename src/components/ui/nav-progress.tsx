"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { recordInAppNavigation, resetInAppHistory } from "@/lib/nav-history";

/** Avisa a barra que uma navegação começou (para router.push / router.back em botões) */
export function startNavProgress() {
  window.dispatchEvent(new Event("vitraa:nav-start"));
}

type Phase = "idle" | "loading" | "done";
const SHOW_AFTER_MS = 120;
/** esqueletos das páginas (loading.tsx) */
const SKELETON = '[aria-busy="true"]:not(button)';

/**
 * Barra fina no topo enquanto a próxima página carrega: aparece no toque (link, aba,
 * voltar) e completa quando a página nova chega. Navegação instantânea (página em
 * cache) não chega a mostrar nada: a barra só surge depois de 120 ms.
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const key = search ? `${pathname}?${search}` : pathname;

  const [state, setState] = useState<{ phase: Phase; run: number }>({ phase: "idle", run: 0 });
  const kind = useRef<"push" | "pop">("push");
  const startedAt = useRef(0);
  const first = useRef(true);
  /** endereço da página na tela (sem o #) */
  const shown = useRef(key);
  /** link tocado: fica apagado até a página nova chegar (resposta imediata ao toque) */
  const tapped = useRef<HTMLElement | null>(null);
  const release = () => {
    tapped.current?.removeAttribute("data-nav-pending");
    tapped.current = null;
  };

  // página nova chegou: completa a barra (ou nem mostra, se foi instantâneo)
  // e conta a página visitada dentro do app (o botão Voltar usa o histórico quando há)
  useEffect(() => {
    shown.current = key;
    if (first.current) {
      first.current = false;
      resetInAppHistory();
      return;
    }
    recordInAppNavigation(kind.current);
    kind.current = "push";
    const finish = () => {
      release();
      const quick = performance.now() - startedAt.current < SHOW_AFTER_MS;
      setState((s) => (s.phase === "loading" ? { ...s, phase: quick ? "idle" : "done" } : s));
    };
    // a página nova pode chegar primeiro como esqueleto (loading.tsx): a barra segue até o conteúdo
    if (!document.querySelector(SKELETON)) {
      queueMicrotask(finish);
      return;
    }
    const mo = new MutationObserver(() => {
      if (document.querySelector(SKELETON)) return;
      mo.disconnect();
      finish();
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [key]);

  useEffect(() => {
    const begin = (k: "push" | "pop", link?: HTMLElement) => {
      release();
      if (link) {
        link.setAttribute("data-nav-pending", "");
        tapped.current = link;
      }
      kind.current = k;
      startedAt.current = performance.now();
      setState((s) => ({ phase: "loading", run: s.run + 1 }));
    };
    const onClick = (e: MouseEvent) => {
      // o <Link> do Next já chama preventDefault (navega por conta própria): não dá para usar defaultPrevented
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      // composedPath: o alvo pode já ter saído da página (a aba remonta o ícone no toque)
      const a = e.composedPath().find((n): n is HTMLAnchorElement => n instanceof HTMLAnchorElement);
      if (!a || !a.href || a.hasAttribute("download")) return;
      if (a.target && a.target !== "_self") return;
      const to = new URL(a.href, window.location.href);
      if (to.origin !== window.location.origin) return;
      // mesma página (só muda o #) não carrega nada
      if (to.pathname === window.location.pathname && to.search === window.location.search) return;
      begin("push", a);
    };
    // Voltar que só fecha uma janela (mesmo endereço) não carrega página nenhuma
    const onPop = () => {
      const here = new URLSearchParams(window.location.search).toString();
      if (`${window.location.pathname}${here ? `?${here}` : ""}` === shown.current) return;
      begin("pop");
    };
    const onManual = () => begin("push");
    // página restaurada do cache do navegador (Voltar depois de um link comum): nada está carregando
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      release();
      setState((s) => (s.phase === "idle" ? s : { ...s, phase: "idle" }));
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    window.addEventListener("vitraa:nav-start", onManual);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("vitraa:nav-start", onManual);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  useEffect(() => {
    if (state.phase === "idle") return;
    // completa e some; se a navegação não terminar (erro, mesma página), some sozinha
    const t = window.setTimeout(() => {
      if (state.phase === "loading") release();
      setState((s) => ({ ...s, phase: "idle" }));
    }, state.phase === "done" ? 420 : 8_000);
    return () => window.clearTimeout(t);
  }, [state.phase, state.run]);

  if (state.phase === "idle") return null;
  return (
    <div
      key={state.run}
      className="nav-progress pointer-events-none fixed inset-x-0 top-0 z-[200] pt-[env(safe-area-inset-top)]"
      data-phase={state.phase}
    >
      {/* barra mais grossa, com brilho correndo: a de 3 px passava despercebida no celular */}
      <div aria-hidden className="nav-progress-track h-1">
        <span className="nav-progress-bar block h-full origin-left" />
      </div>
      {/* demorou: aviso que dá para ver ("a página está vindo"), não só a barra fina */}
      {state.phase === "loading" && (
        <p role="status" className="nav-progress-pill mx-auto mt-3 flex w-fit items-center gap-2 rounded-full bg-ink px-4 py-2 text-[14px] font-medium text-white shadow-lg">
          <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
          Carregando…
        </p>
      )}
    </div>
  );
}
