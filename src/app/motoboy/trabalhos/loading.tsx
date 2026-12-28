import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function RiderJobsLoading() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <Bone className="h-7 w-36 rounded-[10px]" />
      <Bone className="h-[190px] rounded-[20px]" />
      <Bone className="h-[110px] rounded-[20px]" />
      <Bone className="h-[140px] rounded-[20px]" />
    </div>
  );
}
