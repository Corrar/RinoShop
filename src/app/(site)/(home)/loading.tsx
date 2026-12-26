import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** A mesma ordem e as mesmas alturas da tela, para nada pular quando ela chega */
export default function HomeLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6" aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <div className="pt-3 md:pt-10">
        <Bone className="mt-1 h-[22px] w-[190px] rounded-md sm:h-9 sm:w-[300px]" />
        <Bone className="mt-2 h-[22px] w-[260px] rounded-md sm:h-9 sm:w-[420px]" />
        <Bone className="mt-[18px] h-[46px] w-full rounded-full md:hidden" />
      </div>
      <div className="mt-4 grid grid-cols-5 gap-2.5 sm:mt-6 sm:max-w-[560px] lg:hidden">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="grid justify-items-center gap-2">
            <Bone className="h-[60px] w-full rounded-[20px] sm:h-[76px]" />
            <Bone className="h-3 w-3/4 rounded-[4px]" />
          </div>
        ))}
      </div>
      <div className="-mr-4 mt-[18px] flex gap-2.5 overflow-hidden sm:mr-0 sm:mt-7 sm:gap-4 md:mt-9">
        {[0, 1].map((i) => (
          <Bone key={i} className="h-[248px] w-[calc(100%-46px)] shrink-0 rounded-[28px] sm:h-[300px] sm:w-[64%] lg:h-[320px] lg:w-[calc(50%-8px)]" />
        ))}
      </div>
      <Bone className="mt-11 h-5 w-44 rounded-md" />
      <div className="-mr-4 mt-3 flex gap-3 overflow-hidden sm:mr-0">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="grid shrink-0 justify-items-center gap-2">
            <Bone className="size-[88px] rounded-[22px] sm:size-[116px]" />
            <Bone className="h-3 w-14 rounded-[4px]" />
          </div>
        ))}
      </div>
      <Bone className="mt-8 h-5 w-44 rounded-md" />
      <div className="mt-3 grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Bone key={i} className="h-[230px] w-full rounded-[26px]" />
        ))}
      </div>
    </div>
  );
}
