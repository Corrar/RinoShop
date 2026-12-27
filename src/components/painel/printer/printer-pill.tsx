"use client";

import Link from "next/link";
import { Printer } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocalStore } from "@/components/site/cart/local-store";
import { usePrinter } from "./device";
import { printerStores } from "./state";

/** Atalho no quadro de pedidos: diz se a impressora está ligada e leva aos ajustes */
export function PrinterPill({ slug, team, className }: { slug: string; team?: string; className?: string }) {
  const auto = useLocalStore(printerStores(slug).auto);
  const { state, alone, queued } = usePrinter();
  const bad = auto.on && (state === "lost" || state === "error" || state === "none" || !alone || queued);
  const label = state === "none" ? "Conectar impressora" : bad ? "Ver impressora" : state === "printing" ? "Imprimindo…" : auto.on ? "Imprime sozinho" : "Impressora";
  return (
    <Link href={team ? `/equipe/${team}/impressora` : "/painel/impressora"} className={cn(className, bad ? "border-[1.5px] border-ink text-ink hover:bg-sunken/60" : "bg-card text-ink shadow-float hover:bg-hover")}>
      <Printer className={auto.on && !bad ? "text-mint" : undefined} />
      {label}
    </Link>
  );
}
