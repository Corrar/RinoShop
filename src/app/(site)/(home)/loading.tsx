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
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6" aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      {/* banners */}
      <div className="flex gap-3 overflow-hidden pt-1 md:pt-6">
        <Bone className="h-[172px] w-[88%] shrink-0 rounded-[12px] sm:h-[196px] sm:w-[64%] lg:h-[212px] lg:w-[calc(50%-6px)]" />
        <Bone className="h-[172px] w-[88%] shrink-0 rounded-[12px] sm:h-[196px] sm:w-[64%] lg:h-[212px] lg:w-[calc(50%-6px)]" />
      </div>
      {/* faixas */}
      <div className="mt-4 flex gap-2 overflow-hidden">
        {[210, 190, 170].map((w) => (
          <Bone key={w} className="h-10 shrink-0 rounded-full" style={{ width: w }} />
        ))}
      </div>
      <div className="mt-5 md:mt-8">
        <CategoryRailSkeleton />
      </div>
      {/* ofertas */}
      <div className="mt-8 md:mt-10">
        <SectionTitleSkeleton />
        <div className="flex gap-3 overflow-hidden">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="w-[150px] shrink-0 sm:w-[168px]">
              <Bone className="aspect-square w-full rounded-[8px]" />
              <Bone className="mt-2 h-4 w-20 rounded-[4px]" />
              <Bone className="mt-1.5 h-3 w-full rounded-[4px]" />
            </div>
          ))}
        </div>
      </div>
      {/* lojas */}
      <div className="mt-8 md:mt-10">
        <SectionTitleSkeleton />
        <ChipsSkeleton />
        <div className="mt-1">
          <RowListSkeleton />
        </div>
      </div>
    </div>
  );
}
