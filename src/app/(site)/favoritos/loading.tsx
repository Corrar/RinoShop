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
      <div className="pt-5 md:pt-10">
        <Bone className="h-8 w-40 rounded-[10px] md:h-10" />
        <Bone className="mt-3 h-4 w-56 rounded-[6px]" />
      </div>
      <div className="mt-6 flex gap-3 overflow-hidden rounded-[26px] bg-card p-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="grid w-[68px] shrink-0 justify-items-center gap-2">
            <Bone className="size-[62px] rounded-full" />
            <Bone className="h-3 w-12 rounded-[5px]" />
          </div>
        ))}
      </div>
      <div className="mt-6 flex gap-2">
        {[70, 86, 110].map((w, i) => (
          <Bone key={i} className="h-9 rounded-full" style={{ width: w }} />
        ))}
      </div>
      <div className="mt-4 grid gap-3">
        {[0, 1, 2, 3].map((i) => (
          <Bone key={i} className="h-[84px] rounded-[20px]" />
        ))}
      </div>
    </div>
  );
}
