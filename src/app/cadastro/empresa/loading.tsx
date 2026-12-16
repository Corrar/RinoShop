import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** Esqueleto do cadastro de empresa (mesmo topo e coluna da primeira pergunta) */
export default function BusinessSignupLoading() {
  return (
    <div className="min-h-dvh bg-card" aria-busy="true" aria-label="Carregando cadastro">
      <SkeletonStyles />
      <div className="mx-auto flex h-14 w-full max-w-[1040px] items-center justify-between px-2 sm:h-16 sm:px-5">
        <Bone className="size-11 rounded-full" />
        <Bone className="h-7 w-32 rounded-[8px]" />
        <Bone className="size-11 rounded-full" />
      </div>
      <div className="h-1 w-full bg-sunken" />
      <div className="mx-auto grid w-full max-w-[1040px] px-5 pt-7 sm:px-8 sm:pt-12">
        <div className="grid w-full max-w-[480px] gap-5 max-lg:mx-auto">
          <Bone className="h-4 w-28 rounded-full" />
          <Bone className="h-16 w-4/5 rounded-[12px]" />
          <Bone className="h-14 rounded-[16px]" />
        </div>
      </div>
    </div>
  );
}
