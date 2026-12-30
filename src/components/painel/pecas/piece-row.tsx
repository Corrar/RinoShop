"use client";

import { Camera, Loader2 } from "lucide-react";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { money, parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PhotoState } from "./flow";
import { sizesText } from "./grid";
import { shotsOf } from "./shots";
import { asSent, fromTag, gridOf, issueOf, nameOf, priceOf, type Common, type Field, type Piece } from "./work";

/** A foto da peça: a do aparelho enquanto a tela está aberta, depois a que subiu */
export function PiecePhoto({ url, photo, count = 1, className, sizes }: { url: string | null; photo: PhotoState; /** com mais de uma, um selo diz quantas fotos a peça tem */ count?: number; className?: string; sizes: string }) {
  return (
    <span className={cn("relative block shrink-0 overflow-hidden bg-sunken", className)}>
      {photo.thumb ? (
        // eslint-disable-next-line @next/next/no-img-element -- miniatura feita no aparelho
        <img src={photo.thumb} alt="" className="absolute inset-0 size-full object-cover" />
      ) : url ? (
        <UploadedImage src={url} alt="" sizes={sizes} className="object-cover" />
      ) : (
        !photo.busy && <Camera strokeWidth={1.5} className="absolute inset-0 m-auto size-5 text-fg-3" />
      )}
      {photo.busy && (
        <span className="absolute inset-0 grid place-items-center bg-black/35 text-white">
          <Loader2 className="size-5 animate-spin" aria-label="Enviando a foto" />
        </span>
      )}
      {count > 1 && (
        <span className="absolute bottom-1 right-1 grid h-5 min-w-5 place-items-center rounded-full bg-black/65 px-1.5 text-[12px] font-semibold tabular-nums text-white">
          <span aria-hidden>{count}</span>
          <span className="sr-only">{count} fotos</span>
        </span>
      )}
    </span>
  );
}

export function PieceRow({ piece, common, photo, partly, onOpen, onRetry, disabled }: { piece: Piece; common: Common; photo: PhotoState; /** o que falta só em algumas peças (work.ts) */ partly: ReadonlySet<Field>; onOpen: () => void; onRetry: () => void; disabled?: boolean }) {
  const shots = shotsOf(piece);
  const noPhoto = shots.some((s) => !s.url) && !photo.busy;
  // foto subindo não esconde o que falta
  const issue = issueOf(asSent(piece), common);
  const price = parseMoney(priceOf(piece, common));
  const promo = issue !== "promo" && piece.promo ? parseMoney(piece.promo) : null;
  const sizes = sizesText(gridOf(piece, common));
  const missing = issue === "promo" ? "Promoção maior que o preço" : issue === "name" ? "Sem nome" : partly.has("section") && issue === "section" ? "Sem seção" : !sizes && partly.has("sizes") ? "Sem tamanho" : null;
  return (
    <li data-piece={piece.key} className="flex scroll-mt-24 items-center gap-2 pr-3">
      <button type="button" onClick={onOpen} disabled={disabled} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 text-left transition-colors hover:bg-hover active:bg-hover">
        <PiecePhoto url={piece.url} photo={photo} count={shots.length} sizes="60px" className="h-[72px] w-[60px] rounded-[14px]" />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="line-clamp-2 text-[15.5px] font-semibold leading-tight text-ink [overflow-wrap:anywhere]">{nameOf(piece, common)}</span>
          {noPhoto ? (
            <span className="text-[13.5px] leading-snug text-danger-deep">{photo.blocked ? "A foto não subiu." : (photo.error ?? "A foto não chegou a subir.")}</span>
          ) : missing ? (
            <span className="text-[13.5px] leading-snug text-fg-2">{missing}</span>
          ) : (
            sizes && <span className="line-clamp-2 text-[13.5px] leading-snug text-fg-2">{sizes}</span>
          )}
          {!noPhoto && fromTag(piece) && <span className="text-[13px] leading-snug text-fg-3">Preço da etiqueta</span>}
        </span>
        {!noPhoto &&
          (price > 0 ? (
            <span className="grid shrink-0 justify-items-end text-[15px] font-semibold tabular-nums text-ink">
              {promo != null && <s className="text-[12.5px] font-normal text-fg-3">{money(price)}</s>}
              {money(promo ?? price)}
            </span>
          ) : (
            partly.has("price") && <span className="shrink-0 text-[14px] text-fg-2">Sem preço</span>
          ))}
      </button>
      {noPhoto && (
        <button type="button" onClick={onRetry} disabled={disabled} className="h-11 shrink-0 rounded-full bg-sunken px-3.5 text-[13.5px] font-semibold text-ink hover:bg-hover">
          {photo.error ? "Tentar de novo" : "Pôr foto"}
        </button>
      )}
    </li>
  );
}
