"use client";

import { useRouter } from "next/navigation";
import { startTransition, useOptimistic } from "react";
import { GlassTabs, type GlassItem } from "@/components/ui/glass";

/**
 * Os dois filtros da Atividade andam juntos: tocar num e logo no outro soma as escolhas, e a marcação
 * volta para o que a página mostra se a troca não acontecer. `replace`: filtrar não é página nova para o Voltar.
 */
export function ActivityFilters({ por, periodo, periods }: { por: string; periodo: string; periods: GlassItem[] }) {
  const router = useRouter();
  const [now, setNow] = useOptimistic({ por, periodo });
  const pick = (change: Partial<typeof now>) => {
    const next = { ...now, ...change };
    const q = new URLSearchParams({ aba: "atividade", por: next.por });
    if (next.periodo !== "tudo") q.set("periodo", next.periodo);
    startTransition(() => {
      setNow(next);
      router.replace(`/perfil?${q}`, { scroll: false });
    });
  };
  const shared = { kind: "radio", size: "sm", fill: true, className: "min-w-[168px] flex-1" } as const;
  return (
    <div className="flex w-full flex-wrap gap-2 sm:w-auto">
      <GlassTabs
        {...shared}
        label="Contar por"
        value={now.por}
        onSelect={(por) => pick({ por })}
        items={[
          { key: "pedidos", label: "Pedidos" },
          { key: "avaliacoes", label: "Avaliações" },
        ]}
      />
      <GlassTabs {...shared} label="Período" value={now.periodo} onSelect={(periodo) => pick({ periodo })} items={periods} />
    </div>
  );
}
