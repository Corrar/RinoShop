"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { dark, line } from "@/components/painel/addons/window";
import { Card } from "@/components/ui/card";

/** `href` null = a loja ainda não está no ar */
export function Done({ count, href, onMore }: { count: number; href: string | null; onMore: () => void }) {
  const pieces = count === 1 ? "1 peça" : `${count} peças`;
  return (
    <Card className="mx-auto grid w-full max-w-xl animate-fade-up justify-items-center gap-1 px-5 py-9 text-center motion-reduce:animate-none">
      <span className="mb-3 grid size-14 place-items-center rounded-full bg-mint-soft text-mint-deep" aria-hidden>
        <Check className="size-7" strokeWidth={2.6} />
      </span>
      <h2 role="status" className="text-[24px] font-bold tracking-[-0.02em] text-ink">
        {href ? `${pieces} no ar` : `${pieces} ${count === 1 ? "guardada" : "guardadas"}`}
      </h2>
      {!href && <p className="max-w-xs text-[14.5px] leading-snug text-fg-2">{count === 1 ? "Ela aparece" : "Elas aparecem"} para os clientes quando a loja estiver no ar.</p>}
      <div className="mt-5 grid w-full max-w-xs gap-2.5">
        <Link href={href ?? "/painel/produtos"} className={dark}>
          {href ? "Ver minha loja" : "Ver peças"}
        </Link>
        <button type="button" onClick={onMore} className={line}>
          Pôr mais
        </button>
      </div>
    </Card>
  );
}
