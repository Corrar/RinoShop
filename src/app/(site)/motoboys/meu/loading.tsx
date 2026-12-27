import { page } from "@/components/motoboy/ui";
import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** O toque em "Ver vagas" troca de tela na hora, no desenho da página */
export default function CourierMineLoading() {
  return (
    <div className={page} aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <div className="grid gap-2 px-1">
        <Bone className="h-7 w-36 rounded-[10px]" />
        <Bone className="h-4 w-24 rounded-[6px]" />
      </div>
      <Bone className="h-11 rounded-full" />
      <Bone className="h-[170px] rounded-[20px]" />
      {[0, 1].map((i) => (
        <Bone key={i} className="h-[140px] rounded-[20px]" />
      ))}
    </div>
  );
}
