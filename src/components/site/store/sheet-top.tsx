"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import { ChevronLeft, Share, Star, X } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { StoreLogo } from "@/components/brand/store-visuals";
import { VerifiedBadge } from "@/components/brand/verified-badge";
import { useStorePage } from "@/components/site/cart/cart-context";
import { systemBar } from "@/components/theme/bar-color";
import { PieceIcon } from "@/components/site/piece-art";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { cn } from "@/lib/utils";
import { photoToShow } from "@/lib/piece-photos";
import { axisOf } from "@/lib/variant-bag";
import { TALL, fillsColumn, mixHex, onPhoto, photoIn, photoTop } from "./photo-color";
import { PhotoStrip, StripArrows, StripDots, useStrip } from "./photo-strip";
import { storeTag } from "./store-tag";
import { splitUnit } from "./unit-path";
import type { MenuProduct } from "./types";

/* Alto da ficha do item: foto até a borda, etiqueta da loja e a barra que surge ao rolar */

/** celular: a ficha ocupa a tela inteira e rola como uma página só */
const PHONE = "(max-width: 639.98px)";
/** força da sombra em cima da foto, para os ícones do aparelho aparecerem */
const SHADE = 0.32;
/** quanto da cor da loja o alto da arte (item sem foto) tem, em média */
const ART_TOP = 0.36;

/** Foto do item (ou a arte do app sobre a cor da loja), com a etiqueta da loja no pé. Peça com várias fotos: passam com o dedo */
export function SheetHero({ product: p, color = null, artRef, pillRef }: { product: MenuProduct; /** roupa: a cor escolhida leva à foto dela */ color?: string | null; artRef: RefObject<HTMLDivElement | null>; pillRef: RefObject<HTMLButtonElement | null> }) {
  const { store } = useStorePage();
  const fashion = store.kind === "fashion";
  // só depois de carregar dá para saber: foto clara não leva sombra em cima; foto em pé aparece inteira no computador
  const [look, setLook] = useState({ light: false, fill: true });
  useEffect(
    () =>
      onPhoto(artRef.current, () => {
        const img = photoIn(artRef.current);
        if (img?.naturalWidth) setLook({ light: photoTop(img, 0)?.light ?? false, fill: fillsColumn(img.naturalWidth, img.naturalHeight) });
      }),
    [artRef],
  );
  const extras = (p.imageUrl && p.photos) || [];
  const colors = axisOf(p.options, "color")?.choices.map((c) => c.id) ?? [];
  const strip = useStrip(extras.length + 1, artRef, color, (id, at) => photoToShow(extras, id, colors, at));
  const many = extras.length > 0;
  const art = (
    <span
      role="img"
      aria-label={p.name}
      className="absolute inset-0"
      style={{
        backgroundImage: `radial-gradient(70% 90% at 72% 46%, color-mix(in srgb, var(--color-card) 75%, transparent), transparent 72%), radial-gradient(color-mix(in srgb, ${store.brandColor} 26%, transparent) 1.3px, transparent 1.6px), linear-gradient(135deg, color-mix(in srgb, ${store.brandColor} 40%, var(--color-card)), color-mix(in srgb, ${store.brandColor} 14%, var(--color-card)))`,
        backgroundSize: "auto, 20px 20px, auto",
      }}
    >
      {/* no celular fica à direita: a etiqueta da loja ocupa a esquerda */}
      <span aria-hidden className="absolute right-[10%] top-[calc(44%+var(--safe-top)/2)] -translate-y-1/2 select-none text-[clamp(104px,32vw,150px)] leading-none drop-shadow-[0_14px_16px_rgb(0_0_0/.22)] max-[380px]:top-[calc(40%+var(--safe-top)/2)] max-[380px]:text-[clamp(92px,28vw,104px)] sm:right-1/2 sm:top-[46%] sm:translate-x-1/2 sm:text-[156px]">
        {fashion ? <PieceIcon name={p.name} emoji={p.emoji} strokeWidth={1.1} className="size-[1em] text-ink opacity-60" /> : <Emoji char={p.emoji} />}
      </span>
    </span>
  );
  return (
    <div
      className={cn(
        "relative shrink-0 sm:h-auto sm:min-h-[min(440px,70dvh)]",
        // roupa: a foto em pé aparece quase inteira; serviço com várias fotos: elas são o trabalho de quem faz
        !p.imageUrl ? "h-[max(26dvh,200px)]" : fashion ? "h-[min(125vw,56svh)]" : store.kind === "service" && many ? "h-[min(78vw,44svh)]" : "h-[max(32dvh,216px)]",
      )}
    >
      {/* o pé da foto passa por baixo dos cantos da folha */}
      <div ref={artRef} className="@container absolute inset-x-0 -bottom-7 top-0 overflow-hidden bg-sunken sm:bottom-0">
        {p.imageUrl && many ? (
          <PhotoStrip strip={strip} urls={[p.imageUrl, ...extras.map((x) => x.url)]} name={p.name} art={art} />
        ) : p.imageUrl ? (
          <>
            {/* no computador a coluna é em pé: a foto enche o alto dela e se desfaz nela mesma, borrada; a foto em pé aparece inteira */}
            <UploadedImage src={p.imageUrl} alt="" sizes="(max-width: 639px) 1px, 240px" className="scale-125 object-cover opacity-80 blur-2xl max-sm:hidden" fallback={null} />
            <UploadedImage key={p.imageUrl} src={p.imageUrl} alt={p.name} sizes="(max-width: 639px) 100vw, 480px" priority className={cn("object-cover", fashion && "max-sm:object-top", look.fill ? TALL : "sm:object-contain")} fallback={art} />
          </>
        ) : (
          art
        )}
        {p.imageUrl && (
          <span
            aria-hidden
            // foto clara: a sombra só cobre a faixa do relógio, quando a página passa por baixo dela
            className={cn("absolute inset-x-0 top-0 sm:hidden", many && "pointer-events-none", look.light ? "h-[calc(var(--safe-top)*1.5)]" : "h-[calc(var(--safe-top)+84px)]")}
            style={{ backgroundImage: `linear-gradient(to bottom, rgb(0 0 0 / ${SHADE}), transparent)` }}
          />
        )}
      </div>
      {many && <StripArrows {...strip} />}
      {many ? (
        // os pontinhos ficam sempre acima da etiqueta, que cresce quando o texto dela não cabe numa linha
        <div className="pointer-events-none absolute inset-x-4 bottom-4 grid grid-cols-[minmax(0,1fr)] gap-2.5 sm:inset-x-5 sm:bottom-5 sm:max-md:inset-x-3">
          <StripDots {...strip} />
          <StorePill pillRef={pillRef} className="pointer-events-auto max-w-full justify-self-start" />
        </div>
      ) : (
        <StorePill pillRef={pillRef} className="absolute bottom-4 left-4 max-w-[calc(100%-32px)] sm:bottom-5 sm:left-5 sm:max-w-[calc(100%-40px)] sm:max-md:left-3 sm:max-md:max-w-[calc(100%-24px)]" />
      )}
    </div>
  );
}

