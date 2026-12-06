import { Bone, ChipsSkeleton, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function CouponsLoading() {
  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8" aria-busy="true" aria-label="Carregando cupons">
      <SkeletonStyles />
      <Bone className="mt-4 h-[210px] w-full rounded-[28px] sm:mt-6 sm:h-[280px] sm:rounded-[34px]" />
      <ChipsSkeleton count={7} />
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Bone key={i} className="h-[236px] rounded-[24px]" />
        ))}
      </div>
    </div>
  );
}
