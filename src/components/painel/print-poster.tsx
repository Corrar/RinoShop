"use client";
/* eslint-disable @next/next/no-img-element -- imagem gerada para a loja, sem cache */

import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";
import { markKitShared } from "@/app/painel/divulgar/actions";

function print() {
  // conta como divulgação da loja no checklist do painel
  markKitShared("print").catch(() => undefined);
  window.print();
}

/** Cartaz em folha inteira: abre a impressão quando a imagem termina de carregar */
export function PrintPoster({ src, downloadHref, alt, width, height }: { src: string; downloadHref: string; alt: string; width: number; height: number }) {
  const img = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const opened = useRef(false);

  // a imagem pode terminar antes de a página ficar interativa: o onLoad já passou
  useEffect(() => {
    if (img.current?.complete) setState(img.current.naturalWidth ? "ready" : "error");
  }, []);

  useEffect(() => {
    if (state !== "ready" || opened.current) return;
    opened.current = true;
    const id = window.setTimeout(print, 400);
    return () => window.clearTimeout(id);
  }, [state]);

  const pill = "inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[14.5px] font-semibold";
  return (
    <>
      <div className="flex flex-wrap justify-center gap-2 print:hidden">
        <button type="button" onClick={print} disabled={state !== "ready"} className={`${pill} bg-ink text-on-ink disabled:opacity-60`}>
          {state === "loading" ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />} Imprimir
        </button>
        <a href={downloadHref} download className={`${pill} border-[1.5px] border-line-2 text-ink hover:border-ink`}>
          <Download className="size-4" /> Baixar
        </a>
      </div>
      <p className="max-w-[420px] text-center text-[13px] leading-snug text-fg-2 print:hidden">
        {state === "error"
          ? "Não deu para montar o cartaz agora. Recarregue a página."
          : "Se a janela de impressão não abrir, toque em Imprimir ou baixe a imagem e imprima numa papelaria."}
      </p>
      <img
        ref={img}
        src={src}
        alt={alt}
        width={width}
        height={height}
        onLoad={() => setState("ready")}
        onError={() => setState("error")}
        className="print-poster h-auto w-full max-w-[520px] rounded-[10px] shadow-pop"
      />
    </>
  );
}
