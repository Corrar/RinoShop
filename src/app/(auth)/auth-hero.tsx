import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { Mascot } from "@/components/brand/mascot";

/**
 * Topo das telas de entrar/cadastrar, no estilo das telas de configurações do app
 * de referência: título forte, legenda cinza e pílulas com contorno. O mascote fica
 * espiando por cima do cartão do formulário (AuthCard).
 */
export function AuthHero({ eyebrow, title, text, tags }: { eyebrow: string; title: string; text: string; tags?: string[] }) {
  return (
    <div className="mb-5 pr-[92px] sm:pr-[110px]">
      <p className="text-[12.5px] font-semibold uppercase tracking-[.08em] text-coral">{eyebrow}</p>
      <h1 className="mt-1.5 text-[30px] font-bold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[34px]">{title}</h1>
      <p className="mt-2 text-[14.5px] leading-snug text-fg-2">{text}</p>
      {tags && tags.length > 0 && (
        <ul className="mt-3.5 flex flex-wrap gap-1.5">
          {tags.map((t) => (
            <li
              key={t}
              className="inline-flex h-7 items-center rounded-full border-[1.5px] border-ink px-3 text-[12.5px] font-semibold text-ink"
            >
              {t}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Cartão claro do formulário, com o mascote espiando por cima da borda */
export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="relative rounded-[28px] bg-card p-5 shadow-float sm:p-6">
      <span aria-hidden className="pointer-events-none absolute -top-[66px] right-4 sm:-top-[76px] sm:right-6">
        <Mascot priority className="w-[86px] drop-shadow-[0_10px_10px_rgb(120_40_10/.16)] sm:w-[100px]" />
      </span>
      {children}
    </div>
  );
}

/** "Ou" entre a ação principal e a secundária */
export function OrDivider({ label }: { label: string }) {
  return (
    <div className="my-6 flex items-center gap-3 text-[13px] text-fg-3">
      <span className="h-px flex-1 bg-line" />
      {label}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

/** Linha clara com ação à direita ("Já tem conta? Entrar") */
export function SwitchRow({ text, cta, href }: { text: string; cta: string; href: string }) {
  return (
    <Link
      href={href}
      className="group mt-3 flex h-14 items-center justify-between gap-3 rounded-[20px] bg-card pl-5 pr-2 shadow-float transition-colors hover:bg-white"
    >
      <span className="text-[14.5px] text-fg-2">{text}</span>
      <span className="inline-flex h-10 items-center gap-1 rounded-full bg-sunken pl-4 pr-3 text-[14px] font-semibold text-ink transition-colors group-hover:bg-raised">
        {cta}
        <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

/** Atalho pra quem tem loja: cadastro de empresa */
export function BusinessCard({ text }: { text: string }) {
  return (
    <Link
      href="/cadastro/empresa"
      className="group mt-8 flex items-center gap-3.5 rounded-[24px] bg-ink p-4 text-white shadow-[0_18px_36px_-20px_rgb(0_0_0/.55)] transition-transform active:scale-[.99]"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white/10">
        <Emoji char="🏪" className="text-[26px]" />
      </span>
      <span className="grid min-w-0 flex-1 leading-snug">
        <b className="text-[15px] font-semibold">Tem uma loja ou empresa?</b>
        <span className="text-[13px] text-white/60">{text}</span>
      </span>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-ink">
        <ChevronRight className="size-[18px] transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}
