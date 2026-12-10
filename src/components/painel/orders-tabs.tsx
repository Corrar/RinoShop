import { UnderlineTabs } from "@/components/painel/ui";

/** Abas da área de pedidos: Ao vivo · Histórico · Relatório */
export function OrdersTabs({ active, newCount }: { active: "ao-vivo" | "historico" | "relatorio"; newCount?: number }) {
  return (
    <UnderlineTabs
      className="-mt-2"
      items={[
        { label: "Ao vivo", href: "/painel/pedidos", active: active === "ao-vivo", count: newCount || undefined },
        { label: "Histórico", href: "/painel/pedidos/historico", active: active === "historico" },
        { label: "Relatório", href: "/painel/pedidos/relatorio", active: active === "relatorio" },
      ]}
    />
  );
}
