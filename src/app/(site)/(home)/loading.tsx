import {
  Bone,
  CategoryRailSkeleton,
  ChipsSkeleton,
  RowListSkeleton,
  SectionTitleSkeleton,
  SkeletonStyles,
} from "@/components/site/discovery/skeleton";

export default function HomeLoading() {
  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8" aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <div className="pt-5 sm:pt-8">
        <Bone className="h-3.5 w-24 rounded-md" />
        <Bone className="mt-2.5 h-7 w-[80%] max-w-[560px] rounded-lg sm:h-10" />
        <div className="mt-3.5 flex gap-1.5 overflow-hidden">
          {[124, 132, 120].map((w) => (
            <Bone key={w} className="h-8 shrink-0 rounded-full" style={{ width: w }} />
          ))}
        </div>
      </div>
      <div className="mt-5 sm:mt-8">
        <CategoryRailSkeleton />
      </div>
      <div className="mt-6 flex gap-4 overflow-hidden sm:mt-9">
        <Bone className="h-[192px] w-[89%] shrink-0 rounded-[26px] sm:h-[232px] sm:w-[72%] lg:h-[260px] lg:w-[calc(50%-8px)]" />
        <Bone className="h-[192px] w-[89%] shrink-0 rounded-[26px] sm:h-[232px] sm:w-[72%] lg:h-[260px] lg:w-[calc(50%-8px)]" />
      </div>
      <div className="mt-9 sm:mt-12">
        <SectionTitleSkeleton />
        <div className="flex gap-3 overflow-hidden">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="w-[144px] shrink-0 sm:w-[164px]">
              <Bone className="aspect-square w-full rounded-[22px]" />
              <Bone className="mt-2 h-3.5 w-20 rounded-md" />
              <Bone className="mt-1.5 h-3 w-full rounded-md" />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-10 sm:mt-14">
        <SectionTitleSkeleton />
        <ChipsSkeleton />
        <div className="mt-3">
          <RowListSkeleton />
        </div>
      </div>
    </div>
  );
}
