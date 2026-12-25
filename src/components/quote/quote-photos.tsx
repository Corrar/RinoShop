"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useModal } from "@/components/ui/use-modal";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { popOutcome, pushSheetEntry, releaseSheetEntry, sheetEntryDepth } from "@/lib/sheet-history";

/** Fotos do pedido de orçamento, na tela do cliente e no painel. Tocar abre em tela cheia. */
export function QuotePhotos({ quoteId, token = null, photos }: { quoteId: string; token?: string | null; photos: readonly { id: string }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const showing = open !== null && open < photos.length;
  const entry = useRef(0);
  useEffect(() => {
    if (showing) return holdBack(entry, () => setOpen(null));
    // fechou pelo X, no fundo ou no Esc (o Voltar já tira a entrada sozinho)
    if (entry.current) releaseSheetEntry(window.history, entry.current);
    entry.current = 0;
  }, [showing]);
  if (!photos.length) return null;
  const src = (id: string) => `/api/orcamento/${quoteId}/foto/${id}${token ? `?t=${encodeURIComponent(token)}` : ""}`;
  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              aria-label={`Ampliar foto ${i + 1} de ${photos.length}`}
              className="press relative block size-24 overflow-hidden rounded-[14px] bg-sunken ring-1 ring-line"
            >
              <UploadedImage src={src(p.id)} alt="" className="object-cover" />
            </button>
          </li>
        ))}
      </ul>
      {showing && <Viewer src={src(photos[open].id)} label={`Foto ${open + 1} de ${photos.length}`} onClose={() => setOpen(null)} />}
    </>
  );
}

/**
 * O Voltar do Android fecha a foto em vez de sair da página, como no Sheet: a foto aberta ganha uma
 * entrada no histórico (por cima da folha, se houver uma). Devolve como parar de ouvir.
 */
export function holdBack(entry: RefObject<number>, onBack: () => void, win: Window = window): () => void {
  // em modo estrito o efeito roda duas vezes: não cria a entrada de novo
  if (!entry.current || sheetEntryDepth(win.history.state) !== entry.current) entry.current = pushSheetEntry(win.history);
  const depth = entry.current;
  const onPop = () => {
    if (popOutcome(depth, win.history.state, { busy: false, samePage: true }) === "stay") return;
    entry.current = 0;
    onBack();
  };
  win.addEventListener("popstate", onPop);
  return () => win.removeEventListener("popstate", onPop);
}

function Viewer({ src, label, onClose }: { src: string; label: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref, onClose);
  return createPortal(
    <div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onClick={onClose} className="fixed inset-0 z-[80] grid place-items-center bg-black/90 p-4 outline-none">
      <img src={src} alt={label} className="max-h-[88dvh] max-w-full rounded-[12px] object-contain" onClick={(e) => e.stopPropagation()} />
      <button type="button" onClick={onClose} aria-label="Fechar foto" className="press absolute right-4 top-[max(1rem,env(safe-area-inset-top))] grid size-11 place-items-center rounded-full bg-white/15 text-white">
        <X className="size-5" />
      </button>
    </div>,
    document.body,
  );
}
