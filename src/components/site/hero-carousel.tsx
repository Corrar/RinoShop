"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Megaphone } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { HeroSlide } from "@/lib/queries/public";
import { cn, readableOn } from "@/lib/utils";
import { track, trackImpressionOnce } from "./track";

const AUTO_MS = 5500;

/** Carrossel de banners pagos (HOME_HERO): scroll-snap + avanço automático */
export function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const scrollTo = useCallback((i: number) => {
    const el = trackRef.current;
    if (!el) return;
    const child = el.children[i] as HTMLElement | undefined;
    if (child) el.scrollTo({ left: child.offsetLeft - el.offsetLeft - parseFloat(getComputedStyle(el).paddingLeft || "0"), behavior: "smooth" });
  }, []);

  // índice ativo conforme o scroll
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const kids = Array.from(el.children) as HTMLElement[];
        const left = el.scrollLeft;
        let best = 0;
        let bestDist = Infinity;
        kids.forEach((k, i) => {
          const d = Math.abs(k.offsetLeft - el.offsetLeft - left - parseFloat(getComputedStyle(el).paddingLeft || "0"));
          if (d < bestDist) {
            bestDist = d;
            best = i;
          }
        });
        setIndex(best);
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  // avanço automático (pausa com hover/toque/aba oculta/redução de movimento)
  useEffect(() => {
    if (paused || slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => {
      if (document.hidden) return;
      const el = trackRef.current;
      if (!el) return;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
      scrollTo(atEnd ? 0 : (index + 1) % slides.length);
    }, AUTO_MS);
    return () => clearInterval(t);
  }, [paused, index, slides.length, scrollTo]);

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
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      aria-roledescription="carrossel"
      aria-label="Destaques patrocinados"
    >
      <div
        ref={trackRef}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6 lg:-mx-8 lg:scroll-px-8 lg:px-8"
      >
        {slides.map((s, i) => {
          const fg = readableOn(s.bgColor);
          const dark = fg === "#0B0B0B";
          return (
            <Link
              key={s.id}
              data-index={i}
              href={`/loja/${s.store.slug}?from=AD`}
              onClick={() => track({ storeId: s.store.id, type: "AD_CLICK", source: "HOME", refId: s.id })}
              className="group relative isolate flex min-h-[200px] w-[88%] shrink-0 snap-start overflow-hidden rounded-[28px] shadow-vivid sm:h-[248px] sm:w-[72%] lg:h-[280px] lg:w-[calc(50%-8px)]"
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
                  {/* decoração: pontinhos + bolhas */}
                  <div
                    className="absolute inset-0 -z-10 opacity-40"
                    style={{
                      backgroundImage: `radial-gradient(${dark ? "rgb(0 0 0 / .22)" : "rgb(255 255 255 / .35)"} 1.2px, transparent 1.6px)`,
                      backgroundSize: "18px 18px",
                      maskImage: "linear-gradient(100deg, transparent 40%, #000 90%)",
                    }}
                  />
                  <div className="absolute -bottom-16 -right-10 -z-10 size-64 rounded-full bg-white/25 blur-[2px] transition-transform duration-700 ease-spring group-hover:scale-110 sm:size-80" />
                  <div className="absolute -right-4 top-6 -z-10 rotate-[8deg] transition-transform duration-500 ease-spring group-hover:rotate-[2deg] group-hover:scale-105 sm:right-8 sm:top-10">
                    <StoreLogo
                      name={s.store.name}
                      logoUrl={s.store.logoUrl}
                      color={dark ? "#0B0B0B" : "#FFFFFF"}
                      size={112}
                      className="opacity-95 shadow-[0_30px_60px_-20px_rgb(0_0_0/.5)] max-sm:!size-[84px] max-sm:!text-[30px]"
                    />
                  </div>
                </>
              )}
              <div className="flex max-w-[76%] flex-col p-5 sm:max-w-[64%] sm:p-7">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 self-start rounded-full px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[.12em]",
                    dark ? "bg-black/10" : "bg-white/20",
                  )}
                >
                  <Megaphone className="size-3" /> Patrocinado<span className="hidden sm:inline"> · {s.store.name}</span>
                </span>
                <h3 className="mt-3 line-clamp-3 pb-0.5 font-display text-[24px] font-bold leading-[1.02] tracking-[-0.045em] sm:text-[34px] lg:text-[38px]">
                  {s.title}
                </h3>
                {s.subtitle && <p className="mt-1.5 line-clamp-2 text-[13px] font-medium opacity-75 sm:text-[15px]">{s.subtitle}</p>}
                <span aria-hidden className="block h-4 shrink-0" />
                <span
                  className={cn(
                    "mt-auto inline-flex h-10 shrink-0 items-center gap-2 self-start rounded-full px-4 text-[13.5px] font-semibold shadow-key transition-transform duration-300 ease-spring group-hover:-translate-y-0.5",
                    dark ? "bg-ink text-white" : "bg-white text-ink",
                  )}
                >
                  {s.ctaLabel || "Ver loja"}
                  <ArrowRight className="size-4 transition-transform duration-300 ease-spring group-hover:translate-x-0.5" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      {slides.length > 1 && (
        <div className="mt-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Escolher destaque">
            {slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`Ir para o destaque ${i + 1}`}
                onClick={() => scrollTo(i)}
                className={cn(
                  "h-1.5 rounded-full transition-all duration-500 ease-spring",
                  i === index ? "w-7 bg-fg" : "w-1.5 bg-fg-3/50 hover:bg-fg-3",
                )}
              />
            ))}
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