/** Etiqueta da loja sobre a foto: logo, nome, nota, tempo e taxa. Tocar volta para a loja */
function StorePill({ className, pillRef }: { className?: string; pillRef: RefObject<HTMLButtonElement | null> }) {
  const { store, closeProduct, mode, neighborhood, deliveryServed, quoteFee, feeRange } = useStorePage();
  const tag = storeTag(store, { pickup: mode === "PICKUP", zoned: store.deliveryZones.length > 0, neighborhood, served: deliveryServed, fee: quoteFee, range: feeRange });
  return (
    <button
      ref={pillRef}
      type="button"
      onClick={closeProduct}
      className={cn("press flex items-center gap-2.5 rounded-[26px] bg-card py-[3px] pl-[3px] pr-4 text-left shadow-[0_2px_12px_rgb(0_0_0/.16)]", className)}
    >
      {/* o nome já vem escrito ao lado */}
      <span aria-hidden className="shrink-0">
        <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={40} />
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1 text-[13px] font-semibold leading-[1.3] text-ink">
          <span className="truncate">{store.name}</span>
          {store.verified && <VerifiedBadge className="size-3.5!" />}
        </span>
        {/* não coube numa linha: desce para a de baixo, e a taxa nunca é cortada. O ponto do começo de cada linha fica escondido */}
        <span className="block overflow-hidden">
          <span className="-ml-3 flex flex-wrap text-[12px] leading-[1.35] text-fg max-[380px]:text-[11.5px]">
            {[null, ...tag.facts].map((f) => (
              <span key={f?.text ?? ""} className="flex max-w-full items-center">
                <i aria-hidden className="w-3 shrink-0 text-center text-[9px] not-italic text-fg-3">
                  •
                </i>
                {f ? (
                  <span className={cn("truncate", f.free && "font-medium text-mint")}>
                    {f.said && <span className="sr-only">{f.said} </span>}
                    {f.text}
                  </span>
                ) : tag.rating ? (
                  <>
                    <Star className="mr-[3px] size-[11px] shrink-0 fill-ink text-ink" strokeWidth={0} aria-hidden />
                    <span className="sr-only">nota </span>
                    <span>
                      {tag.rating.value} <span className="text-fg-3">({tag.rating.count})</span>
                    </span>
                  </>
                ) : (
                  "Novo"
                )}
              </span>
            ))}
          </span>
        </span>
        <span className="sr-only">Voltar para a loja</span>
      </span>
    </button>
  );
}

/** "Refrigerante lata 2 · Combo família": sem espaço, encolhe o item, depois o nome da unidade; o número nunca some */
export function TopName({ name, unit }: { name: string; unit?: string }) {
  if (!unit) return <span className="truncate">{name}</span>;
  const [base, n] = splitUnit(unit);
  return (
    <>
      <span className="min-w-0 truncate">{base}</span>
      {n && <span className="shrink-0 tabular-nums">{`\u00a0${n}`}</span>}
      <span className="min-w-0 shrink-[99] truncate">{`\u00a0· ${name}`}</span>
    </>
  );
}

