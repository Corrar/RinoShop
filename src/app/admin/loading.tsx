import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function Loading() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:gap-6" aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <div className="flex h-11 items-center gap-3 pl-1">
        <Bone className="size-9 rounded-full lg:size-11" />
        <div className="grid flex-1 gap-2">
          <Bone className="h-6 w-44 rounded-[8px]" />
          <Bone className="h-3 w-36 rounded-[6px]" />
        </div>
        <Bone className="h-11 w-[84px] rounded-full" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start lg:gap-5">
        <div className="grid gap-3.5 lg:gap-5">
          <Bone className="h-[230px] rounded-[28px]" />
          <Bone className="h-[300px] rounded-[28px]" />
        </div>
        <div className="grid gap-3.5 lg:gap-5">
          <Bone className="h-[240px] rounded-[28px]" />
          <Bone className="h-[68px] rounded-[28px]" />
        </div>
      </div>
    </div>
  );
}
