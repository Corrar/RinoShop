import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/* Esqueletos com brilho ("shimmer") nos tokens do tema; respeita movimento reduzido. */

const CSS = `
@keyframes rs-shimmer { 0% { background-position: 120% 0 } 100% { background-position: -120% 0 } }
.rs-skel {
  background-color: var(--color-sunken);
  background-image: linear-gradient(100deg, transparent 30%, rgb(245 245 245 / .07) 50%, transparent 70%);
  background-size: 220% 100%;
  animation: rs-shimmer 1.35s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) { .rs-skel { animation: none } }
`;

export function SkeletonStyles() {
  return (
    <style href="rs-skeleton" precedence="default">
      {CSS}
    </style>
  );
}

export function Bone({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden className={cn("rs-skel rounded-xl", className)} style={style} />;
}

/** Linha de loja (logo + 3 linhas de texto) */
export function RowSkeleton() {
  return (
    <div className="flex items-center gap-3.5 p-2.5 sm:p-3">
      <Bone className="size-16 shrink-0 rounded-[20px]" />
      <div className="grid flex-1 gap-2">
        <Bone className="h-4 w-[58%] rounded-md" />
        <Bone className="h-3 w-[72%] rounded-md" />
        <Bone className="h-3 w-[44%] rounded-md" />
      </div>
    </div>
  );
}

export function RowListSkeleton({ count = 9 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-1 md:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <RowSkeleton key={i} />
      ))}
    </div>
  );
}

export function ChipsSkeleton({ count = 6 }: { count?: number }) {
  const widths = ["w-[104px]", "w-[128px]", "w-[118px]", "w-[108px]", "w-[92px]", "w-[112px]", "w-[96px]"];
  return (
    <div className="flex gap-1.5 overflow-hidden py-2.5">
      {Array.from({ length: count }, (_, i) => (
        <Bone key={i} className={cn("h-9 shrink-0 rounded-full", widths[i % widths.length])} />
      ))}
    </div>
  );
}

export function CategoryRailSkeleton({ count = 9 }: { count?: number }) {
  return (
    <div className="flex gap-1 overflow-hidden lg:grid lg:grid-cols-9 lg:gap-2">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex w-[78px] shrink-0 flex-col items-center gap-2 p-1 lg:w-auto">
          <Bone className="size-16 rounded-[22px] lg:aspect-[4/3] lg:size-auto lg:w-full lg:rounded-[24px]" />
          <Bone className="h-2.5 w-12 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function SectionTitleSkeleton() {
  return <Bone className="mb-4 h-6 w-44 rounded-lg" />;
}
