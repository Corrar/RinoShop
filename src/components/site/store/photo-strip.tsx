"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { reducedMotion } from "@/components/site/cart/fly-to-cart";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { cn } from "@/lib/utils";
import { SHOWN, TALL, fillsColumn, onPhoto } from "./photo-color";

/* Peça com mais de uma foto: uma do lado da outra, para passar com o dedo (rolagem do próprio navegador) */

/** Qual foto está à vista e como ir para outra. `pick` = a cor escolhida: quando ela muda, a fila vai para `to(foto à vista)`; null = fica onde está */
export function useStrip(count: number, artRef: RefObject<HTMLElement | null>, pick: string | null, to: (color: string, at: number) => number | null) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(0);
  const at = Math.max(0, Math.min(seen, count - 1));
  const go = useCallback(
    (i: number, still = false) => {
      const el = ref.current;
      // depois da última vem a primeira
      if (el) el.scrollTo({ left: ((i + count) % count) * el.clientWidth, behavior: still || reducedMotion() ? "auto" : "smooth" });
    },
    [count],
  );
  const onScroll = () => {
    const el = ref.current;
    if (el?.clientWidth) setSeen(Math.round(el.scrollLeft / el.clientWidth));
  };
  // só quando a cor muda: a foto que a pessoa passou com o dedo fica. Abriu já com cor (editar da sacola): começa nela
  const last = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const next = pick !== null && pick !== last.current ? to(pick, at) : null;
    if (next !== null) go(next, last.current === undefined);
    last.current = pick;
  }, [pick, to, at, go]);
  // quem mede a cor do alto lê de novo
  useEffect(() => void artRef.current?.dispatchEvent(new Event(SHOWN)), [at, artRef]);
  return { ref, at, count, go, onScroll };
}
type Strip = ReturnType<typeof useStrip>;

export function PhotoStrip({ strip: { ref, at, go, onScroll }, urls, name, art }: { strip: Strip; urls: readonly string[]; name: string; /** no lugar da foto que não abre */ art: ReactNode }) {
  return (
    <div
      ref={ref}
      role="group"
      aria-label={`Fotos de ${name}`}
      tabIndex={0}
      onScroll={onScroll}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        go(at + step);
      }}
      className="no-scrollbar absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-ink/40"
    >
      {urls.map((url, i) => (
        <Slide key={url} url={url} name={name} label={`Foto ${i + 1} de ${urls.length}`} first={i === 0} art={art} />
      ))}
    </div>
  );
}

function Slide({ url, name, label, first, art }: { url: string; name: string; label: string; first: boolean; art: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // cada foto tem o seu formato: a em pé aparece inteira no computador
  const [fill, setFill] = useState(true);
  useEffect(
    () =>
      onPhoto(box.current, () => {
        const img = [...(box.current?.querySelectorAll("img") ?? [])].find((x) => x.alt);
        if (img?.naturalWidth) setFill(fillsColumn(img.naturalWidth, img.naturalHeight));
      }),
    [],
  );
  return (
    <div ref={box} role="group" aria-label={label} className="relative h-full w-full shrink-0 snap-start snap-always overflow-hidden">
      <UploadedImage src={url} alt="" sizes="(max-width: 639px) 1px, 240px" className="scale-125 object-cover opacity-80 blur-2xl max-sm:hidden" fallback={null} />
      <UploadedImage src={url} alt={name} sizes="(max-width: 639px) 100vw, 480px" priority={first} className={cn("object-cover max-sm:object-top", fill ? TALL : "sm:object-contain")} fallback={art} />
    </div>
  );
}

/** Só o desenho: o fundo escuro segura a leitura em foto clara */
export function Dots({ at, count }: Pick<Strip, "at" | "count">) {
  return (
    <span aria-hidden className="flex items-center gap-1.5 rounded-full bg-black/35 px-2 py-1.5">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} className={cn("h-1.5 rounded-full bg-white transition-[width,opacity] duration-200 motion-reduce:transition-none", i === at ? "w-4" : "w-1.5 opacity-60")} />
      ))}
    </span>
  );
}

/** Pontinhos: em qual foto está */
export function StripDots({ at, count }: Strip) {
  return (
    <span className="justify-self-center">
      <Dots at={at} count={count} />
      <span role="status" className="sr-only">
        Foto {at + 1} de {count}
      </span>
    </span>
  );
}

/** Computador: sem o dedo, duas setas pequenas */
export function StripArrows({ at, go }: Pick<Strip, "at" | "go">) {
  const round = "press absolute top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-card/90 text-ink shadow-[0_2px_10px_rgb(0_0_0/.16)] hover:bg-card max-sm:hidden";
  return (
    <>
      <button type="button" aria-label="Foto anterior" onClick={() => go(at - 1)} className={cn(round, "left-3")}>
        <ChevronLeft className="size-[19px] -translate-x-px" strokeWidth={2.4} aria-hidden />
      </button>
      <button type="button" aria-label="Próxima foto" onClick={() => go(at + 1)} className={cn(round, "right-3")}>
        <ChevronRight className="size-[19px] translate-x-px" strokeWidth={2.4} aria-hidden />
      </button>
    </>
  );
}
