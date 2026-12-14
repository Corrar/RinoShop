"use client";

import { useEffect, useState } from "react";
import { WORDMARK_BODY_PATH, WORDMARK_TAG_PATH, WORDMARK_TAG_PIVOT, WORDMARK_VIEWBOX } from "@/components/brand/wordmark-path";
import { Onboarding } from "./onboarding";
import { ONBOARD_KEY, THEME_COLOR } from "./keys";

/** Tempo da tela vermelha (o balanço da etiqueta termina pouco antes) */
const SPLASH_MS = 1650;
const SPLASH_MS_REDUCED = 700;
const SPLASH_OUT_MS = 360;

/**
 * Abertura do app: tela vermelha com o logotipo (a palavra sobe e a etiqueta do
 * "i" cai e balança presa pelo furo) e, no primeiro acesso, as telas de
 * boas-vindas por baixo dela. O HTML da tela vermelha já vem do servidor e só
 * aparece quando o IntroScript marca o <html> com data-splash; sem JavaScript,
 * o CSS a esconde sozinho depois de alguns segundos.
 */
export function AppIntro() {
  const [onboarding, setOnboarding] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const timers: number[] = [];
    // abre as boas-vindas (ainda debaixo da tela vermelha, se ela estiver no ar)
    if (html.hasAttribute("data-onboard")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- decidido pelo script antes da pintura
      setOnboarding(true);
    }
    // ?intro=1 já cumpriu o papel: some da barra de endereço
    const url = new URL(window.location.href);
    if (url.searchParams.has("intro")) {
      url.searchParams.delete("intro");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    if (html.hasAttribute("data-splash")) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      timers.push(
        window.setTimeout(() => {
          html.setAttribute("data-splash-out", "");
          document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR);
          timers.push(
            window.setTimeout(() => {
              html.removeAttribute("data-splash");
              html.removeAttribute("data-splash-out");
            }, SPLASH_OUT_MS),
          );
        }, reduced ? SPLASH_MS_REDUCED : SPLASH_MS),
      );
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  function finish() {
    try {
      window.localStorage.setItem(ONBOARD_KEY, "1");
    } catch {
      /* sem storage: volta a aparecer na próxima visita, sem quebrar nada */
    }
    document.documentElement.removeAttribute("data-onboard");
    setOnboarding(false);
  }

  return (
    <>
      <div className="vitraa-splash" aria-hidden>
        <svg viewBox={WORDMARK_VIEWBOX} className="splash-logo w-[min(56vw,248px)] overflow-visible text-white">
          <path className="splash-word" d={WORDMARK_BODY_PATH} fill="currentColor" fillRule="evenodd" />
          <path
            className="splash-tag"
            d={WORDMARK_TAG_PATH}
            fill="currentColor"
            fillRule="evenodd"
            style={{ transformOrigin: `${WORDMARK_TAG_PIVOT.x}px ${WORDMARK_TAG_PIVOT.y}px` }}
          />
        </svg>
      </div>
      {onboarding && <Onboarding onDone={finish} />}
    </>
  );
}
