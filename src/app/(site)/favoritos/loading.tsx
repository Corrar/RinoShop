import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** Esqueleto de Favoritos: troca de aba na hora, sem esperar o servidor */
export default function FavoritesLoading() {
  return (
    <div
      className="mx-auto max-w-[1040px] px-4 pb-[calc(84px+env(safe-area-inset-bottom))] sm:px-6 md:pb-12"
      aria-busy="true"
      aria-label="Carregando favoritos"
    >
      <SkeletonStyles />
      <div className="pt-3 sm:pt-5 md:pt-10">
        <Bone className="h-[27px] w-32 rounded-[8px] sm:h-8 sm:w-40 sm:rounded-[10px] md:h-10" />
        <Bone className="mt-1.5 h-3.5 w-52 sm:mt-3 sm:h-4 sm:w-56 rounded-[6px]" />
      </div>
      <div className="mt-4 flex gap-2 overflow-hidden rounded-[20px] bg-card px-3.5 py-3 sm:mt-6 sm:gap-3 sm:rounded-[26px] sm:p-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="grid w-[62px] shrink-0 justify-items-center gap-1.5 sm:w-[68px] sm:gap-2">
            <Bone className="size-[52px] rounded-full sm:size-[62px]" />
            <Bone className="h-3 w-12 rounded-[5px]" />
          </div>
        ))}
      </div>
      <div className="mt-5 flex gap-2 sm:mt-6">
        {[70, 86, 110].map((w, i) => (
          <Bone key={i} className="h-9 rounded-full" style={{ width: w }} />
        ))}
      </div>
      <div className="mt-3 grid gap-2 sm:mt-4 sm:gap-3">
        {[0, 1, 2, 3].map((i) => (
          <Bone key={i} className="h-[72px] rounded-[20px] sm:h-[84px]" />
        ))}
      </div>
    </div>
  );
}
