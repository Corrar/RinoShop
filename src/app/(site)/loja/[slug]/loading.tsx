import { cn } from "@/lib/utils";

/* Esqueleto da página da loja (mesma geometria da página real) */

function Bone({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-full bg-sunken", className)} />;
}

export default function StoreLoading() {
  return (
    <div
      className="mx-auto max-w-[1240px] px-4 pb-8 pt-0 sm:px-6 sm:pt-5 lg:px-8"
      aria-busy="true"
      aria-label="Carregando loja"
    >
      {/* capa */}
      <div className="relative -mx-4 h-[188px] animate-pulse bg-gradient-to-br from-raised to-sunken sm:mx-0 sm:h-[230px] sm:rounded-[30px] lg:h-[250px]">
        <div className="absolute inset-x-0 top-0 flex justify-between p-3 sm:p-4">
          <span className="size-10 rounded-full bg-black/30 sm:size-11" />
          <span className="flex gap-2">
            <span className="size-10 rounded-full bg-black/30 sm:size-11" />
            <span className="size-10 rounded-full bg-black/30 sm:size-11" />
          </span>
        </div>
      </div>

      {/* cabeçalho */}
      <div className="relative -mt-11 sm:-mt-14 sm:px-7">
        <div className="size-[86px] rounded-[26px] bg-raised ring-[5px] ring-bg sm:size-[104px] sm:rounded-[33px]" />
        <Bone className="mt-4 h-8 w-[62%] max-w-[420px] rounded-xl sm:h-11" />
        <Bone className="mt-3 h-4 w-[48%] max-w-[300px]" />
        <Bone className="mt-3 h-4 w-[70%] max-w-[360px]" />
        <div className="mt-4 flex gap-2 overflow-hidden">
          <Bone className="h-9 w-[150px] shrink-0" />
          <Bone className="h-9 w-[190px] shrink-0" />
          <Bone className="h-9 w-[100px] shrink-0" />
        </div>
        <div className="mt-3 flex gap-2 overflow-hidden lg:hidden">
          <Bone className="h-10 w-[120px] shrink-0" />
          <Bone className="h-10 w-[90px] shrink-0" />
          <Bone className="h-10 w-[130px] shrink-0" />
        </div>
      </div>

      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-10">
        <div className="min-w-0">
          {/* cupons */}
          <Bone className="mt-8 h-6 w-44 rounded-lg" />
          <div className="mt-3 flex gap-3 overflow-hidden">
            {[0, 1].map((i) => (
              <div key={i} className="h-[104px] w-[312px] shrink-0 animate-pulse rounded-[22px] bg-card" />
            ))}
          </div>

          {/* abas */}
          <Bone className="mt-10 h-8 w-40 rounded-lg" />
          <div className="mt-3 flex gap-2 overflow-hidden rounded-full border-[.5px] border-line p-1.5">
            {[90, 80, 130, 80, 100].map((w, i) => (
              <div key={i} style={{ width: w }} className="h-9 shrink-0 animate-pulse rounded-full bg-sunken" />
            ))}
          </div>

          {/* destaques */}
          <div className="mt-7 flex gap-3 overflow-hidden">
            {[0, 1, 2].map((i) => (
              <div key={i} className="w-[min(66vw,248px)] shrink-0 sm:w-[236px]">
                <div className="aspect-[5/4] animate-pulse rounded-[24px] bg-card" />
                <Bone className="mt-3 h-4 w-3/4" />
                <Bone className="mt-2 h-4 w-1/3" />
              </div>
            ))}
          </div>

          {/* linhas */}
          <Bone className="mt-9 h-6 w-32 rounded-lg" />
          <div className="mt-2 divide-y-[.5px] divide-line md:grid md:grid-cols-2 md:gap-3 md:divide-y-0">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex gap-4 py-4 md:rounded-[22px] md:border-[.5px] md:border-line md:bg-card md:p-4">
                <div className="min-w-0 flex-1">
                  <Bone className="h-4 w-2/3" />
                  <Bone className="mt-2.5 h-3 w-full" />
                  <Bone className="mt-1.5 h-3 w-4/5" />
                  <Bone className="mt-5 h-4 w-20" />
                </div>
                <div className="size-[104px] shrink-0 animate-pulse rounded-[18px] bg-sunken sm:size-[112px]" />
              </div>
            ))}
          </div>
        </div>
        <aside className="hidden pt-8 xl:block">
          <div className="h-[300px] animate-pulse rounded-[26px] border-[.5px] border-line bg-card" />
        </aside>
      </div>
    </div>
  );
}
