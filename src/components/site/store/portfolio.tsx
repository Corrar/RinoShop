"use client";

import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Images, Share2 } from "lucide-react";
import type { PublicPortfolioItem } from "@/lib/portfolio";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { Rail } from "@/components/site/rail";
import { Sheet, SheetClose } from "@/components/site/store/sheet";
import { shareLink } from "@/components/site/share";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const RAIL_MAX = 6;

type Props = { items: PublicPortfolioItem[]; title: string; service: boolean; storeId: string; slug: string };

/**
 * Seção "Trabalhos realizados" (ou "Galeria") da página da loja: fileira de cartões,
 * grade "Ver todos", visualizador com fotos grandes e a comparação de antes e depois.
 * As janelas são o Sheet da loja: o Voltar do celular fecha a janela, não sai da página.
 * `?trabalho=<id>` abre um trabalho direto.
 */
export function StorePortfolio({ items, title, service, storeId, slug }: Props) {
  // o id fica guardado ao fechar: a janela some com animação ainda mostrando o trabalho
  const [viewId, setViewId] = useState<string | null>(null);
  const [viewOpen, setViewOpen] = useState(false);
  const [allOpen, setAllOpen] = useState(false);
  const current = items.find((i) => i.id === viewId) ?? null;
  const gridTitleId = useId();

  function open(id: string) {
    setViewId(id);
    setViewOpen(true);
  }

  // link compartilhado: ?trabalho=<id> abre o trabalho e sai da URL; id velho é ignorado
  useEffect(() => {
    // depois da primeira pintura, como o ?produto= do cardápio
    const t = window.setTimeout(() => {
      const qs = new URLSearchParams(window.location.search);
      const id = qs.get("trabalho");
      if (id === null) return;
      qs.delete("trabalho");
      const rest = qs.toString();
      history.replaceState(history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
      if (items.some((i) => i.id === id)) {
        setViewId(id);
        setViewOpen(true);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [items]);

  /** "Ver serviço": fecha as janelas e deixa o cardápio abrir o produto pelo #add-<id> */
  function openProduct(productId: string) {
    setViewOpen(false);
    setAllOpen(false);
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      window.removeEventListener("popstate", go);
      window.location.hash = `add-${productId}`;
    };
    // espera o Voltar que tira a entrada da janela, senão ele desfaria o hash
    window.addEventListener("popstate", go);
    window.setTimeout(go, 450);
  }

  async function share(item: PublicPortfolioItem) {
    const r = await shareLink({ storeId, title: item.title, text: `${item.title} · ${title}`, path: `/loja/${slug}?trabalho=${item.id}` });
    if (r === "copied") toast.success("Link copiado.");
    else if (r === "failed") toast.error("Não deu para compartilhar agora.");
  }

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

      <Rail>
        {rail.map((it) => (
          <div key={it.id} className="w-[min(62vw,230px)] shrink-0 snap-start">
            <WorkCard item={it} onOpen={() => open(it.id)} />
          </div>
        ))}
      </Rail>

      <Sheet open={allOpen} onClose={() => setAllOpen(false)} labelledBy={gridTitleId} size="lg">
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-6">
          <h2 id={gridTitleId} className="text-[19px] font-semibold text-ink">
            {title}
          </h2>
          <SheetClose onClick={() => setAllOpen(false)} />
        </div>
        <ul className="grid grid-cols-2 gap-3 overflow-y-auto overscroll-contain p-5 pt-2 sm:grid-cols-3">
          {items.map((it) => (
            <li key={it.id}>
              {/* abre por cima da grade: fechar o trabalho volta para a grade */}
              <WorkCard item={it} onOpen={() => open(it.id)} />
            </li>
          ))}
        </ul>
      </Sheet>

      <Sheet open={viewOpen && current !== null} onClose={() => setViewOpen(false)} label={current?.title ?? title} size="md" showHandle={false}>
        {current && (
          <Viewer
            key={current.id}
            item={current}
            service={service}
            onClose={() => setViewOpen(false)}
            onProduct={openProduct}
            onShare={() => void share(current)}
          />
        )}
      </Sheet>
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

function Viewer({
  item,
  service,
  onClose,
  onProduct,
  onShare,
}: {
  item: PublicPortfolioItem;
  service: boolean;
  onClose: () => void;
  onProduct: (productId: string) => void;
  onShare: () => void;
}) {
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

  return (
    <div className="overflow-y-auto overscroll-contain">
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
        <div className="absolute right-3 top-3 flex gap-2">
          <button
            type="button"
            onClick={onShare}
            aria-label="Compartilhar este trabalho"
            className="grid size-9 place-items-center rounded-full bg-white text-ink shadow-[0_2px_8px_rgb(0_0_0/.18)] hover:bg-sunken"
          >
            <Share2 className="size-[18px]" />
          </button>
          <SheetClose onClick={onClose} tone="glass" />
        </div>
      </div>

      <div className="grid gap-1.5 p-5">
        <h3 className="text-[19px] font-semibold leading-tight tracking-[-0.01em] text-ink">{item.title}</h3>
        {item.details && <p className="text-[14px] font-medium text-fg-2">{item.details}</p>}
        {item.description && <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-fg">{item.description}</p>}
        {item.product && (
          <button
            type="button"
            onClick={() => item.product && onProduct(item.product.id)}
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

/**
 * Antes e depois: a foto de antes fica por cima e é recortada pela barra.
 * Arrasta em qualquer ponto da foto (o range nativo do iOS só mexe pela bolinha);
 * o range escondido segue para teclado e leitor de tela.
 */
export function BeforeAfter({ before, after }: { before: string; after: string }) {
  const [v, setV] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  function at(clientX: number) {
    const r = box.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    setV(Math.round(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100))));
  }
  function onDown(e: ReactPointerEvent<HTMLDivElement>) {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    at(e.clientX);
  }
  function onMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragging.current) at(e.clientX);
  }
  function onUp() {
    dragging.current = false;
  }

  return (
    <div
      ref={box}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      className="group relative aspect-square cursor-ew-resize touch-pan-y select-none overflow-hidden"
    >
      <UploadedImage src={after} alt="Depois" sizes="(max-width: 560px) 100vw, 540px" className="absolute inset-0 size-full object-cover" priority />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - v}% 0 0)` }}>
        <UploadedImage src={before} alt="Antes" sizes="(max-width: 560px) 100vw, 540px" className="size-full object-cover" priority />
      </div>
      <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/65 px-2.5 py-1 text-[12.5px] font-semibold text-white">Antes</span>
      <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/65 px-2.5 py-1 text-[12.5px] font-semibold text-white">Depois</span>
      <input
        type="range"
        min={0}
        max={100}
        value={v}
        onChange={(e) => setV(Number(e.target.value))}
        aria-label="Comparar antes e depois"
        aria-valuetext={`${v}% da foto de antes`}
        className="pointer-events-none absolute inset-0 size-full opacity-0"
      />
      <span aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white" style={{ left: `${v}%` }}>
        <span className="absolute left-1/2 top-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-ink shadow-float group-has-[input:focus-visible]:ring-4 group-has-[input:focus-visible]:ring-white/60 group-has-[input:focus-visible]:outline-2 group-has-[input:focus-visible]:outline-ink">
          <ChevronLeft className="-mr-1 size-4" />
          <ChevronRight className="-ml-1 size-4" />
        </span>
      </span>
    </div>
  );
}
