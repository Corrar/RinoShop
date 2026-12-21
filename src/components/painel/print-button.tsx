"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";

/** Abre a janela de impressão ao carregar e oferece o botão para repetir */
export function PrintButton() {
  useEffect(() => {
    const id = window.setTimeout(() => window.print(), 400);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="print:hidden inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink"
    >
      <Printer className="size-4" /> Imprimir comanda
    </button>
  );
}
