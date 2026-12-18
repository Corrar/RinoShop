"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Images, X } from "lucide-react";
import type { PublicPortfolioItem } from "@/lib/portfolio";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { cn } from "@/lib/utils";

const RAIL_MAX = 6;

/**
 * Seção "Trabalhos realizados" (ou "Galeria") da página da loja: fileira de cartões,
 * grade "Ver todos", visualizador com fotos grandes e a comparação de antes e depois.
 * `?trabalho=<id>` abre um trabalho direto.
 */
export function StorePortfolio({ items, title, service }: { items: PublicPortfolioItem[]; title: string; service: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [allOpen, setAllOpen] = useState(false);
  const current = items.find((i) => i.id === openId) ?? null;

  // link compartilhado: ?trabalho=<id> abre o trabalho e sai da URL; id velho é ignorado
  useEffect(() => {
    // depois da primeira pintura, como o ?produto= do cardápio
    const t = window.setTimeout(() => {
      const qs = new URLSearchParams(window.location.search);
      const id = qs.get("trabalho");
      if (id === null) return;
      qs.delete("trabalho");
      const rest = qs.toString();
      history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
      if (items.some((i) => i.id === id)) setOpenId(id);
    }, 0);
    return () => window.clearTimeout(t);
  }, [items]);

  if (items.length === 0) return null;
  const rail = items.slice(0, RAIL_MAX);

  return (
    <section id="trabalhos" aria-labelledby="trabalhos-titulo" className="mt-8 scroll-mt-24">
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 id="trabalhos-titulo" className="text-[20px] font-semibold text-ink">
          {title}
        </h2>
        {items.length > RAIL_MAX && (
          <button
            type="button"
            onClick={() => setAllOpen(true)}
            className="shrink-0 rounded-full px-3 py-1.5 text-[14px] font-semibold text-ink underline-offset-4 hover:underline"
          >
            Ver todos ({items.length})
          </button>
        )}
      </div>

      <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {rail.map((it) => (
          <li key={it.id} className="w-[min(62vw,230px)] shrink-0 snap-start">
            <WorkCard item={it} onOpen={() => setOpenId(it.id)} />
          </li>
        ))}
      </ul>

      <Modal open={allOpen} onClose={() => setAllOpen(false)} label={title} wide>
        <div className="flex items-center justify-between gap-3 px-5 pt-5">
          <h2 className="text-[19px] font-semibold text-ink">{title}</h2>
          <CloseButton onClick={() => setAllOpen(false)} />
        </div>
        <ul className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3">
          {items.map((it) => (
            <li key={it.id}>
              <WorkCard
                item={it}
                onOpen={() => {
                  setAllOpen(false);
                  setOpenId(it.id);
                }}
              />
            </li>
          ))}
        </ul>
      </Modal>

      <Modal open={current !== null} onClose={() => setOpenId(null)} label={current?.title ?? title}>
        {current && <Viewer key={current.id} item={current} service={service} onClose={() => setOpenId(null)} />}
      </Modal>
    </section>
  );
}

function WorkCard({ item, onOpen }: { item: PublicPortfolioItem; onOpen: () => void }) {
  const ba = item.kind === "BEFORE_AFTER";
  return (
    <button type="button" onClick={onOpen} className="group grid w-full gap-2 text-left">
      <span className="relative block aspect-[4/5] overflow-hidden rounded-[18px] bg-sunken">
        {ba ? (
          <>
            <span className="absolute inset-y-0 left-0 w-1/2 overflow-hidden">
              <UploadedImage src={item.images[0]} alt="" sizes="(max-width: 640px) 31vw, 115px" className="size-full object-cover" />
            </span>
            <span className="absolute inset-y-0 right-0 w-1/2 overflow-hidden">
              <UploadedImage src={item.images[1]} alt="" sizes="(max-width: 640px) 31vw, 115px" className="size-full object-cover" />
            </span>
            <span aria-hidden className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white/90" />
            <Chip>Antes | Depois</Chip>
          </>
        ) : (
          <>
            <UploadedImage
              src={item.images[0]}
              alt=""
              sizes="(max-width: 640px) 62vw, 230px"
              className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
            {item.images.length > 1 && (
              <Chip>
                <Images className="size-3.5" aria-hidden />
                {item.images.length}
              </Chip>
            )}
          </>
        )}
      </span>
      <span className="min-w-0 px-0.5">
        <span className="block truncate text-[15px] font-semibold text-ink">{item.title}</span>
        {item.details && <span className="block truncate text-[13.5px] text-fg-2">{item.details}</span>}
      </span>
    </button>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[12px] font-semibold text-white backdrop-blur-sm">
      {children}
    </span>
  );
}

function CloseButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Fechar"
      className={cn("grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink hover:bg-hover", className)}
    >
      <X className="size-5" />
    </button>
  );
}

