"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, X } from "lucide-react";
import { shrinkForUpload } from "@/lib/image-render";
import { QUOTE_PHOTO_BYTES, QUOTE_PHOTOS_MAX } from "@/lib/quote";
import { QUOTE_PHOTO_ACCEPT, quotePhotoProblem } from "./quote-form";

export type QuotePhoto = { url: string; blob: Blob };

const shrink = (f: File) =>
  shrinkForUpload(f, QUOTE_PHOTO_BYTES).catch((e) => {
    // iPhone não gera WebP: print de tela sairia em PNG, que quase não encolhe. Tenta como JPEG
    if (f.type !== "image/jpeg") return shrinkForUpload(f.slice(0, f.size, "image/jpeg"), QUOTE_PHOTO_BYTES);
    throw e;
  });

/** Fotos escolhidas, já reduzidas no aparelho. Ficam enquanto a página está aberta, mesmo com a folha fechada. */
export function useQuotePhotos() {
  const [photos, setPhotos] = useState<QuotePhoto[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const all = urls.current;
    return () => all.forEach((u) => URL.revokeObjectURL(u));
  }, []);
  const free = (url: string) => {
    URL.revokeObjectURL(url);
    urls.current.delete(url);
  };

  return {
    photos,
    preparing,
    error,
    async add(files: File[]) {
      const room = QUOTE_PHOTOS_MAX - photos.length;
      let problem = files.length > room ? `Cabem até ${QUOTE_PHOTOS_MAX} fotos.` : null;
      setError(null);
      setPreparing(true);
      // uma por vez: três fotos grandes abertas juntas travam celular simples
      for (const f of files.slice(0, room)) {
        const bad = quotePhotoProblem(f);
        if (bad) {
          problem = bad;
          continue;
        }
        try {
          const blob = await shrink(f);
          const url = URL.createObjectURL(blob);
          urls.current.add(url);
          setPhotos((p) => [...p, { url, blob }]);
        } catch {
          problem = "Não conseguimos abrir esta foto. Tente outra.";
        }
      }
      setError(problem);
      setPreparing(false);
    },
    remove(url: string) {
      free(url);
      setError(null);
      setPhotos((p) => p.filter((x) => x.url !== url));
    },
    clear() {
      photos.forEach((p) => free(p.url));
      setError(null);
      setPhotos([]);
    },
  };
}
export type QuotePhotosState = ReturnType<typeof useQuotePhotos>;

export function QuotePhotoField({ state, lost }: { state: Pick<QuotePhotosState, "photos" | "preparing" | "error" | "add" | "remove">; lost: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const { photos, preparing, error } = state;
  return (
    <div role="group" aria-labelledby="orcamento-fotos">
      <p id="orcamento-fotos" className="text-[13px] sm:text-[14px] font-medium text-fg">
        Fotos <span className="font-normal text-fg-2">(opcional)</span>
      </p>
      <p className="mt-0.5 text-[12.5px] sm:text-[13px] text-fg-2">Até {QUOTE_PHOTOS_MAX}. Só a loja vê.</p>
      <input
        ref={input}
        type="file"
        multiple
        accept={QUOTE_PHOTO_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void state.add(files);
        }}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        {photos.map((p, i) => (
          <span key={p.url} className="relative block size-[76px] sm:size-[84px] overflow-hidden rounded-[14px] bg-sunken ring-1 ring-line">
            {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) */}
            <img src={p.url} alt={`Foto ${i + 1}`} className="size-full object-cover" />
            <button type="button" onClick={() => state.remove(p.url)} aria-label={`Tirar a foto ${i + 1}`} className="absolute right-0 top-0 grid size-11 place-items-center">
              <span className="grid size-7 place-items-center rounded-full bg-black/60 text-white">
                <X className="size-4" />
              </span>
            </button>
          </span>
        ))}
        {photos.length < QUOTE_PHOTOS_MAX && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={preparing}
            className="press grid size-[76px] sm:size-[84px] place-content-center justify-items-center gap-1 rounded-[14px] bg-sunken text-[12.5px] sm:text-[13px] font-medium text-ink hover:bg-raised disabled:opacity-60"
          >
            {preparing ? <Loader2 className="size-[18px] sm:size-5 animate-spin" aria-hidden /> : <Camera className="size-[18px] sm:size-5" aria-hidden />}
            {preparing ? "Abrindo" : photos.length ? "Mais uma" : "Pôr foto"}
          </button>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-[12.5px] sm:text-[13px] text-danger">
          {error}
        </p>
      ) : (
        lost && photos.length === 0 && <p className="mt-2 text-[12.5px] sm:text-[13px] text-fg-2">A página foi atualizada. Escolha as fotos de novo.</p>
      )}
    </div>
  );
}
