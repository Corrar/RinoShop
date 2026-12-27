"use client";

import { useEffect, useLayoutEffect } from "react";
import { COVER_BAR_MEDIA, THEME_BAR, barColor, followPhone, keepTheme } from "@/lib/theme";

/*
 * Quem pinta a barra do sistema (relógio e bateria) depois que o app carrega: o único lugar que
 * escreve em <meta name="theme-color">. A regra da cor está em lib/theme (barColor).
 *
 * Pode haver mais de uma meta: o Next escreve uma por cor/media do viewport, e o React cria outra
 * quando um script mudou a do servidor antes da hidratação. Todas recebem a mesma cor. Ao trocar de
 * página o Next também pode tirar a antiga antes de a nova chegar: uma meta nossa, a primeira do
 * <head> (a que o navegador usa), fica sempre lá e a barra não pisca nesse meio-tempo.
 * O que o Next escreve ao trocar de página é percebido pelo observador e vira a "cor da página".
 */

type Cover = { color: string; visible: boolean };
type Bar = {
  /** capa da loja na tela; `null` tira. `served`: cores que o servidor mandou para esta página */
  setCover: (owner: object, cover: Cover | null, served?: string[]) => void;
  /** tela cheia aberta por cima da página (ficha do item): a cor do alto dela; `null` tira */
  setTop: (owner: object, color: string | null) => void;
};

declare global {
  interface Window {
    __vitraaBarra?: Bar;
  }
}

const SELECTOR = 'meta[name="theme-color"]';

function createBar(): Bar {
  const html = document.documentElement;
  const phone = window.matchMedia(COVER_BAR_MEDIA);
  /** cor que o Next pediu em cada meta e em que leva ela chegou (a mais nova vale) */
  const asked = new WeakMap<Element, { color: string; turn: number }>();
  let turn = 0;
  let cover: Cover | null = null;
  let coverOwner: object | null = null;
  let top: { owner: object; color: string } | null = null;
  /** abriu o app direto numa loja: até a capa montar, vale a cor que veio no HTML */
  let opening = [...document.querySelectorAll<HTMLMetaElement>(SELECTOR)].some((m) => m.media === COVER_BAR_MEDIA);
  const own = document.createElement("meta");
  own.name = "theme-color";

  /** as do Next (sem a nossa) */
  const metas = () => [...document.querySelectorAll<HTMLMetaElement>(SELECTOR)].filter((m) => m !== own);

  function learn(list: Iterable<Element>) {
    turn++;
    for (const m of list) {
      // data-c: a cor da página, guardada pela abertura enquanto a barra está vermelha
      asked.set(m, { color: m.getAttribute("data-c") || m.getAttribute("content") || THEME_BAR.light, turn });
      m.removeAttribute("data-c");
    }
  }

  function absorb(records: MutationRecord[]) {
    const changed = new Set<Element>();
    for (const r of records) {
      const nodes = r.type === "childList" ? [...r.addedNodes] : [r.target];
      for (const n of nodes) if (n !== own && n instanceof Element && n.matches(SELECTOR)) changed.add(n);
    }
    if (changed.size) learn(changed);
  }

  function pageColor(): string | null {
    let best: { color: string; turn: number } | null = null;
    for (const m of metas()) {
      const a = asked.get(m);
      if (!a || (m.media && !window.matchMedia(m.media).matches)) continue;
      // indo para uma loja, a cor dela chega antes da capa: espera a capa aparecer (setCover)
      if (m.media === COVER_BAR_MEDIA && !opening) continue;
      if (!best || a.turn > best.turn) best = a;
    }
    return best?.color ?? null;
  }

  function paint() {
    absorb(observer.takeRecords());
    const color = barColor({
      splash: html.hasAttribute("data-splash") && [null, "vitrine"].includes(html.getAttribute("data-splash-out")),
      loading: html.hasAttribute("data-nav-loading"),
      dark: html.getAttribute("data-theme") === "dark",
      cover: phone.matches ? (top ? { color: top.color, visible: true } : cover) : null,
      page: pageColor(),
    });
    if (document.head.firstChild !== own) document.head.prepend(own);
    for (const m of [own, ...metas()]) if (m.getAttribute("content") !== color) m.setAttribute("content", color);
    // o que acabou de ser escrito aqui não é pedido do Next
    observer.takeRecords();
  }

  const observer = new MutationObserver((records) => {
    absorb(records);
    paint();
  });
  observer.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ["content"] });
  observer.observe(html, { attributes: true, attributeFilter: ["data-theme", "data-splash", "data-splash-out", "data-nav-loading"] });
  phone.addEventListener("change", paint);
  learn(metas());
  paint();

  return {
    setCover(owner, next, served = []) {
      opening = false;
      if (next) {
        coverOwner = owner;
        cover = next;
      } else {
        // a loja nova pode ter montado antes de a antiga sair
        if (coverOwner !== owner) return;
        coverOwner = cover = null;
        // a página saiu antes de o Next trocar a meta: a cor da capa não pode sobrar na próxima tela
        absorb(observer.takeRecords());
        for (const m of metas()) {
          const a = asked.get(m);
          if (a && served.includes(a.color)) a.color = THEME_BAR.light;
        }
      }
      paint();
    },
    setTop(owner, color) {
      if (color) top = { owner, color };
      else if (top?.owner === owner) top = null;
      paint();
    },
  };
}

/** uma só por janela, mesmo que o módulo carregue de novo em desenvolvimento */
export const systemBar = (): Bar => (window.__vitraaBarra ??= createBar());

/** Liga a barra em todas as páginas, e o tema "do celular" que acompanha o aparelho (montado com o ThemeScript, no layout raiz) */
export function BarColorSync() {
  // antes da pintura: a tela não aparece clara e depois escurece
  useLayoutEffect(keepTheme, []);
  useEffect(() => {
    systemBar();
    return followPhone();
  }, []);
  return null;
}
