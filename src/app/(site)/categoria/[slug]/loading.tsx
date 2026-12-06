import { Bone, ChipsSkeleton, RowListSkeleton, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function CategoryLoading() {
  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8" aria-busy="true" aria-label="Carregando categoria">
      <SkeletonStyles />
      <Bone className="mt-4 h-[188px] w-full rounded-[28px] sm:mt-6 sm:h-[268px] sm:rounded-[34px]" />
      <ChipsSkeleton count={7} />
      <div className="border-b-[.5px] border-line">
        <ChipsSkeleton />
      </div>
      <div className="mt-3">
        <RowListSkeleton />
      </div>
    </div>
  );
}
