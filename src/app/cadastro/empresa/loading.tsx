import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** Esqueleto do cadastro de empresa (mesmo topo e moldura da página) */
export default function BusinessSignupLoading() {
  return (
    <div className="min-h-dvh bg-bg" aria-busy="true" aria-label="Carregando cadastro">
      <SkeletonStyles />
      <div className="border-b border-line">
        <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between px-4 sm:px-6">
          <Bone className="h-7 w-32 rounded-[8px]" />
          <Bone className="h-9 w-32 rounded-full" />
        </div>
      </div>
      <div className="mx-auto grid w-full max-w-[1120px] gap-6 px-4 pb-16 pt-6 sm:px-6 lg:py-10">
        <Bone className="h-[300px] rounded-[32px] md:h-[360px]" />
        <Bone className="h-[420px] rounded-[28px]" />
      </div>
    </div>
  );
}
