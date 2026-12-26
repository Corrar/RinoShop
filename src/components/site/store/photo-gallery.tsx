"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { cn } from "@/lib/utils";

/** Fotos grandes de um item: desliza com o dedo, setas, contador e (opcional) miniaturas */
export function PhotoGallery({
  images,
  title,
  className,
  thumbs,
  empty,
}: {
  images: string[];
  title: string;
  /** proporção da área da foto */
  className?: string;
  thumbs?: boolean;
  /** o que aparece quando ainda não há foto */
  empty?: ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const start = useRef<number | null>(null);
  const many = images.length > 1;
  const at = Math.min(index, images.length - 1);
  const go = (step: number) => setIndex((at + step + images.length) % images.length);

  function onUp(e: ReactPointerEvent) {
    if (start.current === null) return;
    const dx = e.clientX - start.current;
    start.current = null;
    if (many && Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
  }

  if (!images.length) return empty ?? <div className={cn("bg-sunken", className)} />;
  return (
    <>
      <div
        className={cn("relative touch-pan-y select-none", className)}
        onPointerDown={(e) => (start.current = e.clientX)}
        onPointerUp={onUp}
        onPointerCancel={() => (start.current = null)}
        onDragStart={(e) => e.preventDefault()}
      >
        <UploadedImage
          key={images[at]}
          src={images[at]}
          alt={`${title}, foto ${at + 1} de ${images.length}`}
          sizes="(max-width: 560px) 100vw, 520px"
          className="size-full object-contain"
          priority
        />
        {/* a próxima já vem carregada: passar 20 fotos no 4G não fica piscando */}
        {many && (
          <span aria-hidden className="pointer-events-none absolute inset-0 opacity-0">
            <UploadedImage key={images[(at + 1) % images.length]} src={images[(at + 1) % images.length]} alt="" sizes="(max-width: 560px) 100vw, 520px" className="size-full object-contain" priority />
          </span>
        )}
        {many && (
          <>
            <span className="absolute left-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-[12px] font-semibold sm:text-[12.5px] text-white" aria-live="polite">
              {at + 1} de {images.length}
            </span>
            <ArrowButton side="left" onClick={() => go(-1)} />
            <ArrowButton side="right" onClick={() => go(1)} />
          </>
        )}
      </div>
      {thumbs && many && (
        <ul className="no-scrollbar flex gap-1.5 overflow-x-auto p-1.5" aria-label="Todas as fotos">
          {images.map((src, i) => (
            <li key={src} className="shrink-0">
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Ver a foto ${i + 1}`}
                aria-current={i === at || undefined}
                className={cn("relative block h-12 w-16 overflow-hidden rounded-[8px] bg-white/10 transition-opacity", i === at ? "ring-2 ring-white" : "opacity-60 hover:opacity-100")}
              >
                <UploadedImage src={src} alt="" sizes="64px" className="size-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ArrowButton({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "left" ? "Foto anterior" : "Próxima foto"}
      className={cn(
        "hit absolute top-1/2 grid size-9 -translate-y-1/2 sm:size-10 place-items-center rounded-full bg-card/90 text-ink shadow-float hover:bg-card",
        side === "left" ? "left-3" : "right-3",
      )}
    >
      <Icon className="size-[18px] sm:size-5" />
    </button>
  );
}
