"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { blankEntry, pageAddress, recordInAppNavigation, resetInAppHistory } from "@/lib/nav-history";
import { sweepOrphans } from "@/lib/sheet-history";
import { loadingStage, type LoadingStage } from "@/lib/loading-stage";
import { WORDMARK_TAG_PATH, WORDMARK_TAG_PIVOT } from "@/components/brand/wordmark-path";

/** Avisa que uma navegação começou (para router.push / router.back em botões) */
export function startNavProgress() {
  window.dispatchEvent(new Event("vitraa:nav-start"));
}

/** A pessoa desistiu de sair (Cancelar em "alterações não salvas"): nada está carregando */
export function cancelNavProgress() {
  window.dispatchEvent(new Event("vitraa:nav-cancel"));
}

type Phase = "idle" | "loading" | "done";
const SHOW_AFTER_MS = 120;
/** esqueletos das páginas (loading.tsx) */
const SKELETON = '[aria-busy="true"]:not(button)';

/** desistiu de esperar (erro que não troca a página): tudo some sozinho */
const GIVE_UP_MS = 45_000;

/**
 * Acompanha a navegação entre páginas sem barra no topo: o link tocado fica apagado
 * na hora (link, aba, voltar) até a página nova chegar.
 * Se a página demora (lib/loading-stage), entra a tela de carregamento com a marca;
 * muito tempo depois, ela avisa que está demorando e oferece tentar de novo.
 * Abrir o app numa página que ainda está chegando (esqueleto na tela) conta igual.
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const key = search ? `${pathname}?${search}` : pathname;

  const [state, setState] = useState<{ phase: Phase; run: number }>({ phase: "idle", run: 0 });
  const [stage, setStage] = useState<LoadingStage>("none");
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

  // página nova chegou: a tela de carregamento (se apareceu) sai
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
    // a página nova pode chegar primeiro como esqueleto (loading.tsx): conta até o conteúdo chegar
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
      // começa sempre sem tela: a da navegação anterior não pode piscar
      setStage("none");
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
      // esta mesma página não carrega nada. Se outra estava a caminho, o Next a largou (menos na âncora)
      if (pageAddress(to) === shown.current) {
        if (!to.hash) stop();
        return;
      }
      begin("push", a);
    };
    // Voltar que só fecha uma janela (mesmo endereço) não carrega página nenhuma
    const adopt = () => window.history.replaceState(null, "", window.location.href);
    const onHash = () => {
      if (blankEntry(window.history.state, window.location, shown.current) === "adopt") adopt();
    };
    const onPop = () => {
      const blank = blankEntry(window.history.state, window.location, shown.current);
      if (blank === "reload") return window.location.reload();
      // estado null com o endereço: o Next completa a entrada com a página que está na tela
      if (blank === "adopt") adopt();
      if (pageAddress(window.location) === shown.current) {
        // a seta Voltar já tinha começado o carregamento, e o Voltar (ou a âncora) larga o que estava a caminho
        stop();
        return;
      }
      // Minha loja troca de assunto sozinha, sem esperar o servidor: nada a carregar
      if (window.location.pathname === "/painel/loja" && shown.current.split("?")[0] === "/painel/loja") {
        kind.current = "pop";
        return;
      }
      begin("pop");
    };
    const onManual = () => begin("push");
    const stop = () => {
      release();
      setState((s) => (s.phase === "idle" ? s : { ...s, phase: "idle" }));
    };
    // página restaurada do cache do navegador (Voltar depois de um link comum): nada está carregando
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) stop();
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("vitraa:nav-start", onManual);
    window.addEventListener("vitraa:nav-cancel", stop);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("vitraa:nav-start", onManual);
      window.removeEventListener("vitraa:nav-cancel", stop);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  // entrada de janela que ficou no histórico sem a janela (recarregou, voltou de um link): sai sozinha
  useEffect(() => sweepOrphans(), []);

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

  // sem barra no topo: o link tocado já responde (fica apagado) e, se a página demorar,
  // entra a tela de carregamento. Na fase "done" a tela fica mais um instante para sair com o zoom suave
  if (state.phase === "idle" || stage === "none") return null;
  return (
    <LoadingScreen
      key={state.run}
      slow={stage === "slow"}
      leaving={state.phase === "done"}
      onRetry={() => window.location.reload()}
      onClose={() => {
        release();
        setState((s) => ({ ...s, phase: "done" }));
      }}
    />
  );
}

/** só o contorno da etiqueta (o primeiro traçado do desenho), sem o furo */
const TAG_OUTLINE = WORDMARK_TAG_PATH.slice(0, WORDMARK_TAG_PATH.indexOf("Z") + 1);
/** o furo da etiqueta vira um círculo desenhado à parte */
const TAG_HOLE = { cx: WORDMARK_TAG_PIVOT.x - 0.05, cy: WORDMARK_TAG_PIVOT.y, r: 3.95 };

