/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { cn } from "@/lib/utils";

export type Shortcut = { href: string; art: "selos" | "repetir" | "favoritas" | "cupons"; label: string; badge?: string | null };

/** Atalhos de quem tem conta (só os que a pessoa tem): bloco com a ilustração grande e o nome embaixo, como as categorias */
export function Shortcuts({ items }: { items: Shortcut[] }) {
  return (
    <nav aria-label="Seus atalhos" className="flex gap-2 sm:gap-3">
      {items.map((s) => (
        <Link key={s.href} href={s.href} aria-label={s.badge ? `${s.label}, ${s.badge}` : undefined} className="press group min-w-0 max-w-[120px] flex-1 text-center max-[359px]:[&:nth-child(4)]:hidden">
          <span className="relative grid h-[52px] place-items-center rounded-[18px] bg-card shadow-float sm:h-[72px] sm:rounded-[20px]">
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
                "size-[42px] select-none object-contain drop-shadow-[0_4px_5px_rgb(0_0_0/.16)] transition-transform duration-500 ease-spring group-hover:scale-105 sm:size-[58px]",
                s.badge && "-translate-y-[4px]",
              )}
            />
            {s.badge && (
              <span aria-hidden className="absolute bottom-[3px] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-coral px-1.5 py-[2.5px] text-[9.5px] font-bold sm:text-[10px] leading-none text-white">
                {s.badge}
              </span>
            )}
          </span>
          <span className="mt-1.5 flex justify-center whitespace-nowrap text-[11.5px] font-medium text-ink sm:text-[13px]">{s.label}</span>
        </Link>
      ))}
    </nav>
  );
}
