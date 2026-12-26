import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** A mesma ordem e as mesmas alturas da tela, para nada pular quando ela chega */
export default function HomeLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6" aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <div className="pt-3 md:pt-10">
        <Bone className="mt-1 h-[19px] w-[160px] rounded-md sm:h-9 sm:w-[300px]" />
        <Bone className="mt-2 h-[19px] w-[220px] rounded-md sm:h-9 sm:w-[420px]" />
        <Bone className="mt-[15px] h-11 w-full rounded-full md:hidden" />
      </div>
      <div className="mt-4 grid grid-cols-5 gap-2.5 sm:mt-6 sm:max-w-[560px] lg:hidden">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="grid justify-items-center gap-2">
            <Bone className="h-[52px] w-full rounded-[18px] sm:h-[76px] sm:rounded-[20px]" />
            <Bone className="h-3 w-3/4 rounded-[4px]" />
          </div>
        ))}
      </div>
      <div className="-mr-4 mt-4 flex gap-2.5 overflow-hidden sm:mr-0 sm:mt-7 sm:gap-4 md:mt-9">
        {[0, 1].map((i) => (
          <Bone key={i} className="h-[194px] w-[calc(100%-46px)] shrink-0 rounded-[24px] sm:rounded-[28px] sm:h-[300px] sm:w-[64%] lg:h-[320px] lg:w-[calc(50%-8px)]" />
        ))}
      </div>
      <Bone className="mt-10 h-[18px] w-36 rounded-md" />
      <div className="-mr-4 mt-3 flex gap-2.5 overflow-hidden sm:mr-0 sm:gap-3">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="grid shrink-0 justify-items-center gap-2">
            <Bone className="size-[72px] rounded-[18px] sm:rounded-[22px] sm:size-[116px]" />
            <Bone className="h-3 w-14 rounded-[4px]" />
          </div>
        ))}
      </div>
      <Bone className="mt-7 h-[18px] w-36 rounded-md" />
      <div className="mt-3 grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Bone key={i} className="h-[188px] w-full rounded-[22px] sm:h-[250px] sm:rounded-[26px]" />
        ))}
      </div>
    </div>
  );
}
