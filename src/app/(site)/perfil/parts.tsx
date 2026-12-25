import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Mascot } from "@/components/brand/mascot";

/* Peças do perfil no estilo das telas de configurações do app de referência:
   cartões claros e grandes, títulos fortes, legenda cinza baixinha, pílulas
   com contorno, barras finas de uso e o mascote espiando no canto. */

export function Card({
  title,
  caption,
  action,
  className,
  children,
  id,
}: {
  title?: ReactNode;
  caption?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className={cn("relative scroll-mt-24 rounded-[20px] sm:rounded-[26px] bg-card p-3.5 shadow-float sm:p-6", className)}>
      {(title || action) && (
        <header className="mb-3 sm:mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            {title && <h2 className="text-[16px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[20px]">{title}</h2>}
            {caption && <p className="mt-1 text-[12.5px] sm:text-[13.5px] leading-snug text-fg-2">{caption}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

/** Pílula com contorno ("Horário", "Categoria"…) */
export function TagPill({
  children,
  className,
  size = "md",
  muted,
}: {
  children: ReactNode;
  className?: string;
  size?: "sm" | "md" | "lg";
  /** contorno e texto cinza (ex.: "Esgotado") */
  muted?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border-[1.5px] font-semibold",
        size === "sm" ? "h-6 px-2.5 text-[11.5px]" : size === "lg" ? "h-8 px-3.5 text-[13px]" : "h-7 px-3 text-[12.5px]",
        muted ? "border-line-2 text-fg-2" : "border-ink text-ink",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Uma descoberta: pílula + frase forte + de onde veio */
export function Insight({ tag, title, caption, d = 0, className }: { tag: string; title: ReactNode; caption?: ReactNode; d?: number; className?: string }) {
  return (
    <li className={cn("rise grid grid-cols-[96px_1fr] items-start gap-x-3 sm:grid-cols-[108px_1fr] sm:gap-x-4", className)} style={{ "--d": d } as CSSProperties}>
      <TagPill className="mt-px justify-self-start">{tag}</TagPill>
      <div className="min-w-0">
        <p className="text-[14px] font-semibold leading-snug tracking-[-0.01em] text-ink sm:text-[17px]">{title}</p>
        {caption && <p className="mt-0.5 text-[12.5px] sm:text-[13.5px] leading-snug text-fg-2">{caption}</p>}
      </div>
    </li>
  );
}

/** Mascote espiando no canto do cartão (decorativo) */
export function Peek({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("pointer-events-none absolute bottom-2 right-3 sm:bottom-3 sm:right-5", className)}>
      <Mascot className="w-[64px] drop-shadow-[0_10px_10px_rgb(120_40_10/.16)] sm:w-[92px]" />
    </span>
  );
}

/** "Janela de 5 horas ····· 8%": rótulo, valor, barra grossa e legenda */
export function Meter({ label, value, ratio, caption }: { label: ReactNode; value: ReactNode; ratio: number; caption?: ReactNode }) {
  const w = Math.max(0, Math.min(1, ratio));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[14px] sm:text-[15px] font-semibold text-ink">{label}</span>
        <span className="text-[14px] sm:text-[15px] font-semibold tabular-nums text-ink">{value}</span>
      </div>
      <div className="mt-2 h-[6px] overflow-hidden rounded-full bg-sunken">
        <div className="grow-x h-full rounded-full bg-ink" style={{ width: `${Math.max(w * 100, w > 0 ? 3 : 0)}%` }} />
      </div>
      {caption && <p className="mt-2 text-[12.5px] sm:text-[13px] text-fg-2">{caption}</p>}
    </div>
  );
}

/** Linha de uso: ícone · nome · detalhe ····· contagem | % — com barra */
export function UsageRow({
  href,
  leading,
  name,
  sub,
  count,
  ratio,
  bar = ratio,
  d,
}: {
  /** sem endereço: a loja saiu do app e a linha não abre nada */
  href?: string;
  leading: ReactNode;
  name: string;
  sub?: string;
  count: string;
  /** fatia do total (o número em %) */
  ratio: number;
  /** comprimento da barra (relativo à primeira da lista) */
  bar?: number;
  d: number;
}) {
  const row = "grid grid-cols-[auto_1fr_auto] items-center gap-x-3 rounded-[16px] px-2 py-2.5";
  const content = (
    <>
      {leading}
      <span className="min-w-0">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-[13px] sm:text-[14px]">
            <b className="font-semibold text-ink group-hover:underline">{name}</b>
            {sub && <span className="hidden text-fg-2 sm:inline"> · {sub}</span>}
          </span>
          <span className="shrink-0 text-[12px] sm:text-[12.5px] tabular-nums text-fg-2">{count}</span>
        </span>
        <span className="mt-1.5 block h-[5px] overflow-hidden rounded-full bg-sunken">
          <span
            className="grow-x block h-full rounded-full bg-ink"
            style={{ width: `${Math.max(bar * 100, 4)}%`, "--d": d } as CSSProperties}
          />
        </span>
        {!href && <span className="mt-1 block text-[12px] sm:text-[12.5px] text-fg-3">Loja indisponível</span>}
      </span>
      <b className="w-12 text-right text-[14px] sm:text-[15px] font-bold tabular-nums text-ink">{Math.round(ratio * 100)}%</b>
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className={`group ${row} transition-colors hover:bg-sunken/60`}>
          {content}
        </Link>
      ) : (
        <div className={row}>{content}</div>
      )}
    </li>
  );
}

/** Linha de lista que leva a outra página (ícone redondo, título, dica, seta) */
export function RowLink({ href, icon, title, hint }: { href: string; icon: ReactNode; title: string; hint?: string }) {
  return (
    <Link
      href={href}
      className="flex min-h-[56px] items-center gap-3 px-3.5 py-2.5 sm:min-h-[64px] sm:gap-3.5 sm:px-4 sm:py-3 transition-colors hover:bg-sunken/60 active:bg-sunken"
    >
      <span className="grid size-9 sm:size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-[17px] sm:[&_svg]:size-[19px]">{icon}</span>
      <span className="grid min-w-0 flex-1 leading-tight">
        <span className="text-[14px] sm:text-[15px] font-semibold text-ink">{title}</span>
        {hint && <span className="mt-0.5 truncate text-[12.5px] sm:text-[13px] text-fg-2">{hint}</span>}
      </span>
      <ChevronRight className="size-[18px] sm:size-5 shrink-0 text-fg-3" />
    </Link>
  );
}

/** Item do menu lateral (desktop) */
export function NavItem({
  href,
  icon,
  label,
  count,
  active,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  count?: number;
  active?: boolean;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-10 items-center gap-3 rounded-[12px] px-3 text-[14.5px] transition-colors [&_svg]:size-[17px]",
        active ? "bg-card font-medium text-ink shadow-float" : "text-fg hover:bg-hover",
      )}
    >
      <span className={active ? "text-ink" : "text-fg-2"}>{icon}</span>
      <span className="flex-1">{label}</span>
      {count != null && count > 0 && <span className="text-[12px] tabular-nums text-fg-2">{count}</span>}
    </Link>
  );
}

/** Cartão de estado vazio com o Rino no centro, título forte e até dois botões (escuro e claro) */
export function MascotHero({
  title,
  text,
  primary,
  secondary,
}: {
  title: ReactNode;
  text: ReactNode;
  primary: { href: string; label: string };
  secondary?: { href: string; label: string };
}) {
  return (
    <section className="rise relative overflow-hidden rounded-[20px] sm:rounded-[28px] bg-card px-4 pb-4 pt-5 text-center shadow-float sm:px-8 sm:pb-8 sm:pt-7">
      <div aria-hidden className="dots pointer-events-none absolute inset-x-0 top-0 h-28 opacity-60 [mask-image:linear-gradient(#000,transparent)]" />
      <span className="relative inline-block">
        <Mascot priority className="w-[104px] drop-shadow-[0_14px_14px_rgb(120_40_10/.18)] sm:w-[148px]" />
      </span>
      <h2 className="relative mt-3 sm:mt-4 text-balance text-[18px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[28px]">{title}</h2>
      <p className="relative mx-auto mt-1.5 max-w-[360px] text-pretty text-[13px] sm:text-[14.5px] leading-snug text-fg-2">{text}</p>
      <div className={cn("relative mx-auto mt-4 sm:mt-6 grid gap-2.5", secondary ? "max-w-[440px] sm:grid-cols-2" : "max-w-[260px]")}>
        <Link
          href={primary.href}
          className="inline-flex h-11 sm:h-12 items-center justify-center rounded-full bg-ink text-[14.5px] sm:text-[15px] font-semibold text-on-ink transition-transform active:scale-[.97]"
        >
          {primary.label}
        </Link>
        {secondary && (
          <Link
            href={secondary.href}
            className="inline-flex h-11 sm:h-12 items-center justify-center rounded-full bg-sunken text-[14.5px] sm:text-[15px] font-semibold text-ink transition-[background-color,transform] hover:bg-raised active:scale-[.97]"
          >
            {secondary.label}
          </Link>
        )}
      </div>
    </section>
  );
}
