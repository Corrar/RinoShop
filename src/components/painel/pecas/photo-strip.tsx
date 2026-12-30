"use client";

import { useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { MAX_EXTRA_PHOTOS } from "@/lib/piece-photos";
import { cn } from "@/lib/utils";
import type { PhotoState } from "./flow";
import { PiecePhoto } from "./piece-row";
import { shotsOf } from "./shots";
import type { Piece } from "./work";

export const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/avif";
const act = "h-11 px-1 text-[14.5px] font-semibold text-ink underline underline-offset-4 hover:text-fg-2";

type Props = {
  piece: Piece;
  photos: Readonly<Record<string, PhotoState | undefined>>;
  /** a foto tocada: a prévia grande mostra ela */
  picked: string | null;
  onPick: (key: string | null) => void;
  onMain: (key: string) => void;
  onDrop: (key: string) => void;
  onPhotos: (files: File[]) => void;
  onRetry: () => void;
  onSeparate: () => void;
};

/** As fotos da peça. Com uma só, é apenas o botão de pôr outra; o que dá para fazer com cada uma aparece ao tocar nela */
export function PhotoStrip({ piece, photos, picked, onPick, onMain, onDrop, onPhotos, onRetry, onSeparate }: Props) {
  const file = useRef<HTMLInputElement>(null);
  // para quem usa leitor de tela: os botões da foto somem depois do toque
  const [announce, setAnnounce] = useState("");
  const shots = shotsOf(piece);
  const now = shots.find((s) => s.key === picked);
  const failed = shots.some((s) => !s.url && !photos[s.key]?.busy);
  const joined = shots.some((s) => s.joined);
  const input = (
    <input
      ref={file}
      data-pick="outras"
      type="file"
      accept={ACCEPT}
      multiple
      className="hidden"
      onChange={(e) => {
        onPhotos([...(e.target.files ?? [])]);
        e.target.value = "";
      }}
    />
  );
  if (shots.length === 1)
    return (
      <>
        {input}
        <button type="button" onClick={() => file.current?.click()} className="inline-flex h-11 items-center gap-1.5 px-1 text-[14.5px] font-semibold text-fg-2 hover:text-ink">
          <ImagePlus className="size-4" aria-hidden /> Pôr foto
        </button>
      </>
    );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
      {input}
      <div role="group" aria-label="Fotos da peça" className="flex flex-wrap gap-2">
        {shots.map((s, i) => (
          <button
            key={s.key}
            type="button"
            aria-label={i === 0 ? "Foto principal" : `Foto ${i + 1}`}
            aria-pressed={s === now}
            onClick={() => onPick(s === now ? null : s.key)}
            className={cn("rounded-[13px] p-0.5", s === now && "ring-2 ring-ink")}
          >
            <PiecePhoto url={s.url} photo={photos[s.key] ?? {}} sizes="48px" className="h-14 w-12 rounded-[11px]" />
          </button>
        ))}
        {shots.length <= MAX_EXTRA_PHOTOS && (
          <button type="button" aria-label="Pôr foto" onClick={() => file.current?.click()} className="grid h-[60px] w-[52px] place-items-center rounded-[13px] bg-sunken text-ink hover:bg-hover">
            <ImagePlus className="size-5" />
          </button>
        )}
      </div>
      {(now || failed || joined) && (
        <div className="flex flex-wrap items-center gap-x-5">
          {now && now !== shots[0] && (
            <button type="button" onClick={() => (onMain(now.key), onPick(null), setAnnounce("Foto principal trocada."))} className={act}>
              Usar como principal
            </button>
          )}
          {now && (
            <button type="button" onClick={() => (onDrop(now.key), onPick(null), setAnnounce("Foto tirada."))} className={act}>
              Tirar foto
            </button>
          )}
          {!now && failed && (
            <button type="button" onClick={onRetry} className={act}>
              Enviar de novo
            </button>
          )}
          {!now && joined && (
            <button type="button" onClick={onSeparate} className={act}>
              Separar
            </button>
          )}
        </div>
      )}
      <span role="status" className="sr-only">
        {announce}
      </span>
    </div>
  );
}
