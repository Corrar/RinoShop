"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { PromoBannerArt, type PromoBannerData } from "./promo-banner";
import { CoverArt } from "./home/cover-art";
import { COVER_H } from "./home/cover-size";
import { useCoverBar } from "./home/use-cover-bar";
import { track, trackImpressionOnce } from "./track";

const AUTO_MS = 5500;

const REDUCED_MQ = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (cb: () => void) => {
  const mq = window.matchMedia(REDUCED_MQ);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/**
 * Carrossel de banners promocionais estilo iFood (scroll-snap, arrastar,
 * avanço automático, pontinhos). Banners pagos registram impressão (≥60%
 * visível) e clique; os demais são só links.
 */
export function HeroCarousel({
  banners,
  label = "Destaques",
  look = "banner",
  className,
}: {
  banners: PromoBannerData[];
  label?: string;
  /** "cover": topo do Início; no celular a foto ocupa a tela de ponta a ponta, por trás do cabeçalho */
  look?: "banner" | "cover";
  className?: string;
}) {
  const cover = look === "cover";
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(false);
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
        const kids = (Array.from(el.children) as HTMLElement[]).filter((k) => k.offsetWidth > 0);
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
        // chegou na cópia do primeiro: volta ao começo sem a pessoa ver, e o carrossel segue sempre para a frente
        if (kids[best]?.dataset.index === undefined && bestDist < 2) {
          el.scrollTo({ left: 0, behavior: "instant" });
        }
        setIndex(Number(kids[best]?.dataset.index ?? 0));
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  // aba oculta pausa (e ao voltar o tempo recomeça do zero, junto com a barrinha)
  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const running = !paused && !hidden && !reduced && banners.length > 1;

  // avanço automático (pausa com hover/toque/foco/aba oculta/movimento reduzido)
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => {
      const el = trackRef.current;
      if (!el) return;
      const copy = el.children[banners.length] as HTMLElement | undefined;
      if (index === banners.length - 1 && copy && copy.offsetWidth > 0) return scrollTo(banners.length);
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
      scrollTo(atEnd ? 0 : (index + 1) % banners.length);
    }, AUTO_MS);
    return () => clearTimeout(t);
  }, [running, index, banners.length, scrollTo]);

  // impressões dos anúncios: slide ≥60% visível
  useEffect(() => {
    const el = trackRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const b = banners[Number((e.target as HTMLElement).dataset.index)];
          if (b?.ad) trackImpressionOnce(b.ad.storeId, b.ad.promotionId, b.ad.source);
        }
      },
      { root: el, threshold: 0.6 },
    );
    Array.from(el.children).forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, [banners]);

  useCoverBar(trackRef, cover, index);

  if (banners.length === 0) return null;

  return (
    <div
      data-cover={cover || undefined}
      className={cn("relative", cover && "-mx-4 max-md:mt-[calc(-48px-env(safe-area-inset-top))] sm:-mx-6 md:mx-0", className)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      aria-roledescription="carrossel"
      aria-label={label}
    >
      <div
        ref={trackRef}
        className={cn(
          "no-scrollbar flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain",
          cover
            ? "md:-mx-6 md:scroll-px-6 md:gap-4 md:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0"
            : "-mx-4 scroll-px-4 gap-2.5 px-4 sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0",
        )}
      >
        {banners.map((b, i) => (
          <Link
            key={b.id}
            data-index={i}
            href={b.href}
            onClick={() => b.ad && track({ storeId: b.ad.storeId, type: "AD_CLICK", source: b.ad.source, refId: b.ad.promotionId })}
            className={cn(
              "group relative block shrink-0 snap-start overflow-hidden",
              cover
                ? cn(COVER_H, "w-full snap-always md:h-[320px] md:rounded-[28px]", banners.length > 1 && "md:w-[64%] lg:w-[calc(50%-8px)]")
                : cn("press h-[140px] rounded-[16px] sm:h-[196px] lg:h-[212px]", banners.length === 1 ? "w-full" : "w-[88%] sm:w-[64%] lg:w-[calc(50%-8px)]"),
            )}
            aria-roledescription="slide"
            aria-label={`${i + 1} de ${banners.length}: ${b.title}${b.photo ? `, ${b.photo.price}, ${b.photo.when}` : ""}${b.couponCode ? `, cupom ${b.couponCode}` : ""}${b.ad ? " (patrocinado)" : ""}`}
          >
            {cover ? <CoverArt banner={b} priority={i === 0} /> : <PromoBannerArt banner={b} sponsored={Boolean(b.ad)} />}
          </Link>
        ))}
        {cover && banners.length > 1 && (
          <span aria-hidden inert className={cn(COVER_H, "relative block w-full shrink-0 snap-start snap-always overflow-hidden md:hidden")}>
            <CoverArt banner={banners[0]} />
          </span>
        )}
      </div>

      {banners.length > 1 && (
        <div className={cn("flex items-center justify-center gap-4 lg:justify-between", cover ? "max-md:absolute max-md:inset-x-0 max-md:bottom-[34px] md:mt-2.5" : "mt-1.5 sm:mt-2.5")}>
          <span className="hidden lg:block lg:w-[76px]" />
          <div className="flex items-center" role="tablist" aria-label="Escolher destaque">
            {banners.map((b, i) => {
              const on = i === index;
              return (
                // o botão tem 24px de altura para o dedo acertar; o tracinho visível fica dentro
                <button
                  key={b.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-label={`Ir para o destaque ${i + 1}`}
                  onClick={() => scrollTo(i)}
                  className={cn("hit-y group relative grid h-6 min-w-6 place-items-center px-[3px]", cover && "max-md:min-w-0")}
                >
                  <span
                    className={cn(
                      "relative block h-1.5 overflow-hidden rounded-full transition-[width,background-color] duration-500 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none",
                      on ? (running ? "w-7 bg-line-2" : "w-7 bg-ink") : "w-1.5 bg-line-2 group-hover:bg-fg-3",
                      cover && (on ? (running ? "max-md:w-5 max-md:bg-white/40" : "max-md:w-5 max-md:bg-white") : "max-md:bg-white/40"),
                      cover && "max-md:h-[5px]",
                    )}
                  >
                    {/* tempo até o próximo destaque; recomeça a cada troca ou ao retomar */}
                    {on && running && (
                      <span
                        key={`${index}-${b.id}`}
                        aria-hidden
                        className={cn("hero-progress absolute inset-0 rounded-full bg-ink", cover && "max-md:bg-white")}
                        style={{ "--hero-ms": `${AUTO_MS}ms` } as React.CSSProperties}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="hidden gap-2 lg:flex">
            <button
              type="button"
              onClick={() => scrollTo(Math.max(0, index - 1))}
              className="grid size-8 place-items-center rounded-full border border-line-2 text-fg-2 transition-colors hover:bg-sunken disabled:opacity-40"
              disabled={index === 0}
              aria-label="Anterior"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollTo(Math.min(banners.length - 1, index + 1))}
              className="grid size-8 place-items-center rounded-full border border-line-2 text-fg-2 transition-colors hover:bg-sunken disabled:opacity-40"
              disabled={index >= banners.length - 1}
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
