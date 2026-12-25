import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/* Esqueletos com brilho ("shimmer") nos tokens do tema; respeita movimento reduzido. */

const CSS = `
@keyframes rs-shimmer { 0% { background-position: 120% 0 } 100% { background-position: -120% 0 } }
@keyframes rs-skel-in { from { opacity: 0 } }
/* só aparece se a página demorar: navegação rápida não pisca o esqueleto */
.rs-skel {
  background-color: var(--color-sunken);
  background-image: linear-gradient(100deg, transparent 30%, rgb(255 255 255 / .75) 50%, transparent 70%);
  background-size: 220% 100%;
  animation: rs-skel-in 200ms ease-out 300ms both, rs-shimmer 1.35s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) { .rs-skel { animation: rs-skel-in 1ms linear 300ms both } }
`;

export function SkeletonStyles() {
  return (
    <style href="rs-skeleton" precedence="default">
      {CSS}
    </style>
  );
}

export function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  // o canto padrão só entra se a peça não trouxer o seu: as duas classes juntas deixavam
  // círculos (rounded-full) quadrados, porque a ordem no CSS fazia o rounded-xl vencer
  const ownRadius = /(^|\s)rounded(-|\[|\s|$)/.test(className ?? "");
  return <div aria-hidden className={cn("rs-skel", !ownRadius && "rounded-xl", className)} style={style} />;
}

/** Linha de loja (logo + 3 linhas de texto) */
export function RowSkeleton() {
  return (
    <div className="flex items-center gap-3 py-2 sm:gap-4 sm:py-3">
      <Bone className="size-[52px] shrink-0 rounded-full sm:size-16" />
      <div className="grid flex-1 gap-1.5 sm:gap-2">
        <Bone className="h-4 w-[58%] rounded-md" />
        <Bone className="h-3 w-[72%] rounded-md" />
        <Bone className="h-3 w-[44%] rounded-md" />
      </div>
    </div>
  );
}

export function RowListSkeleton({ count = 9 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-x-10 gap-y-0.5 sm:gap-y-2 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <RowSkeleton key={i} />
      ))}
    </div>
  );
}

export function ChipsSkeleton({ count = 6 }: { count?: number }) {
  const widths = ["w-[104px]", "w-[128px]", "w-[118px]", "w-[108px]", "w-[92px]", "w-[112px]", "w-[96px]"];
  return (
    <div className="flex gap-2 overflow-hidden py-2 sm:py-3">
      {Array.from({ length: count }, (_, i) => (
        <Bone key={i} className={cn("h-9 shrink-0 rounded-full", widths[i % widths.length])} />
      ))}
    </div>
  );
}

export function CategoryRailSkeleton({ count = 10 }: { count?: number }) {
  return (
    <div className="grid grid-cols-5 gap-x-2 gap-y-3 sm:grid-cols-[repeat(auto-fill,minmax(84px,1fr))]">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col items-center gap-1.5">
          <Bone className="aspect-square w-full max-w-[54px] rounded-[12px] sm:max-w-[64px]" />
          <Bone className="h-2.5 w-12 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function SectionTitleSkeleton() {
  return <Bone className="mb-2.5 h-5 w-40 rounded-md sm:mb-3 sm:w-44" />;
}
