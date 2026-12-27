"use client";

import Link from "next/link";
import { ScanText } from "lucide-react";
import { useLocalStore } from "@/components/site/cart/local-store";
import { cn } from "@/lib/utils";
import { dark } from "../addons/window";
import { SURFACE } from "../surface";
import { listStore, waitingText } from "./saved";

/** A lista lida da foto que ainda não entrou na loja: sem isto, quem saiu da tela não sabe que ela está guardada */
export function PhotoWaiting({ storeSlug }: { storeSlug: string }) {
  const text = waitingText(useLocalStore(listStore(storeSlug)));
  if (!text) return null;
  return (
    <section aria-label="Lista esperando" className={cn(SURFACE, "flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-5")}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
        <ScanText className="size-[18px]" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 basis-[180px] leading-snug">
        <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-ink">{text}</h2>
        <p className="mt-0.5 text-[14px] text-fg-2">Falta conferir e colocar na loja.</p>
      </div>
      <Link href="/painel/produtos/foto" className={cn(dark, "flex-1 sm:flex-none")}>
        Continuar
      </Link>
    </section>
  );
}
