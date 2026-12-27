"use client";

import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Images, Share2 } from "lucide-react";
import type { PublicPortfolioItem } from "@/lib/portfolio";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { Rail } from "@/components/site/rail";
import { PhotoGallery } from "@/components/site/store/photo-gallery";
import { useStorePage } from "@/components/site/cart/cart-context";
import { Sheet, SheetClose } from "@/components/site/store/sheet";
import { getQuoteDraft, setQuoteDraft } from "@/components/site/quote/quote-draft";
import { similarWorkText } from "@/components/site/quote/quote-form";
import { shareLink } from "@/components/site/share";
import { toast } from "@/components/ui/toast";
import { takeUrlParam } from "@/lib/url-param";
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
  // "Ver serviço": o produto abre por cima do trabalho, e o Voltar fecha um de cada vez
  const { openProduct, openQuote, store } = useStorePage();

  function open(id: string) {
    setViewId(id);
    setViewOpen(true);
  }

  // link compartilhado: ?trabalho=<id> abre o trabalho e sai da URL; id velho é ignorado
  useEffect(() => {
    // depois da primeira pintura, como o ?produto= do cardápio
    const t = window.setTimeout(() => {
      const id = takeUrlParam("trabalho");
      if (id === null) return;
      if (items.some((i) => i.id === id)) {
        setViewId(id);
        setViewOpen(true);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [items]);

  /** o formulário abre por cima do trabalho, já dizendo qual é */
  function askSimilar(item: PublicPortfolioItem) {
    setQuoteDraft(storeId, { text: similarWorkText(getQuoteDraft(storeId).text, item.title) });
    openQuote();
  }

  async function share(item: PublicPortfolioItem) {
    const r = await shareLink({ storeId, title: item.title, text: `${item.title} · ${title}`, path: `/loja/${slug}?trabalho=${item.id}` });
    if (r === "copied") toast.success("Link copiado.");
    else if (r === "failed") toast.error("Não deu para compartilhar agora.");
  }

  if (items.length === 0) return null;
  const rail = items.slice(0, RAIL_MAX);

  return (
    <section id="trabalhos" aria-labelledby="trabalhos-titulo" className="mt-6 scroll-mt-24 sm:mt-8">
      <div className="mb-2.5 flex sm:mb-3 items-end justify-between gap-3">
        <h2 id="trabalhos-titulo" className="text-[16px] sm:text-[20px] font-semibold text-ink">
          {title}
        </h2>
        {items.length > RAIL_MAX && (
          <button
            type="button"
            onClick={() => setAllOpen(true)}
            className="hit relative shrink-0 rounded-full px-2 text-[13px] font-semibold sm:px-3 sm:py-1.5 sm:text-[14px] text-ink underline-offset-4 hover:underline"
          >
            Ver todos ({items.length})
          </button>
        )}
      </div>

      <Rail>
        {rail.map((it) => (
          <div key={it.id} className="w-[min(44vw,180px)] shrink-0 snap-start sm:w-[min(62vw,230px)]">
            <WorkCard item={it} onOpen={() => open(it.id)} />
          </div>
        ))}
      </Rail>

      <Sheet open={allOpen} onClose={() => setAllOpen(false)} labelledBy={gridTitleId} size="lg">
        <div className="flex items-center justify-between gap-3 px-4 pb-1.5 pt-5 sm:px-5 sm:pb-2 sm:pt-6">
          <h2 id={gridTitleId} className="text-[16px] sm:text-[19px] font-semibold text-ink">
            {title}
          </h2>
          <SheetClose onClick={() => setAllOpen(false)} className="hit relative -mr-1.5 sm:mr-0" />
        </div>
        <ul className="grid grid-cols-2 gap-3 overflow-y-auto overscroll-contain p-4 pt-2 sm:grid-cols-3 sm:p-5 sm:pt-2">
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
            onQuote={store.quoteRequest ? () => askSimilar(current) : undefined}
          />
        )}
      </Sheet>
    </section>
  );
}

function WorkCard({ item, onOpen }: { item: PublicPortfolioItem; onOpen: () => void }) {
  const ba = item.kind === "BEFORE_AFTER";
  return (
    <button type="button" onClick={onOpen} className="group grid w-full gap-1.5 text-left sm:gap-2">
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
        <span className="block truncate text-[14px] font-semibold sm:text-[15px] text-ink">{item.title}</span>
        {item.details && <span className="block truncate text-[12.5px] text-fg-2 sm:text-[13.5px]">{item.details}</span>}
      </span>
    </button>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm sm:px-2.5 sm:py-1 sm:text-[12px]">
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
  onQuote,
}: {
  item: PublicPortfolioItem;
  service: boolean;
  onClose: () => void;
  onProduct: (productId: string) => void;
  onShare: () => void;
  /** ausente = a loja não recebe pedido de orçamento */
  onQuote?: () => void;
}) {
  return (
    <div className="overflow-y-auto overscroll-contain">
      <div className="relative bg-black">
        {item.kind === "BEFORE_AFTER" ? (
          <BeforeAfter before={item.images[0]} after={item.images[1]} />
        ) : (
          <PhotoGallery images={item.images} title={item.title} className="aspect-[4/5]" />
        )}
        <div className="absolute right-3 top-3 flex gap-2">
          <button
            type="button"
            onClick={onShare}
            aria-label="Compartilhar este trabalho"
            className="hit relative grid size-9 place-items-center rounded-full bg-card text-ink shadow-[0_2px_8px_rgb(0_0_0/.18)] hover:bg-sunken"
          >
            <Share2 className="size-[17px] sm:size-[18px]" />
          </button>
          <SheetClose onClick={onClose} tone="glass" className="hit relative" />
        </div>
      </div>

      <div className="grid gap-1 p-4 sm:gap-1.5 sm:p-5">
        <h3 className="text-[16px] sm:text-[19px] font-semibold leading-tight tracking-[-0.01em] text-ink">{item.title}</h3>
        {item.details && <p className="text-[13px] font-medium text-fg-2 sm:text-[14px]">{item.details}</p>}
        {item.description && <p className="mt-1 whitespace-pre-line text-[14px] leading-relaxed text-fg sm:text-[15px]">{item.description}</p>}
        {onQuote && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={onQuote}
            className="mt-2.5 inline-flex min-h-11 items-center justify-center rounded-full bg-ink px-5 py-2 text-center text-[14.5px] font-semibold leading-snug sm:mt-3 sm:min-h-12 sm:px-6 sm:text-[15px] text-on-ink hover:bg-ink/90"
          >
            Pedir orçamento parecido
          </button>
        )}
        {item.product && (
          <button
            type="button"
            onClick={() => item.product && onProduct(item.product.id)}
            className={cn(
              "inline-flex min-h-11 items-center justify-center rounded-full px-5 py-2 text-center text-[14.5px] font-semibold leading-snug sm:min-h-12 sm:px-6 sm:text-[15px]",
              onQuote ? "mt-1 bg-sunken text-ink hover:bg-sunken/70" : "mt-2.5 bg-ink text-on-ink hover:bg-ink/90 sm:mt-3",
            )}
          >
            {service ? "Ver serviço" : "Ver produto"}: {item.product.name}
          </button>
        )}
      </div>
    </div>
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
      <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/65 px-2.5 py-1 text-[12px] font-semibold text-white sm:text-[12.5px]">Antes</span>
      <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/65 px-2.5 py-1 text-[12px] font-semibold text-white sm:text-[12.5px]">Depois</span>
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
        <span className="absolute left-1/2 top-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-card text-ink shadow-float group-has-[input:focus-visible]:ring-4 group-has-[input:focus-visible]:ring-white/60 group-has-[input:focus-visible]:outline-2 group-has-[input:focus-visible]:outline-ink">
          <ChevronLeft className="-mr-1 size-4" />
          <ChevronRight className="-ml-1 size-4" />
        </span>
      </span>
    </div>
  );
}
