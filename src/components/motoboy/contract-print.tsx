"use client";

import { Printer } from "lucide-react";
import { buttonClass } from "@/components/ui/button";

/** A janela de impressão do próprio celular também salva em PDF */
export function ContractPrint({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass("ink", "lg", className)}>
      <Printer className="size-[18px]" /> Imprimir ou salvar em PDF
    </button>
  );
}
