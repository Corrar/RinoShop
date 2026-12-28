"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Vidro líquido do painel, inspirado em Liquid Glass (liquidglass.onemorethink.dev), feito em
 * CSS: a biblioteca original desenha com WebGL e pesaria demais num celular simples. As classes
 * .glass, .glass-track e .glass-pill ficam em globals.css.
 *
 * A pílula descansa cinza atrás do item escolhido e vira uma gota transparente enquanto anda.
 * No Chrome (Android e computador) a gota também entorta o que está embaixo; nos outros
 * navegadores ela é só clara.
 */

const SLIDE_MS = 460;
/** o quanto a borda da gota puxa a imagem, em relação ao menor lado */
const BEND = 0.18;

/** Mapa da lente: vermelho empurra na horizontal, azul na vertical, o miolo cinza não mexe */
function lensMap(w: number, h: number) {
  const r = Math.min(w, h) / 2;
  const edge = r * 0.42;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs>` +
    `<linearGradient id="x"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="red" stop-opacity="0"/></linearGradient>` +
    `<linearGradient id="y" x2="0" y2="1"><stop offset="0" stop-color="blue"/><stop offset="1" stop-color="blue" stop-opacity="0"/></linearGradient></defs>` +
    `<rect width="${w}" height="${h}"/><rect width="${w}" height="${h}" rx="${r}" fill="url(#x)"/>` +
    `<rect width="${w}" height="${h}" rx="${r}" fill="url(#y)" style="mix-blend-mode:difference"/>` +
    `<rect x="${edge}" y="${edge}" width="${w - 2 * edge}" height="${h - 2 * edge}" rx="${r - edge}" fill="#808080" style="filter:blur(${edge * 0.55}px)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** posição de um item dentro da trilha, sem contar transformações (o "aperto" do toque) */
function boxIn(track: HTMLElement, el: HTMLElement) {
  let x = 0;
  let y = 0;
  for (let n: HTMLElement | null = el; n && n !== track; n = n.offsetParent as HTMLElement | null) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/** os itens não cabem: a trilha rola para o lado (e aí arrastar é rolar, não escolher) */
function overflows(track: HTMLElement) {
  const last = [...track.querySelectorAll<HTMLElement>("[data-glass]")].at(-1);
  if (!last) return false;
  const b = boxIn(track, last);
  return b.x + b.w > track.clientWidth + 1;
}

/**
 * Faz a pílula seguir o item marcado com data-on="true" (cada item traz data-glass="chave").
 * Dá para arrastar a pílula: ela acompanha o dedo e, ao soltar, chama `onPick` com o item em que
 * parou (com `live`, a cada item por onde passa). Sem `onPick`, toca no item (links).
 * A posição vai direto no elemento (sem estado): mudar de aba não redesenha a lista.
 */
export function useGlassPill<T extends HTMLElement>(active: string | null, { onPick, live }: { onPick?: (key: string) => void; live?: boolean } = {}) {
  const track = useRef<T>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const lens = useRef<SVGFEImageElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const drag = useRef<{ x: number; y: number; id: number; on: boolean; key: string | null; from: string | null } | null>(null);
  const swallow = useRef(false);

  const place = useCallback((slide: boolean) => {
    const t = track.current;
    const p = pill.current;
    if (!t || !p || drag.current?.on) return;
    const el = t.querySelector<HTMLElement>('[data-on="true"]');
    if (!el || !el.offsetWidth) {
      p.dataset.hidden = "";
      return;
    }
    t.toggleAttribute("data-scroll", overflows(t));
    const b = boxIn(t, el);
    const shown = p.dataset.hidden === undefined && t.dataset.ready !== undefined;
    const next = `${b.x} ${b.y} ${b.w} ${b.h}`;
    // já está lá (ou a caminho): medir de novo não pode cortar o deslize
    if (shown && p.dataset.at === next) return;
    p.dataset.at = next;
    // não coube tudo: rola até o escolhido aparecer inteiro
    if (t.dataset.scroll !== undefined) t.scrollLeft = Math.min(Math.max(t.scrollLeft, b.x + b.w + 4 - t.clientWidth), b.x - 4);
    p.dataset.still = "";
    if (shown && slide) delete p.dataset.still;
    if (lens.current && lens.current.dataset.size !== `${b.w}x${b.h}`) {
      lens.current.dataset.size = `${b.w}x${b.h}`;
      lens.current.setAttribute("width", String(b.w));
      lens.current.setAttribute("height", String(b.h));
      lens.current.setAttribute("href", lensMap(b.w, b.h));
      lens.current.nextElementSibling?.setAttribute("scale", String(-Math.round(Math.min(b.w, b.h) * BEND)));
    }
    p.style.transform = `translate(${b.x}px, ${b.y}px)`;
    p.style.width = `${b.w}px`;
    p.style.height = `${b.h}px`;
    delete p.dataset.hidden;
    t.dataset.ready = "";
    clearTimeout(timer.current);
    if (shown && slide) {
      p.dataset.moving = "";
      timer.current = setTimeout(() => delete p.dataset.moving, SLIDE_MS * 0.72);
    } else delete p.dataset.moving;
  }, []);

  useLayoutEffect(() => place(true), [active, place]);
  useEffect(() => {
    const t = track.current;
    if (!t) return;
    // letra que carregou, tela que virou, contador que apareceu: a pílula se ajeita sem deslizar
    const ro = new ResizeObserver(() => place(false));
    ro.observe(t);
    t.querySelectorAll("[data-glass]").forEach((el) => ro.observe(el));
    return () => {
      ro.disconnect();
      clearTimeout(timer.current);
    };
  }, [place]);

  const nearest = (clientX: number) => {
    let best: { key: string; d: number } | null = null;
    track.current?.querySelectorAll<HTMLElement>("[data-glass]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const d = Math.abs(clientX - (r.left + r.width / 2));
      if (!best || d < best.d) best = { key: el.dataset.glass!, d };
    });
    return (best as { key: string } | null)?.key ?? null;
  };
  const release = (pick: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    // virou rolagem no meio do caminho: volta para o que estava escolhido
    if (!pick && live && d.from) onPick?.(d.from);
    swallow.current = true;
    // o clique do fim do arrasto sai neste mesmo instante: ignora esse e escolhe em seguida
    setTimeout(() => {
      swallow.current = false;
      if (pick && d.key && !live) {
        if (onPick) onPick(d.key);
        else track.current?.querySelector<HTMLElement>(`[data-glass="${CSS.escape(d.key)}"]`)?.click();
      }
      place(true);
    }, 0);
  };
  const handlers = {
    onPointerDown: (e: PointerEvent) => {
      const t = track.current;
      drag.current = null;
      if (!t || !e.isPrimary || e.button !== 0 || overflows(t)) return;
      // arrasta quem pega a pílula (com `live`, qualquer item): um toque torto no "+" ou em
      // outra aba continua sendo um toque
      if (!(e.target as Element).closest(live ? "[data-glass]" : '[data-on="true"]')) return;
      drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false, key: null, from: active };
    },
    onPointerMove: (e: PointerEvent) => {
      const d = drag.current;
      const t = track.current;
      const p = pill.current;
      if (!d || !t || !p || d.id !== e.pointerId) return;
      // soltou fora da trilha: o aviso não chegou aqui
      if (!e.buttons) return release(false);
      if (!d.on) {
        const dx = Math.abs(e.clientX - d.x);
        if (dx < (e.pointerType === "mouse" ? 7 : 10) || dx < 1.5 * Math.abs(e.clientY - d.y)) return;
        d.on = true;
        t.setPointerCapture(e.pointerId);
      }
      clearTimeout(timer.current);
      p.dataset.moving = "";
      p.dataset.still = "";
      const w = p.offsetWidth;
      const x = Math.min(Math.max(e.clientX - t.getBoundingClientRect().left - w / 2, 0), t.clientWidth - w);
      p.style.transform = `translate(${x}px, ${(p.dataset.at ?? "0 0").split(" ")[1]}px)`;
      p.dataset.at = `solta ${(p.dataset.at ?? "0 0").split(" ")[1]}`;
      const key = nearest(e.clientX);
      if (key !== d.key) {
        d.key = key;
        if (live && key) onPick?.(key);
      }
    },
    onPointerUp: () => release(true),
    onPointerCancel: () => release(false),
    onClickCapture: (e: MouseEvent) => {
      if (!swallow.current) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
  return { track, pill, lens, handlers };
}

/** A pílula: vai dentro da trilha (que precisa ser relative), antes ou depois dos itens */
export function GlassPill({ pill, lens, className }: { pill: RefObject<HTMLSpanElement | null>; lens: RefObject<SVGFEImageElement | null>; className?: string }) {
  const id = `lente${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <>
      <span ref={pill} aria-hidden data-hidden="" className={cn("glass-pill", className)} style={{ ["--lente" as string]: `url(#${id})` }} />
      <svg aria-hidden className="pointer-events-none absolute size-0">
        <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage ref={lens} x="0" y="0" preserveAspectRatio="none" result="mapa" />
          <feDisplacementMap in="SourceGraphic" in2="mapa" scale="0" xChannelSelector="R" yChannelSelector="B" />
        </filter>
      </svg>
    </>
  );
}

export type GlassItem = { key: string; label: ReactNode; href?: string; count?: number; alert?: boolean };

const SIZES = {
  sm: { box: "h-9 text-[13px]", pad: "px-3.5" },
  md: { box: "h-10 text-[14px]", pad: "px-4" },
};

/**
 * Abas de vidro. Com `href` são links (cada aba é um endereço); com `onSelect` são botões, como
 * abas de um painel (`tabs`) ou escolha única (`radio`), com as setas do teclado.
 */
export function GlassTabs({
  items,
  value,
  label,
  onSelect,
  kind = "tabs",
  size = "md",
  fill,
  replace,
  className,
}: {
  items: GlassItem[];
  value: string | null;
  label: string;
  onSelect?: (key: string) => void;
  kind?: "tabs" | "radio";
  size?: keyof typeof SIZES;
  fill?: boolean;
  /** links: filtro da mesma tela, que não conta como página nova para o Voltar */
  replace?: boolean;
  className?: string;
}) {
  // link tocado: a pílula já vai para ele, sem esperar a página nova
  const [tapped, setTapped] = useState<string | null>(null);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    // a página chegou (ou o "voltar" trocou a aba): vale o endereço
    setSeen(value);
    setTapped(null);
  }
  const active = !onSelect && tapped ? tapped : value;
  const { track, pill, lens, handlers } = useGlassPill<HTMLElement>(active, { onPick: onSelect });

  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step || !onSelect) return;
    e.preventDefault();
    const i = items.findIndex((it) => it.key === active);
    const next = items[(Math.max(i, 0) + step + items.length) % items.length];
    onSelect(next.key);
    track.current?.querySelector<HTMLElement>(`[data-glass="${CSS.escape(next.key)}"]`)?.focus();
  };

  const inside = items.map((it, i) => {
    const on = it.key === active;
    const cls = cn(
      "relative z-10 inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors duration-200",
      SIZES[size].box,
      fill ? "flex-auto px-1.5 max-[400px]:gap-1" : SIZES[size].pad,
      on ? "text-ink" : "text-fg-2 hover:text-ink",
    );
    const body = (
      <>
        {it.label}
        {it.count != null && it.count > 0 && (
          <span className={cn("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums", it.alert ? "bg-coral text-white" : "bg-ink/[.08] text-ink")}>
            {it.count}
          </span>
        )}
        {it.alert && it.count === undefined && (
          <span className="size-2 rounded-full bg-coral">
            <span className="sr-only">precisa de resposta</span>
          </span>
        )}
      </>
    );
    if (!onSelect)
      return (
        <Link
          key={it.key}
          href={it.href ?? "#"}
          scroll={false}
          replace={replace}
          draggable={false}
          data-glass={it.key}
          data-on={on}
          aria-current={it.key === value ? "page" : undefined}
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey) setTapped(it.key);
          }}
          className={cls}
        >
          {body}
        </Link>
      );
    return (
      <button
        key={it.key}
        type="button"
        role={kind === "tabs" ? "tab" : "radio"}
        {...(kind === "tabs" ? { "aria-selected": on } : { "aria-checked": on })}
        tabIndex={on || (active === null && i === 0) ? 0 : -1}
        data-glass={it.key}
        data-on={on}
        onClick={() => onSelect(it.key)}
        className={cls}
      >
        {body}
      </button>
    );
  });
  const inner = { "aria-label": label, className: cn("glass-track flex gap-0.5 rounded-full p-1", fill && "w-full"), ...handlers };
  return (
    <div className={cn("glass max-w-full rounded-full", fill ? "w-full" : "w-fit", className)}>
      {onSelect ? (
        <div ref={track as RefObject<HTMLDivElement | null>} role={kind === "tabs" ? "tablist" : "radiogroup"} onKeyDown={onKey} {...inner}>
          <GlassPill pill={pill} lens={lens} />
          {inside}
        </div>
      ) : (
        <nav ref={track} {...inner}>
          <GlassPill pill={pill} lens={lens} />
          {inside}
        </nav>
      )}
    </div>
  );
}
