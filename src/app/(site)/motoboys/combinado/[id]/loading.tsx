import { page } from "@/components/motoboy/ui";
import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** O aviso do celular abre direto aqui: o desenho aparece antes do contrato e dos dias */
export default function CourierDealLoading() {
  return (
    <div className={page} aria-busy="true" aria-label="Carregando">
      <SkeletonStyles />
      <div className="grid gap-2 px-1">
        <Bone className="h-7 w-44 rounded-[10px]" />
        <Bone className="h-4 w-32 rounded-[6px]" />
      </div>
      <Bone className="h-[200px] rounded-[20px]" />
      <Bone className="h-[260px] rounded-[20px]" />
    </div>
  );
}
