import Link from "next/link";
import { cn } from "@/lib/utils";
import { APP_BETA } from "@/lib/constants";
import { currentSeason } from "@/lib/season";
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

/**
 * Logotipo "vitraa" em vetor; a cor vem de `currentColor`. Sem className: 24px, vermelho da marca.
 * No Natal (lib/season) ganha o gorro no "v" e neve no topo das letras: uma camada de imagem
 * tirada da arte de Natal, alinhada às letras do vetor (que seguem na cor de sempre). O desenho
 * ganha espaço à esquerda para o gorro; a neve passa um pouco do topo (`overflow-visible`). `plain`: sem enfeite.
 */
const NATAL_VIEWBOX = "-29.17 0 402.17 95.3";
export function Wordmark({ className, title, plain = false }: { className?: string; title?: string; plain?: boolean }) {
  const natal = !plain && currentSeason() === "natal";
  return (
    <svg
      // no Natal o desenho cresce à esquerda para o gorro caber (as letras ficam do mesmo tamanho)
      viewBox={natal ? NATAL_VIEWBOX : WORDMARK_VIEWBOX}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      className={cn("w-auto shrink-0", natal && "overflow-visible", className ?? "h-6 text-brand")}
    >
      <path d={WORDMARK_PATH} fill="currentColor" fillRule="evenodd" />
      {natal && <image href="/brand/vitraa-natal.webp" x="-29.17" y="-6.87" width="404.09" height="104.09" preserveAspectRatio="none" />}
    </svg>
  );
}

/** Etiqueta "Beta" ao lado da marca (só visual: fica dentro do link do logo) */
export const betaPill =
  "inline-flex h-[17px] shrink-0 items-center rounded-full bg-ink px-[7px] text-[9.5px] font-bold uppercase leading-none tracking-[.09em] text-white";

/**
 * Logotipo com link para o início. `compact`: versão discreta das barras laterais
 * (menor e na cor tinta), para a marca não competir com o menu.
 */
export function Logo({ href = "/", className, suffix, compact = false }: { href?: string; className?: string; suffix?: string; compact?: boolean }) {
  return (
    <Link href={href} className={cn("inline-flex items-end gap-2", className)} aria-label={APP_BETA ? "Vitraa (versão beta) — início" : "Vitraa — início"}>
      <Wordmark className={compact ? "h-[19px] text-ink" : "h-[25px] text-brand"} />
      {suffix && <span className="pb-px text-[11px] font-semibold leading-none text-fg-2">{suffix}</span>}
      {APP_BETA && <span className={cn(betaPill, "mb-px")}>Beta</span>}
    </Link>
  );
}
