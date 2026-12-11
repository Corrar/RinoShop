import Link from "next/link";
import { cn } from "@/lib/utils";
import { Mascot } from "./mascot";

/**
 * Marca PedeRino estática (página offline): o mascote. PNG pequeno (2x para ~56px) servido de /icons,
 * que o service worker já guarda — funciona offline, sem passar pelo otimizador.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icons/logo-mark.png"
      width={112}
      height={111}
      alt=""
      aria-hidden
      draggable={false}
      decoding="async"
      className={cn("shrink-0 select-none object-contain", className ?? "size-7")}
    />
  );
}

export function Logo({ href = "/", className, suffix }: { href?: string; className?: string; suffix?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2", className)} aria-label="PedeRino — início">
      <Mascot calm sizes="40px" className="-my-1 w-[33px] shrink-0" />
      <span className="text-[20px] font-bold leading-none tracking-[-0.035em] text-ink">
        pederino
        {suffix && <span className="ml-1.5 text-[11px] font-semibold not-italic tracking-normal text-fg-2">{suffix}</span>}
      </span>
    </Link>
  );
}
