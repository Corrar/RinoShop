import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Emoji } from "@/components/brand/emoji";
import { Mascot } from "@/components/brand/mascot";
import { cn } from "@/lib/utils";

/**
 * Peças da "sala do time" do admin: chips no topo, falas com nome colorido,
 * avatar e balão cinza, anexos claros dentro do balão, botões em pílula e a
 * caixa de mensagem fixa embaixo. Usadas no Caixa e no Financeiro.
 */

export type Speaker = { name: string; color: string; emoji?: string };

export const SPEAKERS = {
  rino: { name: "Rino", color: "var(--color-coral-deep)" },
  caixa: { name: "Caixa", color: "var(--color-mint-deep)", emoji: "💰" },
  lojas: { name: "Lojas", color: "var(--color-lavender-deep)", emoji: "🏪" },
  destaques: { name: "Destaques", color: "var(--color-danger-deep)", emoji: "📣" },
  financeiro: { name: "Financeiro", color: "var(--color-sky-deep)", emoji: "💳" },
  analista: { name: "Analista", color: "var(--color-amber-deep)", emoji: "📊" },
  conferencia: { name: "Conferência", color: "var(--color-amber-deep)", emoji: "⏳" },
  extrato: { name: "Extrato", color: "var(--color-mint-deep)", emoji: "🧾" },
  despesas: { name: "Despesas", color: "var(--color-danger-deep)", emoji: "💸" },
} satisfies Record<string, Speaker>;

/** Faixa fixa dos chips no topo (fica abaixo da barra do celular) */
export function ChipBar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <nav
      aria-label={label}
      className="no-scrollbar sticky top-14 z-20 -mx-4 flex gap-1.5 overflow-x-auto bg-[linear-gradient(var(--color-bg)_78%,transparent)] px-4 pb-4 pt-2.5 sm:-mx-6 sm:justify-center sm:px-6 lg:top-0 lg:-mt-10 lg:pt-6"
    >
      {children}
    </nav>
  );
}

export const chipClass = (active: boolean) =>
  cn(
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full pl-2 pr-3.5 text-[13.5px] font-semibold text-ink transition-[background-color,box-shadow] duration-200",
    active ? "bg-card shadow-[inset_0_0_0_1.5px_var(--color-ink)]" : "bg-sunken/80 hover:bg-sunken",
  );

/** Chip que troca de página (abas): o ativo fica branco com contorno */
export function ChipLink({ href, emoji, active, children }: { href: string; emoji: string; active: boolean; children: ReactNode }) {
  return (
    <Link href={href} scroll={false} aria-current={active ? "page" : undefined} className={chipClass(active)}>
      <Emoji char={emoji} eager className="text-[19px]" />
      {children}
    </Link>
  );
}

/** A conversa: lista de falas */
export function Feed({ children }: { children: ReactNode }) {
  return <ol className="mt-5 grid gap-6 pb-8 sm:mt-8 sm:gap-7">{children}</ol>;
}

/** Uma fala: nome colorido em cima, avatar ao lado e o balão cinza. `wide` estica o balão (tabelas, listas) */
export function Msg({
  id,
  who,
  d = 0,
  wide,
  children,
}: {
  id?: string;
  who: Speaker;
  d?: number;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <li
      id={id}
      className="rise grid scroll-mt-32 grid-cols-[28px_minmax(0,1fr)] gap-x-2.5 sm:grid-cols-[34px_minmax(0,1fr)] sm:gap-x-3.5 lg:scroll-mt-24"
      style={{ "--d": d } as CSSProperties}
    >
      <p className="col-start-2 text-[12.5px] font-semibold" style={{ color: who.color }}>
        {who.name}
      </p>
      {/* balão largo: no celular o avatar sobe para o lado do nome e o balão usa a largura toda */}
      <span
        aria-hidden
        className={cn(
          "col-start-1 grid size-7 place-items-center self-start sm:row-start-2 sm:mt-0.5 sm:size-[34px]",
          wide ? "row-start-1 -mt-1.5" : "row-start-2 mt-0.5",
        )}
      >
        {who.emoji ? <Emoji char={who.emoji} eager className="text-[23px] sm:text-[28px]" /> : <Mascot sizes="34px" className="w-7 sm:w-[34px]" />}
      </span>
      <div
        className={cn(
          "row-start-2 mt-1 max-w-full rounded-[18px] bg-sunken py-3 text-[15px] leading-[1.5] text-ink",
          wide ? "col-span-2 col-start-1 w-full px-3.5 sm:col-span-1 sm:col-start-2 sm:px-4" : "col-start-2 w-fit px-4 sm:max-w-[620px]",
        )}
      >
        {children}
      </div>
    </li>
  );
}

/** Bloco claro dentro do balão (o "anexo" da fala) */
export function Attach({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("mt-3 rounded-[14px] bg-card px-3.5 py-3 text-[13.5px] sm:min-w-[320px]", className)}>{children}</div>;
}

/** Linha de demonstrativo: rótulo à esquerda, valor à direita */
export function Line({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-0.5">
      <span className={cn(strong ? "font-semibold text-ink" : "text-fg-2")}>
        {label}
        {hint && <span className="text-fg-3"> · {hint}</span>}
      </span>
      <span className={cn("shrink-0 tabular-nums text-ink", strong && "font-semibold")}>{value}</span>
    </div>
  );
}

export function Pills({ label, className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("mt-3 flex flex-wrap items-center gap-1.5", className)}>
      {label && <span className="mr-0.5 text-[12px] font-medium text-fg-2">{label}</span>}
      {children}
    </div>
  );
}

export const pillClass = (tone: "default" | "primary" | "active" = "default") =>
  cn(
    "inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full px-3 text-[12.5px] font-semibold transition-colors",
    tone === "primary" && "bg-ink text-on-ink hover:bg-ink/90",
    tone === "active" && "bg-card text-ink ring-[1.5px] ring-ink",
    tone === "default" && "bg-black/[.07] text-ink hover:bg-black/[.11]",
  );

/** Botãozinho dentro do balão, como o "Abrir" de um anexo */
export function Pill({
  href,
  children,
  primary,
  active,
  download,
}: {
  href: string;
  children: ReactNode;
  primary?: boolean;
  active?: boolean;
  /** link de arquivo (CSV): <a download>, sem navegação do Next */
  download?: boolean;
}) {
  const cls = pillClass(primary ? "primary" : active ? "active" : "default");
  if (download)
    return (
      <a href={href} download className={cls}>
        {children}
      </a>
    );
  return (
    <Link href={href} scroll={false} aria-current={active ? "page" : undefined} className={cls}>
      {children}
    </Link>
  );
}

/** A "caixa de mensagem": fixa embaixo no computador; no celular fica no fim, longe das abas */
export function Composer({ children, ...props }: React.ComponentProps<"form">) {
  return (
    <form
      {...props}
      className="z-20 flex h-14 items-center gap-2 rounded-full bg-card px-2 shadow-[0_10px_34px_-12px_rgb(30_28_24/.28),0_0_0_1px_rgb(30_28_24/.06)] lg:sticky lg:bottom-6 lg:mx-auto lg:w-full lg:max-w-[700px]"
    >
      {children}
    </form>
  );
}
