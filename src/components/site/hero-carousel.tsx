"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Megaphone, TicketPercent } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { EmojiArt } from "@/components/brand/illustration";
import type { HeroSlide } from "@/lib/queries/public";
import { categoryEmoji } from "@/lib/visuals";
import { cn, readableOn } from "@/lib/utils";
import { track, trackImpressionOnce } from "./track";

const AUTO_MS = 5500;

const REDUCED_MQ = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (cb: () => void) => {
  const mq = window.matchMedia(REDUCED_MQ);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const PROGRESS_CSS = `@keyframes rs-progress{from{transform:scaleX(0)}to{transform:scaleX(1)}}`;

/** Carrossel de banners pagos (HOME_HERO): scroll-snap, arrastar, avanço automático com progresso */
export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED_MQ).matches,
    () => false,
  );

  const offsetOf = (el: HTMLDivElement, child: HTMLElement) =>
    child.offsetLeft - el.offsetLeft - parseFloat(getComputedStyle(el).paddingLeft || "0");

  const scrollTo = useCallback(
    (i: number) => {
      const el = trackRef.current;
      if (!el) return;
      const child = el.children[i] as HTMLElement | undefined;
      if (child) el.scrollTo({ left: offsetOf(el, child), behavior: reduced ? "auto" : "smooth" });
    },
    [reduced],
  );

  // índice ativo conforme o scroll (inclui arrastar/deslizar)
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const kids = Array.from(el.children) as HTMLElement[];
        let best = 0;
        let bestDist = Infinity;
        kids.forEach((k, i) => {
          const d = Math.abs(offsetOf(el, k) - el.scrollLeft);
          if (d < bestDist) {
            bestDist = d;
            best = i;
          }
        });
        // no fim do trilho (desktop mostra 2 por vez) o último fica ativo
        if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 4) best = kids.length - 1;
        setIndex(best);
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  // avanço automático (pausa com hover/toque/foco/aba oculta/movimento reduzido)
  useEffect(() => {
    if (paused || reduced || slides.length < 2) return;
    const t = setTimeout(() => {
      if (document.hidden) return;
      const el = trackRef.current;
      if (!el) return;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
      scrollTo(atEnd ? 0 : (index + 1) % slides.length);
    }, AUTO_MS);
    return () => clearTimeout(t);
  }, [paused, reduced, index, slides.length, scrollTo]);

  // impressões: slide ≥60% visível
  useEffect(() => {
    const el = trackRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const i = Number((e.target as HTMLElement).dataset.index);
          const s = slides[i];
          if (s) trackImpressionOnce(s.store.id, s.id, "HOME");
        }
      },
      { root: el, threshold: 0.6 },
    );
    Array.from(el.children).forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, [slides]);

  if (slides.length === 0) return null;

  return (
    <div
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      aria-roledescription="carrossel"
      aria-label="Destaques patrocinados"
    >
      <style href="rs-hero-progress" precedence="default">
        {PROGRESS_CSS}
      </style>
      <div
        ref={trackRef}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6 lg:-mx-8 lg:scroll-px-8 lg:px-8"
      >
        {slides.map((s, i) => {
          const fg = readableOn(s.bgColor);
          const dark = fg === "#0B0B0B";
          const emoji = categoryEmoji({ slug: s.store.categorySlug, icon: s.store.categoryIcon });
          return (
            <Link
              key={s.id}
              data-index={i}
              href={`/loja/${s.store.slug}?from=AD`}
              onClick={() => track({ storeId: s.store.id, type: "AD_CLICK", source: "HOME", refId: s.id })}
              className="group relative isolate flex h-[192px] w-[89%] shrink-0 snap-start overflow-hidden rounded-[26px] shadow-vivid transition-transform duration-300 ease-spring active:scale-[.985] motion-reduce:transition-none sm:h-[232px] sm:w-[72%] lg:h-[260px] lg:w-[calc(50%-8px)]"
              style={{ background: s.bgColor, color: fg }}
              aria-roledescription="slide"
              aria-label={`${i + 1} de ${slides.length}: ${s.title}`}
            >
              {s.imageUrl ? (
                <>
                  <img src={s.imageUrl} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
                  <div
                    className="absolute inset-0 -z-10"
                    style={{ background: `linear-gradient(90deg, ${s.bgColor} 30%, transparent 85%)` }}
                  />
                </>
              ) : (
                <>
                  {/* luz + pontinhos + "prato" com a ilustração da categoria */}
                  <div
                    className="absolute inset-0 -z-10"
                    style={{
                      background: `radial-gradient(80% 120% at 85% 60%, color-mix(in srgb, ${s.bgColor} 70%, #fff) 0%, transparent 60%)`,
                    }}
                  />
                  <div
                    className="absolute inset-0 -z-10 opacity-40"
                    style={{
                      backgroundImage: `radial-gradient(${dark ? "rgb(0 0 0 / .2)" : "rgb(255 255 255 / .35)"} 1.2px, transparent 1.6px)`,
                      backgroundSize: "18px 18px",
                      maskImage: "linear-gradient(100deg, transparent 45%, #000 95%)",
                    }}
                  />
                  <div className="absolute -right-10 top-1/2 -z-10 size-[230px] -translate-y-1/2 rounded-full bg-white/25 shadow-[inset_0_-14px_30px_rgb(0_0_0/.08)] sm:-right-6 sm:size-[300px] lg:size-[320px]" />
                  <EmojiArt
                    emoji={emoji}
                    className="absolute -right-1 top-1/2 -z-10 -translate-y-1/2 rotate-[-10deg] text-[116px] transition-transform duration-700 ease-spring group-hover:rotate-[-2deg] group-hover:scale-110 motion-reduce:transition-none sm:right-8 sm:text-[160px] lg:right-10 lg:text-[176px]"
                  />
                  <span className="absolute bottom-4 right-4 -z-10 rotate-[8deg] sm:bottom-5 sm:right-6">
                    <StoreLogo
                      name={s.store.name}
                      logoUrl={s.store.logoUrl}
                      color={s.store.brandColor}
                      size={40}
                      className="ring-[3px] ring-white/80 shadow-[0_10px_20px_-8px_rgb(0_0_0/.5)] sm:!size-[48px]"
                    />
                  </span>
                </>
              )}
              <div className="flex max-w-[64%] flex-col p-5 sm:max-w-[58%] sm:p-7">
                <span
                  className={cn(
                    "inline-flex max-w-full items-center gap-1.5 self-start rounded-full px-2.5 py-1 font-mono text-[9.5px] font-medium uppercase tracking-[.12em] sm:text-[10px]",
                    dark ? "bg-black/10" : "bg-white/20",
                  )}
                >
                  <Megaphone className="size-3 shrink-0" />
                  <span className="truncate">Patrocinado · {s.store.name}</span>
                </span>
                <h3 className="mt-2.5 line-clamp-2 shrink-0 pb-0.5 font-display text-[22px] font-bold leading-[1] tracking-[-0.045em] sm:mt-3 sm:text-[32px] lg:text-[36px]">
                  {s.title}
                </h3>
                {s.subtitle && (
                  <p className="mt-1 line-clamp-1 shrink-0 text-[12.5px] font-medium leading-snug opacity-75 sm:mt-1.5 sm:line-clamp-2 sm:text-[14.5px]">{s.subtitle}</p>
                )}
                <span aria-hidden className="block h-2 shrink-0" />
                <span className="mt-auto flex items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold shadow-key transition-transform duration-300 ease-spring group-hover:-translate-y-0.5 sm:h-10 sm:px-4 sm:text-[13.5px]",
                      dark ? "bg-ink text-white" : "bg-white text-ink",
                    )}
                  >
                    {s.ctaLabel || "Ver loja"}
                    <ArrowRight className="size-4 transition-transform duration-300 ease-spring group-hover:translate-x-0.5" />
                  </span>
                  {s.couponCode && (
                    <span
                      className={cn(
                        "hidden items-center gap-1 rounded-full border-[1.5px] border-dashed px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-[.06em] sm:inline-flex",
                        dark ? "border-black/25" : "border-white/45",
                      )}
                    >
                      <TicketPercent className="size-3" />
                      {s.couponCode}
                    </span>
                  )}
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      {slides.length > 1 && (
        <div className="mt-3 flex items-center justify-center gap-4 sm:mt-4 sm:justify-between">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Escolher destaque">
            {slides.map((s, i) => {
              const on = i === index;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-label={`Ir para o destaque ${i + 1}`}
                  onClick={() => scrollTo(i)}
                  className={cn(
                    "relative h-1.5 overflow-hidden rounded-full transition-[width,background-color] duration-500 ease-spring motion-reduce:transition-none",
                    on ? "w-8 bg-fg/25" : "w-1.5 bg-fg-3/50 hover:bg-fg-3",
                  )}
                >
                  {on && (
                    <span
                      key={`${index}-${paused}`}
                      className="absolute inset-0 origin-left rounded-full bg-fg"
                      style={
                        reduced
                          ? undefined
                          : {
                              animation: `rs-progress ${AUTO_MS}ms linear both`,
                              animationPlayState: paused ? "paused" : "running",
                            }
                      }
                    />
                  )}
                </button>
              );
            })}
          </div>
          <div className="hidden gap-2 sm:flex">
            <button
              type="button"
              onClick={() => scrollTo(Math.max(0, index - 1))}
              className="grid size-9 place-items-center rounded-full border-[.5px] border-line-2 text-fg-2 transition-colors hover:bg-hover hover:text-fg disabled:opacity-40"
              disabled={index === 0}
              aria-label="Anterior"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollTo(Math.min(slides.length - 1, index + 1))}
              className="grid size-9 place-items-center rounded-full border-[.5px] border-line-2 text-fg-2 transition-colors hover:bg-hover hover:text-fg disabled:opacity-40"
              disabled={index >= slides.length - 1}
              aria-label="Próximo"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
