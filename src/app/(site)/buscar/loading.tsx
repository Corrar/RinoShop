import { Bone, ChipsSkeleton, RowListSkeleton, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function SearchLoading() {
  return (
    <div className="mx-auto max-w-[1240px] px-4 pb-10 sm:px-6 lg:px-8" aria-busy="true" aria-label="Buscando">
      <SkeletonStyles />
      <div className="pt-5 sm:pt-8">
        <Bone className="h-3.5 w-28 rounded-md" />
        <Bone className="mt-2 h-8 w-52 rounded-lg sm:h-10 sm:w-72" />
        <Bone className="mt-2.5 h-3 w-40 rounded-md" />
      </div>
      <div className="mt-4 border-b-[.5px] border-line">
        <div className="flex gap-5 pb-3 pt-2">
          <Bone className="h-5 w-16 rounded-md" />
          <Bone className="h-5 w-24 rounded-md" />
        </div>
      </div>
      <ChipsSkeleton />
      <div className="mt-3">
        <RowListSkeleton count={6} />
      </div>
    </div>
  );
}
