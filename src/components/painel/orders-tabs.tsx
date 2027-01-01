import { BigHeader, Segmented } from "@/components/painel/surface";
import { cn } from "@/lib/utils";

type OrdersTab = "ao-vivo" | "orcamentos" | "matriculas" | "historico" | "relatorio";

const DESCRIPTION: Record<OrdersTab, string> = {
  "ao-vivo": "O que chega pelo app aparece aqui na hora, com som.",
  orcamentos: "O cliente conta o que precisa e você responde com preço e prazo.",
  matriculas: "Quem quer estudar com você. Confirme, chame da espera e veja as aulas marcadas.",
  historico: "O que já passou pela loja.",
  relatorio: "Quanto entrou pelo app, o que mais sai e os horários de pico. Cancelados não entram na conta.",
};
/** largura no computador, pelo número de abas */
const WIDTH = ["", "", "", "sm:w-[400px]", "sm:w-[540px]", "sm:w-[660px]"];

/**
 * Cabeçalho da área de pedidos com as abas que a loja usa. `newQuotes`: null = ninguém pede orçamento aqui.
 * `enrollments`: null = loja sem curso. Quem abre o endereço direto vê a aba dele do mesmo jeito.
 */
export function OrdersHeader({ active, newCount, newQuotes, enrollments }: { active: OrdersTab; newCount: number; newQuotes: number | null; enrollments: number | null }) {
  const items = [
    // no quadro, o número já está em Novos
    { label: "Ao vivo", href: "/painel/pedidos", active: active === "ao-vivo", count: active === "ao-vivo" ? 0 : newCount, alert: true },
    ...(newQuotes === null && active !== "orcamentos" ? [] : [{ label: "Orçamentos", href: "/painel/pedidos/orcamentos", active: active === "orcamentos", count: newQuotes ?? 0, alert: true }]),
    ...(enrollments === null && active !== "matriculas" ? [] : [{ label: "Matrículas", href: "/painel/pedidos/matriculas", active: active === "matriculas", count: enrollments ?? 0, alert: true }]),
    { label: "Histórico", href: "/painel/pedidos/historico", active: active === "historico" },
    { label: "Relatório", href: "/painel/pedidos/relatorio", active: active === "relatorio" },
  ];
  return (
    // coluna travada: sem isso as abas alargam a página no celular; as que não cabem rolam dentro da faixa
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:gap-5">
      <BigHeader eyebrow="Vendas" title="Pedidos" description={DESCRIPTION[active]} />
      <Segmented label="Área de pedidos" className={cn(WIDTH[items.length])} fill items={items} />
    </div>
  );
}
