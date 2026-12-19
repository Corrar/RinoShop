"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { recordInAppNavigation, resetInAppHistory } from "@/lib/nav-history";
import { loadingStage, type LoadingStage } from "@/lib/loading-stage";

/** Avisa a barra que uma navegação começou (para router.push / router.back em botões) */
export function startNavProgress() {
  window.dispatchEvent(new Event("vitraa:nav-start"));
}

type Phase = "idle" | "loading" | "done";
const SHOW_AFTER_MS = 120;
/** esqueletos das páginas (loading.tsx) */
const SKELETON = '[aria-busy="true"]:not(button)';

/** desistiu de esperar (erro que não troca a página): tudo some sozinho */
const GIVE_UP_MS = 45_000;

/**
 * Barra fina no topo enquanto a próxima página carrega: aparece no toque (link, aba,
 * voltar) e completa quando a página nova chega. Navegação instantânea (página em
 * cache) não chega a mostrar nada: a barra só surge depois de 120 ms.
 * Se a página demora (lib/loading-stage), entra a tela de carregamento com a marca;
 * muito tempo depois, ela avisa que está demorando e oferece tentar de novo.
 * Abrir o app numa página que ainda está chegando (esqueleto na tela) conta igual.
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const key = search ? `${pathname}?${search}` : pathname;

  const [state, setState] = useState<{ phase: Phase; run: number }>({ phase: "idle", run: 0 });
  const [stage, setStage] = useState<LoadingStage>("bar");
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
      // abriu o app numa página que ainda está chegando: conta desde o início do carregamento
      if (!document.querySelector(SKELETON)) return;
      startedAt.current = 0;
      queueMicrotask(() => setState((s) => ({ phase: "loading", run: s.run + 1 })));
      const boot = new MutationObserver(() => {
        if (document.querySelector(SKELETON)) return;
        boot.disconnect();
        setState((s) => (s.phase === "loading" ? { ...s, phase: "done" } : s));
      });
      boot.observe(document.body, { childList: true, subtree: true });
      return () => boot.disconnect();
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
    }, state.phase === "done" ? 420 : GIVE_UP_MS);
    return () => window.clearTimeout(t);
  }, [state.phase, state.run]);

  // demorando: tela de carregamento; muito: aviso com "Tentar de novo".
  // Confere a cada 150 ms (o esqueleto da página nova pode surgir no meio da espera).
  useEffect(() => {
    if (state.phase !== "loading") return;
    const tick = () => setStage(loadingStage(performance.now() - startedAt.current, { skeleton: Boolean(document.querySelector(SKELETON)) }));
    const first = window.setTimeout(tick, 0);
    const every = window.setInterval(tick, 150);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
    };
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
      {state.phase === "loading" && stage !== "bar" && (
        <LoadingScreen
          slow={stage === "slow"}
          onRetry={() => window.location.reload()}
          onClose={() => {
            release();
            setState((s) => ({ ...s, phase: "idle" }));
          }}
        />
      )}
    </div>
  );
}

/**
 * Tela de carregamento: a etiqueta do Vitraa respirando dentro de um anel que gira,
 * sobre a página (que fica velada atrás). Some quando a página nova chega.
 */
function LoadingScreen({ slow, onRetry, onClose }: { slow: boolean; onRetry: () => void; onClose: () => void }) {
  return (
    <div className="nav-loading pointer-events-auto fixed inset-0 z-[190] grid place-items-center px-6" data-slow={slow || undefined}>
      <div role="status" aria-live="polite" className="nav-loading-card flex flex-col items-center text-center">
        <span aria-hidden className="relative grid size-[112px] place-items-center">
          <span className="nav-loading-ring absolute inset-0 rounded-full" />
          {/* eslint-disable-next-line @next/next/no-img-element -- ícone pequeno já guardado pelo service worker */}
          <img src="/icons/icon-192.png?v=2" width={72} height={72} alt="" draggable={false} className="nav-loading-mark size-[72px] rounded-[22px] shadow-[0_14px_30px_rgb(200_55_31/0.35)]" />
        </span>
        <p className="mt-6 text-[17px] font-semibold tracking-[-0.01em] text-ink">{slow ? "Está demorando mais que o normal" : "Carregando…"}</p>
        {slow ? (
          <>
            <p className="mt-1.5 max-w-[280px] text-[14px] text-fg-2">Pode ser a internet. Tente de novo ou espere mais um pouco.</p>
            <div className="mt-5 flex items-center gap-2">
              <button type="button" onClick={onRetry} className="h-11 rounded-full bg-ink px-5 text-[15px] font-semibold text-white">
                Tentar de novo
              </button>
              <button type="button" onClick={onClose} className="h-11 rounded-full px-4 text-[15px] font-medium text-fg-2">
                Fechar
              </button>
            </div>
          </>
        ) : (
          <p className="mt-1 text-[14px] text-fg-2">O comércio da Região num só lugar</p>
        )}
      </div>
    </div>
  );
}
