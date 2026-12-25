import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** Sem isto o toque em "Perfil" esperava o servidor responder antes de trocar de aba */
export default function ProfileLoading() {
  return (
    <div
      className="mx-auto max-w-[1040px] px-4 pb-[calc(84px+env(safe-area-inset-bottom))] sm:px-6 md:pb-12"
      aria-busy="true"
      aria-label="Carregando perfil"
    >
      <SkeletonStyles />
      <div className="md:grid md:grid-cols-[210px_minmax(0,1fr)] md:gap-10 lg:gap-14">
        <div className="hidden pt-10 md:grid md:content-start md:gap-2">
          <Bone className="mb-3 h-7 w-24 rounded-[8px]" />
          {[0, 1, 2, 3].map((i) => (
            <Bone key={i} className="h-10 rounded-[12px]" />
          ))}
        </div>
        <div className="min-w-0">
          <div className="pt-5 md:hidden">
            <Bone className="h-7 sm:h-8 w-28 rounded-[10px]" />
            <Bone className="mt-3 h-10 rounded-full" />
          </div>
          <div className="mt-4 sm:mt-6 flex items-center gap-3 sm:gap-4 md:mt-10">
            <Bone className="size-14 sm:size-16 shrink-0 rounded-full" />
            <div className="grid flex-1 gap-2">
              <Bone className="h-6 w-44 rounded-[8px]" />
              <Bone className="h-4 w-32 rounded-[6px]" />
            </div>
          </div>
          <div className="mt-4 sm:mt-6 grid grid-cols-3 gap-3">
            {[0, 1, 2].map((i) => (
              <Bone key={i} className="h-[64px] sm:h-[76px] rounded-[20px]" />
            ))}
          </div>
          <div className="mt-4 sm:mt-6 grid gap-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Bone key={i} className="h-14 rounded-[16px]" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