/** Voltar e compartilhar por cima da foto; ao rolar (`stuck`), viram uma barra fina com o nome do item no centro */
export function SheetTopBar({ name, unit, stuck, onShare, onBack, barRef }: { name: string; /** a unidade que está sendo montada: na lista comprida o título dela já rolou */ unit?: string; stuck: boolean; onShare: () => void; /** a seta do celular, quando não é fechar (volta um passo) */ onBack?: () => void; barRef: RefObject<HTMLDivElement | null> }) {
  const { closeProduct } = useStorePage();
  const round = cn(
    "hit pointer-events-auto relative grid size-9 shrink-0 place-items-center rounded-full text-ink transition-[background-color,box-shadow,transform,opacity] duration-200 active:scale-90 motion-reduce:transition-none sm:size-10",
    stuck ? "hover:bg-hover" : "bg-card shadow-[0_2px_10px_rgb(0_0_0/.16)]",
  );
  return (
    <div ref={barRef} className={cn("absolute inset-x-0 top-0 z-30 pt-[var(--safe-top)] sm:left-[48.78%] sm:pt-0 sm:max-md:left-[40%]", !stuck && "pointer-events-none")}>
      <span aria-hidden className={cn("absolute inset-0 border-b border-line bg-card transition-opacity duration-200 motion-reduce:transition-none", !stuck && "opacity-0")} />
      <div className="relative flex h-14 items-center gap-2 px-4 sm:h-[68px] sm:px-5">
        <button type="button" onClick={onBack ?? closeProduct} aria-label="Voltar" className={cn(round, "sm:hidden")}>
          <ChevronLeft className="size-[21px] -translate-x-px" strokeWidth={2.6} aria-hidden />
        </button>
        {/* o título de verdade é o <h2> da ficha */}
        <span
          aria-hidden
          className={cn(
            "flex min-w-0 flex-1 justify-center whitespace-nowrap text-[15px] font-semibold text-ink transition-[opacity,translate] duration-200 motion-reduce:transition-none sm:justify-start sm:text-[16px]",
            !stuck && "translate-y-1.5 opacity-0",
          )}
        >
          <TopName name={name} unit={unit} />
        </span>
        <button type="button" onClick={onShare} aria-label={`Compartilhar ${name}`} title="Compartilhar" className={round}>
          <Share className="size-[17px] -translate-y-px sm:size-[18px]" strokeWidth={2.3} aria-hidden />
        </button>
        <button type="button" onClick={closeProduct} aria-label="Fechar" className={cn(round, "max-sm:hidden")}>
          <X className="size-[19px]" strokeWidth={2.3} aria-hidden />
        </button>
      </div>
    </div>
  );
}

/**
 * true quando o nome do item já passou para trás da barra do alto. `onScroll` vai em quem rola.
 * A etiqueta da loja some aos poucos ao chegar perto dos botões, para não passar por baixo deles.
 */
export function useStuck(barRef: RefObject<HTMLElement | null>, titleRef: RefObject<HTMLElement | null>, pillRef: RefObject<HTMLElement | null>) {
  const [stuck, setStuck] = useState(false);
  const onScroll = useCallback(() => {
    const bar = barRef.current?.getBoundingClientRect();
    const title = titleRef.current?.getBoundingClientRect();
    if (!bar || !title) return;
    const phone = window.matchMedia(PHONE).matches;
    // no computador o nome começa na altura dos botões: a barra só aparece depois que ele sobe
    setStuck(title.top < (phone ? bar.bottom : bar.top + 12));
    const pill = pillRef.current;
    if (!pill) return;
    const left = phone ? Math.min(1, Math.max(0, (pill.getBoundingClientRect().top - bar.bottom + 8) / 32)) : 1;
    pill.style.opacity = left === 1 ? "" : String(left);
    pill.style.pointerEvents = left < 0.5 ? "none" : "";
  }, [barRef, titleRef, pillRef]);
  // girou o aparelho: quem rola passa a ser outro bloco, sem evento de rolagem
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const seen = new ResizeObserver(onScroll);
    seen.observe(bar);
    return () => seen.disconnect();
  }, [barRef, onScroll]);
  return [stuck, onScroll] as const;
}

/** Barra do relógio na cor do alto da foto ou da arte (aparelho em que a página não passa por baixo dela) e, ao rolar, na da folha */
export function useSheetBar(open: boolean, artRef: RefObject<HTMLElement | null>, stuck: boolean, brandColor: string) {
  useEffect(() => {
    if (!open || !window.matchMedia(PHONE).matches) return;
    const bar = systemBar();
    const owner = {};
    const stop = onPhoto(artRef.current, () => {
      const photo = photoIn(artRef.current);
      const card = getComputedStyle(document.documentElement).getPropertyValue("--color-card").trim();
      bar.setTop(owner, stuck ? card : photo ? (photoTop(photo, SHADE)?.color ?? null) : mixHex(brandColor, card, ART_TOP));
    });
    return () => {
      stop();
      bar.setTop(owner, null);
    };
  }, [open, artRef, stuck, brandColor]);
}
