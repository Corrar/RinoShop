import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";

/** Sem isto o toque em "Pedidos" esperava o servidor responder antes de trocar de aba */
export default function OrdersLoading() {
  return (
    <div
      className="mx-auto max-w-[1040px] px-4 pb-[calc(84px+env(safe-area-inset-bottom))] sm:px-6 md:pb-12"
      aria-busy="true"
      aria-label="Carregando pedidos"
    >
      <SkeletonStyles />
      <div className="pt-4 sm:pt-5 md:pt-10">
        <Bone className="h-7 sm:h-8 w-40 rounded-[10px] md:h-10" />
        <Bone className="mt-3 h-4 w-64 rounded-[6px]" />
      </div>
      <div className="mt-4 sm:mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid gap-3">
          <Bone className="h-4 w-28 rounded-[6px]" />
          <Bone className="h-[150px] rounded-[20px] sm:rounded-[24px]" />
          {[0, 1, 2].map((i) => (
            <Bone key={i} className="h-[80px] sm:h-[92px] rounded-[20px]" />
          ))}
        </div>
        <Bone className="hidden h-[260px] rounded-[24px] lg:block" />
      </div>
    </div>
  );
}
