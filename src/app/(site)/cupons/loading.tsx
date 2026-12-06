import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function CouponsLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6" aria-busy="true" aria-label="Carregando cupons">
      <SkeletonStyles />
      <div className="pt-4 md:pt-8">
        <Bone className="h-7 w-32 rounded-[6px]" />
        <Bone className="mt-2 h-4 w-64 rounded-[4px]" />
      </div>
      <Bone className="mt-4 h-12 w-full rounded-[8px]" />
      <div className="mt-3 flex gap-2 overflow-hidden py-2.5">
        {[80, 120, 104, 132, 96, 118].map((w, i) => (
          <Bone key={i} className="h-11 shrink-0 rounded-[10px]" style={{ width: w }} />
        ))}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Bone key={i} className="h-[222px] rounded-[8px]" />
        ))}
      </div>
    </div>
  );
}
