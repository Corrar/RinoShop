"use client";

import { useEffect, useRef, useState } from "react";
import { Onboarding } from "./onboarding";
import { OnboardingDesktop } from "./onboarding-desktop";
import { DesktopSplash } from "./desktop-splash";
import { PhoneSplash } from "./phone-splash";
import { openingGone, openingLeft } from "./opening";
import { ONBOARD_KEY } from "./keys";

/** Tempo da tela vermelha (o balanço da etiqueta termina junto) */
const SPLASH_MS = 1450;
const SPLASH_MS_REDUCED = 700;
const SPLASH_OUT_MS = 360;
/** saída pelo furo da etiqueta, e o momento em que ele chega à barra do sistema */
const HOLE_OUT_MS = 680;
const HOLE_BAR_MS = 530;
/** No computador a abertura é mais longa e animada (desktop-splash) */
const DESK_SPLASH_MS = 2750;
const DESK_SPLASH_OUT_MS = 560;
const DESK_QUERY = "(min-width: 1024px)";

/** há quanto tempo a abertura está na tela (relógio da própria animação), ou null se não der para saber */
function onScreenFor(selector: string): number | null {
  const t = document.querySelector(selector)?.getAnimations?.()[0]?.currentTime;
  return typeof t === "number" ? t : null;
}

/**
 * Abertura do app: tela vermelha com a etiqueta que vira o logotipo (PhoneSplash)
 * e, no primeiro acesso, as telas de boas-vindas por baixo dela. O HTML da tela
 * vermelha já vem do servidor e só
 * aparece quando o IntroScript marca o <html> com data-splash; sem JavaScript,
 * o CSS a esconde sozinho depois de alguns segundos. No computador (1024px ou
 * mais) entram a abertura animada (DesktopSplash) e as boas-vindas em folha
 * grande (OnboardingDesktop), no lugar das versões de celular.
 */
export function AppIntro() {
  const [onboarding, setOnboarding] = useState<false | "mobile" | "desk">(false);
  const mounted = useRef(false);

  useEffect(() => {
    const html = document.documentElement;
    const clear = () => {
      html.removeAttribute("data-splash");
      html.removeAttribute("data-splash-out");
    };
    mounted.current = true;
    const timers: number[] = [];
    const desk = window.matchMedia(DESK_QUERY).matches;
    // tablet em pé (iPad Pro): a folha larga do computador fica pequena e sobra tela;
    // o cartão alto do celular aproveita melhor
    const deskSheet = desk && window.matchMedia("(orientation: landscape)").matches;
    // abre as boas-vindas (ainda debaixo da tela vermelha, se ela estiver no ar)
    if (html.hasAttribute("data-onboard")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- decidido pelo script antes da pintura
      setOnboarding(deskSheet ? "desk" : "mobile");
    }
    // ?intro=1 já cumpriu o papel: some da barra de endereço
    const url = new URL(window.location.href);
    if (url.searchParams.has("intro")) {
      url.searchParams.delete("intro");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    if (html.hasAttribute("data-splash")) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const total = reduced ? SPLASH_MS_REDUCED : desk ? DESK_SPLASH_MS : SPLASH_MS;
      const hole = !desk && !reduced && "registerProperty" in CSS;
      const out = desk ? DESK_SPLASH_OUT_MS : hole ? HOLE_OUT_MS : SPLASH_OUT_MS;
      const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
      const seen = onScreenFor(desk ? ".vitraa-splash-desk" : ".vitraa-splash");
      // internet muito lenta: o CSS já tirou a tela vermelha sozinho; tocar a saída agora a traria de volta
      if (openingGone(seen, desk)) clear();
      else later(openingLeft(total, seen), () => {
        // a barra do sistema sai do vermelho junto (components/theme/bar-color observa esta marca);
        // na saída pelo furo ela espera o app chegar ao topo ("furo" → "furo-fim")
        html.setAttribute("data-splash-out", hole ? "furo" : "");
        if (hole) later(HOLE_BAR_MS, () => html.setAttribute("data-splash-out", "furo-fim"));
        later(out, clear);
      });
    }
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      // saiu para uma tela sem a abertura (ex.: cadastro de empresa): a página não pode ficar travada.
      // Espera um instante: em desenvolvimento o React desmonta e monta de novo na hora
      mounted.current = false;
      window.setTimeout(() => {
        if (!mounted.current) clear();
      }, 0);
    };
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
      <PhoneSplash />
      <DesktopSplash />
      {onboarding === "mobile" && <Onboarding onDone={finish} />}
      {onboarding === "desk" && <OnboardingDesktop onDone={finish} />}
    </>
  );
}
