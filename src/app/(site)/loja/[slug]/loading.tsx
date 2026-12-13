import { cn } from "@/lib/utils";

/* Esqueleto da página da loja (mesma geometria da página real) */

function Bone({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-[6px] bg-sunken", className)} />;
}

export default function StoreLoading() {
  return (
    <div className="skel-late mx-auto max-w-[1200px] px-4 pb-8 sm:px-6" aria-busy="true" aria-label="Carregando loja">
      {/* capa */}
      <div className="relative -mx-4 h-[148px] animate-pulse bg-raised sm:-mx-6 sm:h-[200px] md:mx-0 md:mt-5 md:rounded-[12px] lg:h-[220px]">
        <div className="absolute inset-x-0 top-0 flex justify-between p-3 sm:p-4">
          <span className="size-10 rounded-full bg-white/80" />
          <span className="flex gap-2">
            <span className="size-10 rounded-full bg-white/80" />
            <span className="size-10 rounded-full bg-white/80" />
          </span>
        </div>
      </div>

      {/* cabeçalho */}
      <div className="relative md:px-6">
        <div className="-mt-10 size-[72px] rounded-full bg-raised ring-4 ring-bg sm:size-[88px] md:-mt-12" />
        <Bone className="mt-3 h-7 w-[58%] max-w-[380px]" />
        <Bone className="mt-2.5 h-4 w-[64%] max-w-[340px]" />
        <div className="mt-4 h-[98px] max-w-[460px] animate-pulse rounded-[8px] border border-line-2" />
        <div className="mt-3 flex gap-2 overflow-hidden lg:hidden">
          <Bone className="h-10 w-[120px] shrink-0 rounded-[8px]" />
          <Bone className="h-10 w-[90px] shrink-0 rounded-[8px]" />
          <Bone className="h-10 w-[130px] shrink-0 rounded-[8px]" />
        </div>
      </div>

      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-10">
        <div className="min-w-0">
          {/* abas */}
          <Bone className="mt-8 h-6 w-32" />
          <div className="mt-2 flex gap-5 overflow-hidden border-b border-line py-3">
            {[80, 70, 110, 70, 90].map((w, i) => (
              <div key={i} style={{ width: w }} className="h-4 shrink-0 animate-pulse rounded-[4px] bg-sunken" />
            ))}
          </div>

          {/* linhas */}
          <Bone className="mt-6 h-5 w-28" />
          <div className="mt-1 md:mt-3 md:grid md:grid-cols-2 md:gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex gap-4 border-b border-line py-4 md:rounded-[8px] md:border md:border-line-2 md:p-4">
                <div className="min-w-0 flex-1">
                  <Bone className="h-4 w-2/3" />
                  <Bone className="mt-2.5 h-3 w-full" />
                  <Bone className="mt-1.5 h-3 w-4/5" />
                  <Bone className="mt-5 h-4 w-20" />
                </div>
                <div className="size-[96px] shrink-0 animate-pulse rounded-[14px] bg-sunken sm:size-[108px]" />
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
