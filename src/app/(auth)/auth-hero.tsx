import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";

/**
 * Topo das telas de entrar/cadastrar: chamada laranja pequena, título preto forte e
 * legenda cinza. Minimalista, sem cartões: o formulário fica direto no fundo branco.
 */
export function AuthHero({ eyebrow, title, text, tags }: { eyebrow: string; title: string; text: string; tags?: string[] }) {
  return (
    <div className="mb-7">
      <p className="text-[12.5px] font-semibold uppercase tracking-[.1em] text-coral">{eyebrow}</p>
      <h1 className="mt-2 text-[32px] font-bold leading-[1.04] tracking-[-0.035em] text-ink sm:text-[36px]">{title}</h1>
      <p className="mt-2.5 text-[15px] leading-snug text-fg-2">{text}</p>
      {tags && tags.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5">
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

/** Área do formulário (sem fundo próprio: fica direto na folha branca) */
export function AuthCard({ children }: { children: ReactNode }) {
  return <div className="relative">{children}</div>;
}

/** "Ou" entre a ação principal e a secundária */
export function OrDivider({ label }: { label: string }) {
  return (
    <div className="my-6 flex items-center gap-3 text-[13px] text-fg-3">
      <span className="h-px flex-1 bg-line-2" />
      {label}
      <span className="h-px flex-1 bg-line-2" />
    </div>
  );
}

/** "Já tem conta? Entrar": uma linha de texto com o link em laranja */
export function SwitchRow({ text, cta, href }: { text: string; cta: string; href: string }) {
  return (
    <p className="mt-7 text-center text-[14.5px] text-fg-2">
      {text}{" "}
      <Link href={href} className="group inline-flex items-center gap-0.5 font-semibold text-coral hover:underline hover:underline-offset-4">
        {cta}
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
      </Link>
    </p>
  );
}

/** Atalho pra quem tem loja: linha discreta no fim do formulário */
export function BusinessCard({ text }: { text: string }) {
  return (
    <Link
      href="/cadastro/empresa"
      className="group mt-10 flex items-center justify-between gap-4 border-t border-line-2 pt-5"
    >
      <span className="grid min-w-0 gap-0.5">
        <b className="text-[15.5px] font-semibold tracking-[-0.01em] text-ink">Tem uma loja ou empresa?</b>
        <span className="text-[13.5px] leading-snug text-fg-2">{text}</span>
      </span>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-on-ink transition-transform group-hover:translate-x-0.5">
        <ArrowRight className="size-[18px]" strokeWidth={2.2} />
      </span>
    </Link>
  );
}
