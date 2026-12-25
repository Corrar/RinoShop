import { Bone, ChipsSkeleton, RowListSkeleton, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function SearchLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-10 sm:px-6" aria-busy="true" aria-label="Buscando">
      <SkeletonStyles />
      <div className="hidden pt-8 md:block">
        <Bone className="h-8 w-72 rounded-[6px]" />
        <Bone className="mt-2 h-3.5 w-48 rounded-[4px]" />
      </div>
      {/* abas Lojas | Itens */}
      <div className="-mx-4 flex border-b border-line sm:-mx-6 md:mt-3 lg:mx-0 lg:w-[420px]">
        <div className="grid h-11 flex-1 sm:h-12 place-items-center">
          <Bone className="h-4 w-14 rounded-[4px]" />
        </div>
        <div className="grid h-11 flex-1 sm:h-12 place-items-center">
          <Bone className="h-4 w-12 rounded-[4px]" />
        </div>
      </div>
      <ChipsSkeleton />
      <div className="mt-1">
        <RowListSkeleton count={6} />
      </div>
    </div>
  );
}
