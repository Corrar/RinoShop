import { cn } from "@/lib/utils";

/* Esqueleto da página da loja (mesma geometria da página real) */

function Bone({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-[6px] bg-sunken", className)} />;
}

export default function StoreLoading() {
  return (
    <div className="skel-late mx-auto max-w-[1200px] px-4 pb-8 sm:px-6" aria-busy="true" aria-label="Carregando loja">
      {/* capa */}
      <div className="relative -mx-4 h-[calc(140px+env(safe-area-inset-top))] animate-pulse bg-raised sm:-mx-6 sm:h-[200px] md:mx-0 md:mt-5 md:rounded-[12px] lg:h-[220px]">
        <div className="absolute inset-x-0 top-0 flex justify-between p-4 pt-[calc(16px+env(safe-area-inset-top))] md:pt-4">
          <span className="size-10 rounded-full bg-card/80" />
          <span className="flex gap-2">
            <span className="size-10 rounded-full bg-card/80" />
            <span className="size-10 rounded-full bg-card/80" />
          </span>
        </div>
      </div>

      {/* cabeçalho */}
      <div className="relative max-sm:-mt-11 md:px-6">
        {/* celular: o mesmo cartão branco por cima do pé da capa */}
        <div className="flow-root max-sm:rounded-[20px] max-sm:bg-card max-sm:px-3.5 max-sm:pb-1 max-sm:shadow-float">
          <div className="-mt-8 size-16 rounded-full bg-raised ring-[3px] ring-card sm:-mt-10 sm:size-[88px] sm:ring-4 sm:ring-bg md:-mt-12" />
          <Bone className="mt-2 h-5 w-[58%] max-w-[380px] sm:mt-3 sm:h-7" />
          <Bone className="mt-2 h-3.5 w-[64%] max-w-[340px] sm:mt-2.5 sm:h-4" />
          {/* frase da loja e Entrega/Retirada */}
          <Bone className="mt-2 h-3.5 w-[46%] sm:hidden" />
          <Bone className="mt-3 h-9 w-[190px] rounded-full sm:hidden" />
          <div className="mt-2.5 h-[81px] max-w-[460px] animate-pulse border-t border-line max-sm:-mx-3.5 sm:mt-4 sm:h-[98px] sm:rounded-[8px] sm:border sm:border-line-2" />
        </div>
        <div className="mt-3 flex gap-2 overflow-hidden lg:hidden">
          <Bone className="h-9 w-[108px] shrink-0 rounded-full sm:h-10 sm:w-[120px] sm:rounded-[8px]" />
          <Bone className="h-9 w-[80px] shrink-0 rounded-full sm:h-10 sm:w-[90px] sm:rounded-[8px]" />
          <Bone className="h-9 w-[124px] shrink-0 rounded-full sm:h-10 sm:w-[130px] sm:rounded-[8px]" />
        </div>
      </div>

      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-10">
        <div className="min-w-0">
          {/* abas */}
          <Bone className="mt-5 h-5 w-28 sm:mt-8 sm:h-6 sm:w-32" />
          <div className="mt-2 flex gap-5 overflow-hidden border-b border-line py-3">
            {[80, 70, 110, 70, 90].map((w, i) => (
              <div key={i} style={{ width: w }} className="h-4 shrink-0 animate-pulse rounded-[4px] bg-sunken" />
            ))}
          </div>

          {/* linhas */}
          <Bone className="mt-4 h-6 w-36 sm:mt-5 sm:h-7" />
          <div className="mt-3.5 border-line max-md:border-t md:mt-4 md:grid md:grid-cols-2 md:gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex gap-3 border-b border-line py-4 sm:gap-4 md:rounded-[8px] md:border md:border-line-2 md:p-4">
                <div className="min-w-0 flex-1">
                  <Bone className="h-4 w-2/3" />
                  <Bone className="mt-2.5 h-3 w-full" />
                  <Bone className="mt-1.5 h-3 w-4/5" />
                  <Bone className="mt-3.5 h-4 w-20 sm:mt-5" />
                </div>
                <div className="size-[88px] shrink-0 animate-pulse rounded-[14px] bg-sunken sm:size-[108px]" />
              </div>
            ))}
          </div>
        </div>
        <aside className="hidden pt-6 xl:block">
          <div className="h-[300px] animate-pulse rounded-[8px] border border-line-2" />
        </aside>
      </div>
    </div>
  );
}
