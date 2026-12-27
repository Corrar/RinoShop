"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** Foto que passou pela conferência (um rosto só, à vista). Sem foto, ou quando ela deixou de abrir para a loja, a inicial */
export function RiderPhoto({ name, photo, size, className }: { name: string; photo: string | null; size: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-full bg-sunken font-semibold text-fg-2", className)} style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {photo && !broken ? (
        // foto fechada: a rota confere quem está logado, e o otimizador de imagens não tem a sessão
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          onError={() => setBroken(true)}
          // a falha pode vir antes de a tela ligar os botões
          ref={(img) => { if (img?.complete && img.currentSrc && !img.naturalWidth) setBroken(true); }}
          className="size-full object-cover"
        />
      ) : (
        <span aria-hidden>{name.trim()[0]?.toUpperCase() ?? "?"}</span>
      )}
    </span>
  );
}
