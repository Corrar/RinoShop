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
      {/* celular: a mesma ordem da tela (pergunta, atalhos e categorias), para nada pular */}
      <div className="sm:hidden">
        <div className="flex flex-col items-center pt-3.5">
          <Bone className="h-5 w-[min(330px,94%)] rounded-md" />
          <Bone className="mt-2.5 h-3.5 w-[min(290px,82%)] rounded-md" />
        </div>
        <div className="-mr-4 mt-3.5 flex gap-2 overflow-hidden pb-2">
          {[134, 134, 116].map((w, i) => (
            <Bone key={i} className="h-9 shrink-0 rounded-full" style={{ width: w }} />
          ))}
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Bone key={i} className={i < 2 ? "col-span-2 h-[68px] rounded-[16px]" : "h-[68px] rounded-[16px]"} />
          ))}
        </div>
        <div className="mt-2.5 h-1.5" />
      </div>
      <div className="hidden sm:block">
        {/* banners */}
        <div className="flex gap-3 overflow-hidden pt-1 md:pt-6">
          <Bone className="h-[196px] w-[64%] shrink-0 rounded-[12px] lg:h-[212px] lg:w-[calc(50%-6px)]" />
          <Bone className="h-[196px] w-[64%] shrink-0 rounded-[12px] lg:h-[212px] lg:w-[calc(50%-6px)]" />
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
      </div>
      {/* ofertas */}
      <div className="mt-6 sm:mt-8 md:mt-10">
        <SectionTitleSkeleton />
        <div className="flex gap-3 overflow-hidden">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="w-[124px] shrink-0 sm:w-[168px]">
              <Bone className="aspect-square w-full rounded-[12px] sm:rounded-[8px]" />
              <Bone className="mt-2 h-4 w-20 rounded-[4px]" />
              <Bone className="mt-1.5 h-3 w-full rounded-[4px]" />
            </div>
          ))}
        </div>
      </div>
      {/* lojas */}
      <div className="mt-6 sm:mt-8 md:mt-10">
        <SectionTitleSkeleton />
        <ChipsSkeleton />
        <div className="mt-1">
          <RowListSkeleton />
        </div>
      </div>
    </div>
  );
}
