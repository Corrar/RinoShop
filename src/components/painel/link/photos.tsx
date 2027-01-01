"use client";

import { useEffect, useRef, useState } from "react";
import { Images } from "lucide-react";
import { bringProductPhotos } from "@/app/painel/produtos/link-actions";
import { useLocalStore } from "@/components/site/cart/local-store";
import { failureMessage } from "@/lib/safe-action";
import { dark, line } from "../addons/window";
import { PHOTOS_PER_TURN } from "./limits";
import { dropPhotos, photosStore, photosText } from "./pending";

type Run = { done: number; of: number };
type End = { brought: number; missed: number; stop?: string };

/**
 * Traz as fotos da página para os itens já gravados, uma parte por vez. Sair no meio só para: as que faltam ficam no
 * aparelho e o cartão volta em Produtos. `auto`: começa sozinho, logo depois de gravar
 */
export function LinkPhotos({ storeSlug, auto = false }: { storeSlug: string; auto?: boolean }) {
  const left = useLocalStore(photosStore(storeSlug))?.list.length ?? 0;
  const [run, setRun] = useState<Run | null>(null);
  const [end, setEnd] = useState<End | null>(null);
  const turn = useRef<{ stop: boolean } | null>(null);

  const bring = async () => {
    const mine = { stop: false };
    turn.current = mine;
    const rest = () => photosStore(storeSlug).get()?.list ?? [];
    const of = rest().length;
    const now: End = { brought: 0, missed: 0 };
    setEnd(null);
    setRun({ done: 0, of });
    for (let part = rest().slice(0, PHOTOS_PER_TURN), done = 0; part.length && !mine.stop; part = rest().slice(0, PHOTOS_PER_TURN)) {
      const r = await bringProductPhotos(part).catch((e) => ({ ok: false as const, message: failureMessage(e) }));
      if (!r.ok) {
        now.stop = r.message;
        break;
      }
      dropPhotos(storeSlug, part);
      now.brought += r.brought;
      now.missed += r.missed;
      done += part.length;
      if (!mine.stop) setRun({ done, of });
    }
    if (turn.current !== mine) return;
    setRun(null);
    setEnd(now);
  };
  const first = useRef(bring);
  useEffect(() => {
    const t = auto ? setTimeout(() => void first.current(), 0) : undefined;
    return () => {
      clearTimeout(t);
      if (turn.current) turn.current.stop = true;
      turn.current = null;
    };
  }, [auto]);

  if (!run && !left && !end) return null;
  return (
    <section aria-label="Fotos dos itens" className="grid max-w-xl grid-cols-[minmax(0,1fr)] gap-3.5 rounded-[28px] bg-card p-5 shadow-float">
      <div className="flex items-center gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
          <Images className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 leading-snug">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-ink">{run ? "Trazendo as fotos" : left ? photosText(left) : end && broughtText(end.brought)}</h2>
          <p role="status" className="mt-0.5 text-[14px] tabular-nums text-fg-2">
            {run ? `${run.done} de ${run.of}` : left ? (end?.stop ?? "Faltou trazer do seu site.") : end?.missed ? `${end.missed === 1 ? "1 não abriu" : `${end.missed} não abriram`}. Coloque na edição do item.` : end?.brought ? "Cada uma no seu item." : "Os itens já têm foto."}
          </p>
        </div>
      </div>
      {run && (
        <div role="progressbar" aria-label="Fotos trazidas" aria-valuemin={0} aria-valuemax={run.of} aria-valuenow={run.done} className="h-2 overflow-hidden rounded-full bg-sunken">
          <div className="h-full rounded-full bg-mint transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.max(4, (run.done / Math.max(1, run.of)) * 100)}%` }} />
        </div>
      )}
      {run ? (
        <button
          type="button"
          onClick={() => {
            // a parte que já saiu termina por trás
            if (turn.current) turn.current.stop = true;
            setRun(null);
          }}
          className={line}
        >
          Deixar para depois
        </button>
      ) : left > 0 ? (
        <button type="button" onClick={() => void bring()} className={dark}>
          {left === 1 ? "Trazer a foto" : "Trazer as fotos"}
        </button>
      ) : null}
    </section>
  );
}

const broughtText = (n: number) => (n === 0 ? "Nenhuma foto nova" : n === 1 ? "1 foto na loja" : `${n} fotos na loja`);
