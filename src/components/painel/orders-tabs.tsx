import { BigHeader, Segmented } from "@/components/painel/surface";

type OrdersTab = "ao-vivo" | "historico" | "relatorio";

const DESCRIPTION: Record<OrdersTab, string> = {
  "ao-vivo": "Os pedidos do seu cardápio chegam aqui na hora, com som. Aceite, avise quando sair ou ficar pronto e conclua.",
  historico: "Todos os pedidos que já passaram pela loja. Busque por número, nome ou telefone do cliente.",
  relatorio: "Quanto entrou pelo app, o que mais sai e os horários de pico. Pedidos cancelados não entram na conta.",
};

/** Cabeçalho da área de pedidos com o controle Ao vivo · Histórico · Relatório */
export function OrdersHeader({ active, newCount }: { active: OrdersTab; newCount?: number }) {
  return (
    <div className="grid gap-5">
      <BigHeader eyebrow="Vendas" title="Pedidos" description={DESCRIPTION[active]} />
      <Segmented
        label="Área de pedidos"
        className="sm:w-[420px]"
        fill
        items={[
          { label: "Ao vivo", href: "/painel/pedidos", active: active === "ao-vivo", count: newCount, alert: true },
          { label: "Histórico", href: "/painel/pedidos/historico", active: active === "historico" },
          { label: "Relatório", href: "/painel/pedidos/relatorio", active: active === "relatorio" },
        ]}
      />
    </div>
  );
}
