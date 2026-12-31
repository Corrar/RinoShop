import { COVER_H } from "@/components/site/home/cover-size";
import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** A mesma ordem e as mesmas alturas da tela, para nada pular quando ela chega */
export default function HomeLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6" aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <div className="hidden pt-10 md:block">
        <Bone className="h-9 w-[300px] rounded-md" />
        <Bone className="mt-2 h-9 w-[420px] rounded-md" />
      </div>
      {/* a foto do topo: no celular, de ponta a ponta e por trás do cabeçalho */}
      <div data-cover className="-mx-4 flex gap-4 overflow-hidden max-md:mt-[calc(-48px-env(safe-area-inset-top))] sm:-mx-6 md:mx-0 md:mt-7">
        <Bone className={`${COVER_H} w-full shrink-0 md:h-[320px] md:w-[64%] md:rounded-[28px] lg:w-[calc(50%-8px)]`} />
        <Bone className="hidden h-[320px] w-[64%] shrink-0 rounded-[28px] md:block lg:w-[calc(50%-8px)]" />
      </div>
      <div className="relative max-md:-mx-4 max-md:-mt-7 max-md:rounded-t-[30px] max-md:bg-bg max-md:px-4 max-md:pt-4 sm:max-md:-mx-6 sm:max-md:px-6">
        <Bone className="h-11 w-full rounded-full md:hidden" />
        <div className="mt-4 flex gap-3 overflow-hidden sm:mt-6 lg:hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="grid w-16 shrink-0 justify-items-center gap-2 sm:w-24">
              <Bone className="size-[62px] rounded-full sm:size-[80px]" />
              <Bone className="h-3 w-3/4 rounded-[4px]" />
            </div>
          ))}
        </div>
        <Bone className="mt-4 h-[72px] w-full rounded-[26px] sm:mt-6 sm:max-w-[460px] md:mt-7" />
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
