import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** Esqueleto do acompanhamento da matrícula */
export default function EnrollmentLoading() {
  return (
    <div className="mx-auto max-w-[720px] px-4 pb-10 pt-4 sm:px-6 md:pt-8" aria-busy="true" aria-label="Carregando matrícula">
      <SkeletonStyles />
      <div className="flex items-center gap-3">
        <Bone className="size-11 sm:size-[52px] shrink-0 rounded-full" />
        <div className="grid flex-1 gap-2">
          <Bone className="h-4 w-28 rounded-[6px]" />
          <Bone className="h-6 w-44 rounded-[8px]" />
        </div>
      </div>
      <Bone className="mt-4 sm:mt-5 h-[220px] rounded-[20px]" />
      <Bone className="mt-4 sm:mt-5 h-[180px] rounded-[20px]" />
    </div>
  );
}
