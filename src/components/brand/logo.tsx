import Link from "next/link";
import { cn } from "@/lib/utils";
import { WORDMARK_PATH, WORDMARK_VIEWBOX } from "./wordmark-path";

/**
 * Marca curta (página offline e lugares pequenos): a etiqueta do pingo do i, em PNG 2x
 * servido de /icons, que o service worker já guarda — funciona offline.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icons/logo-mark.png"
      width={112}
      height={112}
      alt=""
      aria-hidden
      draggable={false}
      decoding="async"
      className={cn("shrink-0 select-none object-contain", className ?? "size-7")}
    />
  );
}

/** Logotipo "vitraa" em vetor; a cor vem de `currentColor` (padrão: vermelho da marca) */
export function Wordmark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox={WORDMARK_VIEWBOX}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      className={cn("h-6 w-auto shrink-0 text-brand", className)}
    >
      <path d={WORDMARK_PATH} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

export function Logo({ href = "/", className, suffix }: { href?: string; className?: string; suffix?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-end gap-2", className)} aria-label="Vitraa — início">
      <Wordmark className="h-[25px]" />
      {suffix && <span className="pb-px text-[11px] font-semibold leading-none text-fg-2">{suffix}</span>}
    </Link>
  );
}
