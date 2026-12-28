import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function Loading() {
  return (
    <div className="grid gap-4 pt-1" aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <Bone className="h-8 w-40 rounded-[10px]" />
      <Bone className="h-[148px] rounded-[24px]" />
      <Bone className="h-[148px] rounded-[24px]" />
    </div>
  );
}
