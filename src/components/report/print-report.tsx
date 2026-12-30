"use client";

import { Printer } from "lucide-react";
import { Button, type ButtonVariant } from "@/components/ui/button";

/** A janela de impressão do próprio aparelho também salva em PDF: nenhum arquivo passa pelo servidor */
export function PrintReport({ label, variant, className }: { label: string; variant: ButtonVariant; className?: string }) {
  return (
    <Button type="button" variant={variant} size="lg" className={className} onClick={() => window.print()}>
      <Printer className="size-[18px]" aria-hidden /> {label}
    </Button>
  );
}
