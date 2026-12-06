import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";

/**
 * Topo das telas de entrar/cadastrar. No celular é um card vermelho com
 * ilustração 3D (o painel lateral do desktop some ali); no desktop vira um
 * título simples, porque a ilustração já está no painel ao lado.
 */
export function AuthHero({
  eyebrow,
  title,
  text,
  emoji,
  sparkA,
  sparkB,
}: {
  eyebrow: string;
  title: string;
  text: string;
  emoji: string;
  sparkA: string;
  sparkB: string;
}) {
  return (
    <>
      {/* celular / tablet */}
      <section
        className="relative isolate mb-6 overflow-hidden rounded-2xl px-5 pb-6 pt-5 text-white lg:hidden"
        style={{ background: "linear-gradient(135deg, #EA1D2C 0%, #B3121F 100%)" }}
      >
        <span
          aria-hidden
          className="absolute inset-0 -z-10 opacity-50"
          style={{ backgroundImage: "radial-gradient(rgb(255 255 255 / .14) 1.4px, transparent 1.6px)", backgroundSize: "18px 18px" }}
        />
        <span
          aria-hidden
          className="absolute -right-10 top-1/2 -z-10 aspect-square h-[92%] -translate-y-1/2 rounded-full bg-white shadow-[inset_0_-10px_24px_rgb(0_0_0/.10)]"
        />
        <span aria-hidden className="absolute right-[9%] top-1/2 -z-10 -translate-y-1/2">
          <span className="relative block">
            <Emoji char={emoji} className="rotate-[-8deg] text-[62px] drop-shadow-[0_12px_14px_rgb(0_0_0/.25)]" />
            <Emoji char={sparkA} className="absolute -left-5 -top-3 rotate-[-14deg] text-[24px]" />
            <Emoji char={sparkB} className="absolute -bottom-4 -left-4 rotate-[10deg] text-[24px]" />
          </span>
        </span>
        <div className="max-w-[62%]">
          <p className="text-[11px] font-semibold uppercase tracking-[.06em] text-white/85">{eyebrow}</p>
          <h1 className="mt-1 text-[22px] font-extrabold leading-[1.1] tracking-[-0.02em]">{title}</h1>
          <p className="mt-2 text-[13px] leading-snug text-white/90">{text}</p>
        </div>
      </section>

      {/* desktop */}
      <div className="mb-7 hidden items-center gap-4 lg:flex">
        <span className="grid size-14 shrink-0 place-items-center rounded-full bg-coral-soft">
          <Emoji char={emoji} className="text-[32px]" />
        </span>
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-[.06em] text-coral">{eyebrow}</p>
          <h1 className="text-[28px] font-extrabold leading-tight tracking-[-0.02em] text-ink">{title}</h1>
          <p className="mt-0.5 text-[14px] text-fg-2">{text}</p>
        </div>
      </div>
    </>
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

/** Atalho pra quem tem loja: cadastro de empresa */
export function BusinessCard({ text }: { text: string }) {
  return (
    <Link
      href="/cadastro/empresa"
      className="group mt-8 flex items-center gap-3.5 rounded-2xl border border-line-2 bg-white p-4 transition-colors hover:bg-sunken"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-sunken">
        <Emoji char="🏪" className="text-[28px]" />
      </span>
      <span className="grid min-w-0 flex-1 leading-snug">
        <b className="text-[15px] font-semibold text-ink">Tem uma loja ou empresa?</b>
        <span className="text-[13px] text-fg-2">{text}</span>
      </span>
      <span className="inline-flex size-8 shrink-0 items-center justify-center gap-0.5 rounded-full bg-coral-soft text-[13px] font-semibold text-coral sm:w-auto sm:pl-3 sm:pr-2">
        <span className="hidden sm:inline">Cadastrar</span>
        <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}
