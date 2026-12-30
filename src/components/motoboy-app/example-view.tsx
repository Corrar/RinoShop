"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

/** A faixa de exemplo e a tela embaixo dela, só para olhar: `inert` segura toque e teclado, e o toque avisa por quê */
export function ExampleView({ states, home, children }: { states?: { label: string; href: string; on: boolean }[]; /** no Início não há cabeçalho em cima */ home?: boolean; children: ReactNode }) {
  return (
    <>
      <div className={cn("grid gap-2.5 bg-ink p-3 text-on-ink", home ? "-mx-4 pt-[calc(0.75rem+env(safe-area-inset-top))]" : "mb-4 rounded-[20px]")}>
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-[13px] leading-snug">
            <b className="block text-[14.5px] font-semibold">Exemplo</b> Dados inventados, só para você ver.
          </p>
          <Link href="/admin/motoboys" className="press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-card px-4 text-[13.5px] font-semibold text-ink">
            <ArrowLeft className="size-4" aria-hidden /> Admin
          </Link>
        </div>
        {states && (
          <nav aria-label="Situação do exemplo" className="flex gap-1.5">
            {states.map((s) => (
              <Link key={s.href} href={s.href} replace scroll={false} aria-current={s.on ? "true" : undefined} className={cn("press grid min-h-11 min-w-0 flex-1 place-items-center rounded-full px-2 text-center text-[13px] font-semibold leading-tight ring-1 ring-current", s.on && "bg-card text-ink")}>
                {s.label}
              </Link>
            ))}
          </nav>
        )}
      </div>
      <div onClick={() => toast("É só um exemplo: aqui os botões não funcionam.", "info")}>
        <div inert>{children}</div>
      </div>
    </>
  );
}
