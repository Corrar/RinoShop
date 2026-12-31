"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Star, Trash2 } from "lucide-react";
import { ImageInput } from "@/components/ui/image-input";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { MAX_EXTRA_PHOTOS, type PiecePhoto } from "@/lib/piece-photos";
import { cn } from "@/lib/utils";
import { useHiddenInputValue } from "./fields";

const act = "press flex h-11 items-center gap-2 rounded-full border-[1.5px] border-line-2 px-4 text-[14px] font-semibold [&_svg]:size-4";

/**
 * As outras fotos da peça ou do serviço, numa fileira embaixo da principal. Tocar numa delas mostra o que dá para fazer; a caixinha
 * do fim põe mais uma, pelo mesmo envio da principal. Quem grava é o formulário (campo escondido `photos`).
 */
export function ExtraPhotos({ hint, value, onChange, onMain }: { /** o convite, enquanto não há outra */ hint: string; value: readonly PiecePhoto[]; onChange: (fn: (list: PiecePhoto[]) => PiecePhoto[]) => void; onMain: (url: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // a foto que acabou de subir entra na fileira, e o campo do envio volta a ficar vazio (chave nova)
  const sent = useHiddenInputValue(box, "novaFoto", "");
  const [last, setLast] = useState("");
  if (sent && sent !== last) setLast(sent);
  const add = useRef(onChange);
  useEffect(() => {
    add.current = onChange;
  });
  useEffect(() => {
    if (sent) add.current((list) => (list.length >= MAX_EXTRA_PHOTOS || list.some((p) => p.url === sent) ? list : [...list, { url: sent }]));
  }, [sent]);
  const at = value.findIndex((p) => p.url === open);
  const close = (then: () => void) => () => {
    setOpen(null);
    then();
  };

  return (
    <div ref={box} role="group" aria-label="Outras fotos" className="grid gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {value.map((p, i) => (
          <button
            key={p.url}
            type="button"
            aria-label={`Outra foto ${i + 1}`}
            aria-expanded={i === at}
            onClick={() => setOpen(i === at ? null : p.url)}
            className={cn("press relative size-16 overflow-hidden rounded-[14px] bg-sunken", i === at && "ring-2 ring-ink ring-offset-2 ring-offset-card")}
          >
            <UploadedImage src={p.url} alt="" sizes="64px" className="object-cover" />
          </button>
        ))}
        {value.length < MAX_EXTRA_PHOTOS && (
          <ImageInput
            key={last}
            name="novaFoto"
            aspect="product"
            crop
            label="Pôr outra foto"
            art={
              <span className="grid size-full place-items-center rounded-[14px] border-[1.5px] border-dashed border-line-2 text-fg-2">
                <ImagePlus className="size-5" aria-hidden />
              </span>
            }
            // do tamanho das outras, sem o selo de câmera, que é da principal
            className="[&_button]:size-16! [&_button>span:last-child:not(:first-child)]:hidden"
          />
        )}
        {value.length === 0 && <span className="min-w-0 flex-1 text-[13px] leading-snug text-fg-2">{hint}</span>}
      </div>
      {at >= 0 && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={close(() => onMain(value[at].url))} className={cn(act, "text-ink")}>
            <Star aria-hidden /> Usar como principal
          </button>
          <button type="button" onClick={close(() => onChange((list) => list.filter((p) => p.url !== value[at].url)))} className={cn(act, "text-danger")}>
            <Trash2 aria-hidden /> Tirar
          </button>
        </div>
      )}
    </div>
  );
}
