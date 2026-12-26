import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

export default function VitrineLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 pt-2 sm:px-6 md:pt-10" aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <div className="-mr-4 flex gap-2 overflow-hidden pt-1">
        {[70, 82, 88, 84, 76].map((w, i) => (
          <Bone key={i} className="h-9 shrink-0 rounded-full" style={{ width: w }} />
        ))}
      </div>
      <Bone className="mt-6 h-6 w-48 rounded-md" />
      <div className="mt-4 grid grid-cols-2 gap-x-3.5 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i}>
            <Bone className="h-[clamp(130px,41vw,190px)] w-full rounded-[22px] sm:h-[200px]" />
            <Bone className="mt-2.5 h-3.5 w-4/5 rounded-[4px]" />
            <Bone className="mt-2 h-4 w-20 rounded-[4px]" />
          </div>
        ))}
      </div>
    </div>
  );
}
