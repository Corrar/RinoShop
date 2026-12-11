import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";

/**
 * Topo das telas de entrar/cadastrar, no estilo das telas de configurações do app
 * de referência: título forte, legenda cinza e pílulas com contorno. O mascote fica
 * espiando por cima do cartão do formulário (AuthCard).
 */
export function AuthHero({ eyebrow, title, text, tags }: { eyebrow: string; title: string; text: string; tags?: string[] }) {
  return (
    <div className="mb-5">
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

/** Cartão claro do formulário */
export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="relative rounded-[28px] bg-card p-5 shadow-float sm:p-6">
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
      className="group relative mt-8 block overflow-hidden rounded-[26px] bg-ink px-5 pb-5 pt-[18px] text-white shadow-[0_18px_36px_-20px_rgb(0_0_0/.55)] transition-transform active:scale-[.99]"
    >
      <span aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-[radial-gradient(closest-side,rgb(233_69_47/.38),transparent)]" />
      <p className="relative text-[13px] font-semibold text-[#ff8a70]">PedeRino para negócios</p>
      <span className="relative mt-1 flex items-end justify-between gap-4">
        <span className="grid min-w-0 gap-1">
          <b className="text-[18px] font-semibold leading-tight tracking-[-0.02em]">Tem uma loja ou empresa?</b>
          <span className="text-[13.5px] leading-snug text-white/60">{text}</span>
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-ink transition-transform group-hover:translate-x-0.5">
          <ArrowRight className="size-[18px]" strokeWidth={2.2} />
        </span>
      </span>
    </Link>
  );
}
