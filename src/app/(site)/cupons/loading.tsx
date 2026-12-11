import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function CouponsLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6" aria-busy="true" aria-label="Carregando cupons">
      <SkeletonStyles />
      <div className="flex flex-col items-center pt-5 md:pt-10 lg:pt-12">
        <div className="flex gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Bone key={i} className="size-12 rounded-full md:size-16" />
          ))}
        </div>
        <Bone className="mt-5 h-9 w-[min(560px,90%)] rounded-[12px] md:h-12" />
        <Bone className="mt-2 h-9 w-[min(380px,70%)] rounded-[12px] md:h-12" />
        <Bone className="mt-4 h-4 w-64 rounded-[6px]" />
        <div className="mt-6 flex gap-2">
          {[86, 120, 118, 96].map((w, i) => (
            <Bone key={i} className="h-10 rounded-full" style={{ width: w }} />
          ))}
        </div>
      </div>
      <div className="mt-6 grid gap-3 md:mt-10 lg:grid-cols-[1.55fr_1fr]">
        <Bone className="h-[300px] rounded-[30px]" />
        <Bone className="h-[300px] rounded-[30px]" />
      </div>
      <div className="mt-10 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Bone key={i} className="h-[230px] rounded-[26px]" />
        ))}
      </div>
    </div>
  );
}
