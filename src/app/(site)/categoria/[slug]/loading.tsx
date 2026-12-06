import { Bone, ChipsSkeleton, RowListSkeleton, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function CategoryLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6" aria-busy="true" aria-label="Carregando categoria">
      <SkeletonStyles />
      {/* topo: voltar + busca (celular) / título (desktop) */}
      <div className="flex items-center gap-2 pt-2 md:hidden">
        <Bone className="size-8 shrink-0 rounded-full" />
        <Bone className="h-12 flex-1 rounded-[10px]" />
      </div>
      <div className="hidden pt-8 md:block">
        <Bone className="h-3.5 w-32 rounded-[4px]" />
        <Bone className="mt-2 h-8 w-56 rounded-[6px]" />
      </div>
      {/* categorias */}
      <div className="mt-3 flex gap-2 overflow-hidden md:mt-5">
        {[120, 104, 132, 96, 118, 110].map((w, i) => (
          <Bone key={i} className="h-11 shrink-0 rounded-[10px]" style={{ width: w }} />
        ))}
      </div>
      {/* banners */}
      <div className="mt-4 flex gap-3 overflow-hidden md:mt-6">
        <Bone className="h-[172px] w-[88%] shrink-0 rounded-[12px] sm:h-[196px] sm:w-[64%] lg:w-[calc(50%-6px)]" />
        <Bone className="h-[172px] w-[88%] shrink-0 rounded-[12px] sm:h-[196px] sm:w-[64%] lg:w-[calc(50%-6px)]" />
      </div>
      <Bone className="mt-4 h-11 w-full rounded-full sm:w-72" />
      <div className="mt-7 md:mt-10">
        <Bone className="h-6 w-44 rounded-[6px]" />
        <ChipsSkeleton />
        <div className="mt-1">
          <RowListSkeleton />
        </div>
      </div>
    </div>
  );
}
