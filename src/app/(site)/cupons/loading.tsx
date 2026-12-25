import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function CouponsLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6" aria-busy="true" aria-label="Carregando cupons">
      <SkeletonStyles />
      <div className="flex flex-col items-center pt-3 sm:pt-5 md:pt-10 lg:pt-12">
        <div className="hidden gap-4 sm:flex">
          {[0, 1, 2, 3].map((i) => (
            <Bone key={i} className="size-12 rounded-full md:size-16" />
          ))}
        </div>
        <Bone className="h-6 w-[min(560px,90%)] rounded-[8px] sm:mt-5 sm:h-9 sm:rounded-[12px] md:h-12" />
        <Bone className="mt-2 hidden h-9 w-[min(380px,70%)] rounded-[12px] sm:block md:h-12" />
        <Bone className="mt-2 h-4 w-64 rounded-[6px] sm:mt-4" />
        <div className="mt-3 flex gap-2 sm:mt-6">
          {[86, 120, 118, 96].map((w, i) => (
            <Bone key={i} className="h-9 rounded-full sm:h-10" style={{ width: w }} />
          ))}
        </div>
      </div>
      <div className="mt-5 grid gap-3 sm:mt-6 md:mt-10 lg:grid-cols-[1.55fr_1fr]">
        <Bone className="h-[232px] rounded-[22px] sm:h-[300px] sm:rounded-[30px]" />
        <Bone className="h-[232px] rounded-[22px] sm:h-[300px] sm:rounded-[30px]" />
      </div>
      <div className="mt-6 grid gap-2.5 sm:mt-10 sm:gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Bone key={i} className="h-[190px] rounded-[20px] sm:h-[230px] sm:rounded-[26px]" />
        ))}
      </div>
    </div>
  );
}
