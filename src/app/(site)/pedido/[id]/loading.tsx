import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** Esqueleto do acompanhamento do pedido */
export default function OrderLoading() {
  return (
    <div className="mx-auto max-w-[720px] px-4 pb-10 pt-4 sm:px-6 md:pt-8" aria-busy="true" aria-label="Carregando pedido">
      <SkeletonStyles />
      <div className="flex items-center gap-3">
        <Bone className="size-11 sm:size-12 shrink-0 rounded-full" />
        <div className="grid flex-1 gap-2">
          <Bone className="h-5 w-40 rounded-[8px]" />
          <Bone className="h-4 w-28 rounded-[6px]" />
        </div>
      </div>
      <Bone className="mt-4 h-[180px] rounded-[20px] sm:mt-6 sm:rounded-[26px]" />
      <div className="mt-4 grid gap-2">
        {[0, 1, 2].map((i) => (
          <Bone key={i} className="h-14 rounded-[16px]" />
        ))}
      </div>
      <Bone className="mt-4 h-[120px] rounded-[20px] sm:rounded-[22px]" />
    </div>
  );
}
