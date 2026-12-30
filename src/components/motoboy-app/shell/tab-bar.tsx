"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { CalendarDays, House, UserRound, Wallet } from "lucide-react";
import { GlassPill, useGlassPill } from "@/components/ui/glass";
import { cn } from "@/lib/utils";
import { EXAMPLE, isExample, riderTab, type RiderTab } from "./tabs";

const TABS: { key: RiderTab; label: string; Icon: typeof House }[] = [
  { key: "entregas", label: "Início", Icon: House },
  { key: "ganhos", label: "Ganhos", Icon: Wallet },
  { key: "trabalhos", label: "Trabalhos", Icon: CalendarDays },
  { key: "perfil", label: "Perfil", Icon: UserRound },
];

/** Barra de abas do Vitraa Entrega: a mesma de vidro do app do cliente, em todo tamanho de tela */
export function RiderTabBar() {
  const path = usePathname();
  const now = riderTab(path);
  // a aba tocada acende na hora; volta a seguir o endereço quando a página abre
  const [tap, setTap] = useState<{ from: string; to: RiderTab | null }>({ from: path, to: null });
  if (tap.from !== path) setTap({ from: path, to: null });
  const active = tap.to ?? now;
  const { track, pill, lens, handlers } = useGlassPill<HTMLDivElement>(active);
  if (!now) return null;
  return (
    <nav aria-label="Vitraa Entrega" data-abas="sempre" className="[html:has([data-navegando])_&]:hidden pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-bg/90 from-35% to-transparent px-3.5 pb-[max(14px,env(safe-area-inset-bottom))] pt-6">
      <div className="glass pointer-events-auto mx-auto h-[60px] max-w-[520px] rounded-full">
        <div ref={track} className="glass-track flex h-full items-stretch rounded-full p-[5px]" {...handlers}>
          <GlassPill pill={pill} lens={lens} />
          {TABS.map(({ key, label, Icon }) => {
            const on = key === active;
            return (
              <Link
                key={key}
                href={`${isExample(path) ? EXAMPLE : "/motoboy"}/${key}`}
                draggable={false}
                data-glass={key}
                data-on={on}
                aria-current={key === now ? "page" : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  setTap({ from: path, to: key === now ? null : key });
                }}
                className={cn("press relative z-10 flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full text-[11.5px] leading-none tracking-[-0.01em] transition-colors duration-200", on ? "font-bold text-ink" : "font-medium text-fg-2")}
              >
                <span key={on ? "on" : "off"} className={cn("grid place-items-center", on && "bump")}>
                  <Icon className="size-[22px]" strokeWidth={on ? 2.3 : 1.9} aria-hidden />
                </span>
                {label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
