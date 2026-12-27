"use client";

import { useEffect, useRef } from "react";
import { Printer } from "lucide-react";
import { autoPrint } from "@/lib/printer/once";
import { loadLogo } from "./printer/logo";

/** Abre a janela de impressão ao carregar (com a logo e a letra já no lugar) e oferece o botão para repetir */
export function PrintButton({ logoUrl }: { logoUrl?: string | null }) {
  const auto = useRef<ReturnType<typeof autoPrint> | null>(null);
  useEffect(() => {
    const job = autoPrint(Promise.all([loadLogo(logoUrl), document.fonts?.ready]), () => window.print());
    auto.current = job;
    return job.cancel;
  }, [logoUrl]);
  return (
    <button
      type="button"
      onClick={() => (auto.current ? auto.current.now() : window.print())}
      className="print:hidden inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink"
    >
      <Printer className="size-4" /> Imprimir comanda
    </button>
  );
}
