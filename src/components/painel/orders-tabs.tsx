import { BigHeader, Segmented } from "@/components/painel/surface";

type OrdersTab = "ao-vivo" | "orcamentos" | "matriculas" | "historico" | "relatorio";

const DESCRIPTION: Record<OrdersTab, string> = {
  "ao-vivo": "Os pedidos chegam aqui na hora, com som. Aceite, avise quando sair ou ficar pronto e conclua.",
  orcamentos: "O cliente conta o que precisa e você responde com preço e prazo. Ele aceita ou recusa pelo app.",
  matriculas: "Quem quer estudar com você. Confirme, chame da espera e veja as aulas marcadas.",
  historico: "Os pedidos que já passaram pela loja. Busque por número, nome ou telefone do cliente.",
  relatorio: "Quanto entrou pelo app, o que mais sai e os horários de pico. Pedidos cancelados não entram na conta.",
};

/**
 * Cabeçalho da área de pedidos com o controle Ao vivo · Orçamentos · Matrículas · Histórico · Relatório.
 * `enrollments`: matrículas sem resposta; null = loja sem curso, que não vê a aba
 */
export function OrdersHeader({ active, newCount, newQuotes, enrollments }: { active: OrdersTab; newCount: number; newQuotes: number; enrollments: number | null }) {
  return (
    // coluna travada: sem isso as abas alargam a página no celular; as que não cabem rolam dentro da faixa
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <BigHeader eyebrow="Vendas" title="Pedidos" description={DESCRIPTION[active]} />
      <Segmented
        label="Área de pedidos"
        className={enrollments === null ? "sm:w-[540px]" : "sm:w-[660px]"}
        fill
        items={[
          { label: "Ao vivo", href: "/painel/pedidos", active: active === "ao-vivo", count: newCount, alert: true },
          { label: "Orçamentos", href: "/painel/pedidos/orcamentos", active: active === "orcamentos", count: newQuotes, alert: true },
          ...(enrollments === null ? [] : [{ label: "Matrículas", href: "/painel/pedidos/matriculas", active: active === "matriculas", count: enrollments, alert: true }]),
          { label: "Histórico", href: "/painel/pedidos/historico", active: active === "historico" },
          { label: "Relatório", href: "/painel/pedidos/relatorio", active: active === "relatorio" },
        ]}
      />
    </div>
  );
}
