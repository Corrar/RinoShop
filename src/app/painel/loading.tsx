import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function Loading() {
  return (
    <div className="grid gap-5" aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <div className="flex items-center gap-3">
        <Bone className="size-12 rounded-full" />
        <div className="grid gap-2">
          <Bone className="h-3 w-24 rounded-[6px]" />
          <Bone className="h-7 w-56 rounded-[8px]" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Bone key={i} className="h-[84px] rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Bone key={i} className="h-[150px] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
