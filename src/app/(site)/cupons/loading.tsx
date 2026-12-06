import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function CouponsLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6" aria-busy="true" aria-label="Carregando cupons">
      <SkeletonStyles />
      <Bone className="mt-3 h-[132px] w-full rounded-[16px] sm:h-[168px] md:mt-8" />
      <Bone className="mt-3 h-[84px] w-full rounded-[12px] sm:h-[70px]" />
      <Bone className="mt-7 h-6 w-48 rounded-[6px]" />
      <div className="mt-3 flex gap-2 overflow-hidden py-2.5">
        {[80, 120, 104, 132, 96, 118].map((w, i) => (
          <Bone key={i} className="h-11 shrink-0 rounded-[10px]" style={{ width: w }} />
        ))}
      </div>
      <div className="mt-2 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Bone key={i} className="h-[150px] rounded-[12px]" />
        ))}
      </div>
    </div>
  );
}
