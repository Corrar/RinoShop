import { Stage } from "./parts";
import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** Sem isto o toque em "Perfil" esperava o servidor responder antes de trocar de aba */
export default function ProfileLoading() {
  return (
    <div className="mx-auto max-w-[1040px] px-4 sm:px-6 md:pb-12" aria-busy="true" aria-label="Carregando perfil">
      <SkeletonStyles />
      <div className="md:grid md:grid-cols-[210px_minmax(0,1fr)] md:gap-10 lg:gap-14">
        <div className="hidden pt-10 md:grid md:content-start md:gap-2">
          <Bone className="mb-3 h-7 w-24 rounded-[8px]" />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Bone key={i} className="h-10 rounded-[12px]" />
          ))}
        </div>
        <div className="pf relative isolate min-w-0">
          <Stage />
          <Bone className="mt-3 h-7 w-20 rounded-[10px] sm:h-8 md:hidden" />
          <Bone className="mt-3.5 h-[164px] rounded-[24px] sm:mt-5 sm:h-[212px] md:mt-[88px]" />
          <div className="mt-3 grid grid-cols-4 gap-2 sm:mt-4 sm:gap-3">
            {[0, 1, 2, 3].map((i) => (
              <Bone key={i} className="h-[86px] rounded-[20px] sm:h-[122px]" />
            ))}
          </div>
          <Bone className="mt-3 h-[300px] rounded-[20px] sm:mt-4" />
          <Bone className="mt-3 h-[230px] rounded-[20px] md:hidden" />
        </div>
      </div>
    </div>
  );
}