/** a etiqueta do Vitraa só no contorno laranja; a trilha clara fica parada e o traço vai percorrendo o contorno */
function TagTrace() {
  return (
    <svg viewBox="74.5 -2.5 44 41" aria-hidden className="nav-loading-tag w-[116px] overflow-visible text-brand">
      <g fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round">
        <g className="nav-loading-track">
          <path d={TAG_OUTLINE} />
          <circle {...TAG_HOLE} />
        </g>
        <path className="nav-loading-trace" d={TAG_OUTLINE} pathLength={100} />
        <circle className="nav-loading-trace nav-loading-trace-hole" {...TAG_HOLE} pathLength={100} />
      </g>
    </svg>
  );
}

/**
 * Tela de carregamento no padrão do iPhone: material translúcido sobre a página e a
 * etiqueta do Vitraa só no contorno laranja, que vai sendo percorrido enquanto a página
 * carrega, com "Carregando" e o brilho correndo. Se demora muito, a mesma tela troca o
 * texto por um aviso com "Tentar de novo". Ao chegar a página, tudo se desfaz num zoom suave.
 */
function LoadingScreen({
  slow,
  leaving,
  onRetry,
  onClose,
}: {
  slow: boolean;
  leaving: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  // a barra do sistema fica no fundo do app enquanto esta tela cobre a página (theme/bar-color)
  useEffect(() => {
    if (leaving) return;
    const html = document.documentElement;
    html.setAttribute("data-nav-loading", "");
    return () => html.removeAttribute("data-nav-loading");
  }, [leaving]);
  // a página chegou: a tela some a partir do ponto em que está. Se ela ainda estava entrando, sair
  // do 100% fazia o app inteiro piscar em branco por cima da página pronta
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!leaving || !el) return;
    el.style.setProperty("--de", getComputedStyle(el).opacity);
    el.setAttribute("data-leaving", "");
  }, [leaving]);
  return (
    <div
      ref={box}
      className="nav-loading pointer-events-auto fixed inset-0 z-[190] grid place-items-center px-8"
      data-slow={slow || undefined}
    >
      <div role="status" aria-live="polite" className="nav-loading-stack flex w-full max-w-[320px] flex-col items-center text-center">
        <span className="nav-loading-icon block">
          <TagTrace />
        </span>
        <div key={slow ? "slow" : "wait"} className="nav-loading-copy mt-7 w-full">
          {slow ? (
            <>
              <p className="text-[17px] font-semibold tracking-[-0.022em] text-ink">Está demorando mais que o normal</p>
              <p className="mx-auto mt-1.5 max-w-[270px] text-[15px] leading-snug tracking-[-0.01em] text-fg-2">
                Pode ser a internet. Tente de novo ou espere mais um pouco.
              </p>
              <div className="mt-6 flex flex-col gap-2.5">
                <button type="button" onClick={onRetry} className="nav-loading-btn h-[50px] rounded-[14px] bg-ink text-[17px] font-semibold tracking-[-0.022em] text-on-ink">
                  Tentar de novo
                </button>
                <button type="button" onClick={onClose} className="nav-loading-btn h-[50px] rounded-[14px] bg-sunken text-[17px] font-medium tracking-[-0.022em] text-ink">
                  Fechar
                </button>
              </div>
            </>
          ) : (
            <p className="nav-loading-shimmer text-[15px] font-medium tracking-[-0.01em]">Carregando</p>
          )}
        </div>
      </div>
    </div>
  );
}
