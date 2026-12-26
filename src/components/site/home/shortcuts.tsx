/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { cn } from "@/lib/utils";

export type Shortcut = { href: string; art: "selos" | "repetir" | "favoritas" | "cupons"; label: string; badge?: string | null };

/** Atalhos de quem tem conta (só os que a pessoa tem): bloco com a ilustração grande e o nome embaixo, como as categorias */
export function Shortcuts({ items }: { items: Shortcut[] }) {
  return (
    <nav aria-label="Seus atalhos" className="flex gap-2.5 sm:gap-3">
      {items.map((s) => (
        <Link key={s.href} href={s.href} aria-label={s.badge ? `${s.label}, ${s.badge}` : undefined} className="press group min-w-0 flex-1 text-center sm:max-w-[176px]">
          <span className="relative grid h-[84px] place-items-center rounded-[22px] bg-card shadow-float sm:h-[96px]">
            {/* arte 3D própria (scripts/arte/atalhos.py); o ?v= muda junto com a arte, porque o celular guarda /icons */}
            <img
              src={`/icons/atalho-${s.art}.webp?v=2`}
              alt=""
              width={264}
              height={264}
              draggable={false}
              decoding="async"
              loading="lazy"
              className={cn(
                "size-[66px] select-none object-contain drop-shadow-[0_5px_6px_rgb(0_0_0/.16)] transition-transform duration-500 ease-spring group-hover:scale-105 sm:size-[76px]",
                s.badge && "-translate-y-[5px]",
              )}
            />
            {s.badge && (
              <span aria-hidden className="absolute bottom-[7px] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-coral px-2 py-[3px] text-[11px] font-bold leading-none text-white">
                {s.badge}
              </span>
            )}
          </span>
          <span className="mt-[7px] block truncate text-[13px] font-medium text-ink max-[359px]:text-[12px] max-[359px]:tracking-tight sm:text-[14px]">{s.label}</span>
        </Link>
      ))}
    </nav>
  );
}