/** Janela nativa (<dialog>): Esc e o fundo fecham; a página por trás não rola */
function Modal({
  open,
  onClose,
  label,
  wide = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      const root = document.documentElement;
      const before = root.style.overflow;
      root.style.overflow = "hidden";
      return () => {
        root.style.overflow = before;
      };
    }
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={cn(
        "m-auto max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] overflow-y-auto overscroll-contain rounded-[24px] bg-card p-0 text-fg shadow-float backdrop:bg-black/70",
        wide ? "max-w-[720px]" : "max-w-[520px]",
      )}
    >
      {open && children}
    </dialog>
  );
}

function Viewer({ item, service, onClose }: { item: PublicPortfolioItem; service: boolean; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const start = useRef<number | null>(null);
  const many = item.kind === "GALLERY" && item.images.length > 1;
  const go = (step: number) => setIndex((i) => (i + step + item.images.length) % item.images.length);

  function onDown(e: ReactPointerEvent) {
    start.current = e.clientX;
  }
  function onUp(e: ReactPointerEvent) {
    if (start.current === null) return;
    const dx = e.clientX - start.current;
    start.current = null;
    if (many && Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
  }

  function openService() {
    if (!item.product) return;
    const id = item.product.id;
    onClose();
    // o cardápio já abre o produto pelo #add-<id>
    window.setTimeout(() => {
      window.location.hash = `add-${id}`;
    }, 60);
  }

  return (
    <div>
      <div className="relative bg-black">
        {item.kind === "BEFORE_AFTER" ? (
          <BeforeAfter before={item.images[0]} after={item.images[1]} />
        ) : (
          <div
            className="relative aspect-[4/5] touch-pan-y select-none"
            onPointerDown={onDown}
            onPointerUp={onUp}
            onPointerCancel={() => (start.current = null)}
          >
            <UploadedImage
              key={item.images[index]}
              src={item.images[index]}
              alt={`${item.title}, foto ${index + 1} de ${item.images.length}`}
              sizes="(max-width: 560px) 100vw, 520px"
              className="size-full object-contain"
              priority
            />
            {many && (
              <>
                <span className="absolute left-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-[12.5px] font-semibold text-white" aria-live="polite">
                  {index + 1} de {item.images.length}
                </span>
                <ArrowButton side="left" onClick={() => go(-1)} />
                <ArrowButton side="right" onClick={() => go(1)} />
              </>
            )}
          </div>
        )}
        <CloseButton onClick={onClose} className="absolute right-3 top-3 bg-white/90 hover:bg-white" />
      </div>

      <div className="grid gap-1.5 p-5">
        <h3 className="text-[19px] font-semibold leading-tight tracking-[-0.01em] text-ink">{item.title}</h3>
        {item.details && <p className="text-[14px] font-medium text-fg-2">{item.details}</p>}
        {item.description && <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-fg">{item.description}</p>}
        {item.product && (
          <button
            type="button"
            onClick={openService}
            className="mt-3 inline-flex h-12 items-center justify-center rounded-full bg-ink px-6 text-[15px] font-semibold text-white hover:bg-ink/90"
          >
            {service ? "Ver serviço" : "Ver produto"}: {item.product.name}
          </button>
        )}
      </div>
    </div>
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
        "absolute top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow-float hover:bg-white",
        side === "left" ? "left-3" : "right-3",
      )}
    >
      <Icon className="size-5" />
    </button>
  );
}

/** Antes e depois: a foto de antes fica por cima e é recortada pela barra */
export function BeforeAfter({ before, after }: { before: string; after: string }) {
  const [v, setV] = useState(50);
  return (
    <div className="relative aspect-[4/5] select-none overflow-hidden">
      <UploadedImage src={after} alt="Depois" sizes="(max-width: 560px) 100vw, 520px" className="absolute inset-0 size-full object-cover" priority />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - v}% 0 0)` }}>
        <UploadedImage src={before} alt="Antes" sizes="(max-width: 560px) 100vw, 520px" className="size-full object-cover" priority />
      </div>
      <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/65 px-2.5 py-1 text-[12.5px] font-semibold text-white">Antes</span>
      <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/65 px-2.5 py-1 text-[12.5px] font-semibold text-white">Depois</span>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white" style={{ left: `${v}%` }}>
        <span className="absolute left-1/2 top-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-ink shadow-float">
          <ChevronLeft className="-mr-1 size-4" />
          <ChevronRight className="-ml-1 size-4" />
        </span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={v}
        onChange={(e) => setV(Number(e.target.value))}
        aria-label="Comparar antes e depois"
        className="absolute inset-0 size-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
