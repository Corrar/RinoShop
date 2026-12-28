import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** Primeira carga: o desenho do Dia, do mesmo tamanho */
export default function Loading() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <div className="flex items-center gap-2 lg:gap-3">
        <Bone className="mr-auto h-9 w-36 rounded-[10px] max-lg:hidden" />
        <Bone className="h-12 flex-1 rounded-full lg:w-[380px] lg:flex-none" />
        <Bone className="h-11 w-11 rounded-full min-[390px]:w-[86px]" />
      </div>
      <Bone className="h-[max(560px,calc(100dvh-240px))] rounded-[28px]" />
    </div>
  );
}
