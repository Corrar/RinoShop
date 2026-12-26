"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef } from "react";
import { createPortal } from "react-dom";
import { Loader2, Sparkles, X } from "lucide-react";
import type { CropKind } from "@/lib/image-crop";
import { DISPLAY_RATIOS } from "@/lib/image-crop";
import { cn } from "@/lib/utils";
import { useBackToClose } from "./use-back-to-close";
import { useModal } from "./use-modal";
import { previewMessage } from "@/lib/image-frame/messages";

const TITLES: Record<CropKind, string> = { square: "Sua logo", wide: "Sua capa", banner: "Seu banner", product: "Foto do produto" };

/**
 * Prévia da imagem já ajustada, nos lugares onde o cliente vai vê-la. Enquanto a sugestão é
 * preparada (`result` vazio) mostra "Ajustando sua imagem…".
 */
export function ImageSmartPreview({
  kind,
  result,
  suggested,
  busy,
  onUse,
  onAdjust,
  onCancel,
}: {
  kind: CropKind;
  /** endereço local da imagem final (a mesma que sobe em "Usar assim") */
  result: string | null;
  /** true quando veio da IA; false = plano B (imagem inteira) */
  suggested: boolean;
  busy: boolean;
  onUse: () => void;
  onAdjust: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModal(dialogRef, onCancel, busy);
  useBackToClose(true, onCancel, { busy });

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-6"
      onInput={(e) => e.stopPropagation()}
      onChange={(e) => e.stopPropagation()}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={TITLES[kind]}
        aria-busy={!result}
        className="flex max-h-[96dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-t-[28px] bg-bg shadow-2xl outline-none sm:rounded-[28px]"
      >
        <header className="flex items-start gap-3 px-5 pb-3 pt-5 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 className="text-[20px] font-semibold leading-tight tracking-[-0.02em] text-ink">{TITLES[kind]}</h2>
            <p className="mt-1 text-[13.5px] leading-snug text-fg-2" aria-live="polite">
              {previewMessage(kind, !result ? "analyzing" : suggested ? "suggested" : "whole")}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Fechar sem usar a imagem"
            className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink transition-colors hover:border-ink"
          >
            <X className="size-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-1 sm:px-6">
          {!result ? (
            <div className="grid h-56 place-items-center rounded-[18px] bg-sunken" data-smart-loading>
              <span className="flex items-center gap-2 text-[14px] font-medium text-fg-2">
                <Sparkles className="size-4 animate-pulse" /> Ajustando sua imagem…
              </span>
            </div>
          ) : (
            <div className="grid gap-4" data-smart-preview>
              {kind === "square" && <LogoPlaces src={result} />}
              {kind === "wide" && <CoverPlaces src={result} />}
              {kind === "banner" && <BannerPlace src={result} />}
              {kind === "product" && <ProductPlaces src={result} />}
            </div>
          )}
        </div>

        <footer className="flex gap-2.5 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">
          <button
            type="button"
            onClick={onAdjust}
            disabled={!result || busy}
            className="h-12 flex-1 rounded-full border-[1.5px] border-ink text-[15px] font-semibold text-ink transition-colors hover:bg-sunken/60 disabled:opacity-40"
          >
            Ajustar
          </button>
          <button
            type="button"
            onClick={onUse}
            disabled={!result || busy}
            className={cn(
              "inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-on-ink transition-opacity hover:opacity-90",
              (!result || busy) && "opacity-60",
            )}
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            Usar assim
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function Place({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <figure className="grid gap-1.5">
      <figcaption className="text-[12.5px] font-medium text-fg-3">{label}</figcaption>
      {children}
    </figure>
  );
}

/** produto: a miniatura da lista e a foto grande quando o cliente abre o produto */
function ProductPlaces({ src }: { src: string }) {
  return (
    <>
      <Place label="Na lista da sua página">
        <div className="flex items-start gap-3 rounded-[18px] bg-card p-3 shadow-float">
          <div className="grid min-w-0 flex-1 gap-1.5 pt-1" aria-hidden>
            <span className="h-3 w-32 rounded-full bg-fg-3/25" />
            <span className="h-2.5 w-44 rounded-full bg-fg-3/15" />
            <span className="mt-1 h-3 w-14 rounded-full bg-fg-3/25" />
          </div>
          <img src={src} alt="" className="size-20 shrink-0 rounded-[12px] bg-sunken object-cover" />
        </div>
      </Place>
      <Place label="Quando o cliente abre o produto">
        <img src={src} alt="" className="mx-auto aspect-square w-full max-w-[260px] rounded-[18px] bg-sunken object-cover" />
      </Place>
    </>
  );
}

/** logo: no círculo do cartão da loja e no topo da página */
function LogoPlaces({ src }: { src: string }) {
  return (
    <>
      <Place label="No cartão da loja">
        <div className="flex items-center gap-3 rounded-[18px] bg-card p-3 shadow-float">
          <img src={src} alt="" className="size-14 shrink-0 rounded-full bg-sunken object-cover ring-1 ring-line" />
          <div className="grid min-w-0 flex-1 gap-1.5" aria-hidden>
            <span className="h-3 w-32 rounded-full bg-fg-3/25" />
            <span className="h-2.5 w-20 rounded-full bg-fg-3/15" />
          </div>
        </div>
      </Place>
      <Place label="No topo da sua página">
        <div className="grid place-items-center rounded-[18px] bg-sunken py-5">
          <img src={src} alt="Prévia da logo" className="size-28 rounded-full bg-card object-cover shadow-float ring-4 ring-card" />
        </div>
      </Place>
    </>
  );
}

/** capa: a mesma imagem nas proporções do celular e do computador (com "cobrir", como na loja) */
function CoverPlaces({ src }: { src: string }) {
  return (
    <>
      <Place label="No celular">
        <img
          src={src}
          alt="Prévia da capa no celular"
          className="w-full rounded-[16px] object-cover"
          style={{ aspectRatio: String(DISPLAY_RATIOS.cover.phone) }}
        />
      </Place>
      <Place label="No computador">
        <img src={src} alt="" className="w-full rounded-[12px] object-cover" style={{ aspectRatio: String(DISPLAY_RATIOS.cover.desktop) }} />
      </Place>
    </>
  );
}

/** banner: a foto ocupa a parte direita do banner do carrossel, fundindo com a cor dele */
function BannerPlace({ src }: { src: string }) {
  const bg = "#1F1B16";
  return (
    <Place label="No carrossel da página inicial">
      <div className="relative isolate flex h-[172px] w-full overflow-hidden rounded-[16px] text-white" style={{ background: bg }}>
        <img src={src} alt="Prévia do banner" className="absolute inset-y-0 right-0 -z-10 h-full w-[58%] object-cover" />
        <span
          aria-hidden
          className="absolute inset-y-0 right-0 -z-10 w-[58%]"
          style={{ background: `linear-gradient(90deg, ${bg} 0%, color-mix(in srgb, ${bg} 55%, transparent) 30%, transparent 62%)` }}
        />
        <span className="grid content-center gap-1 p-4 pr-[45%]" aria-hidden>
          <span className="text-[12px] font-medium opacity-80">Sua loja</span>
          <span className="text-[19px] font-bold leading-tight">Seu destaque aqui</span>
        </span>
      </div>
    </Place>
  );
}
