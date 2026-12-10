import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { countNewOrders, searchStoreOrders } from "@/lib/orders";
import { orderNumber, orderStatusLabel } from "@/lib/constants";
import { date, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { OrdersTabs } from "@/components/painel/orders-tabs";

export const metadata: Metadata = { title: "Histórico de pedidos" };

const PAY: Record<string, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };

export default async function OrderHistoryPage({ searchParams }: PageProps<"/painel/pedidos/historico">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 60) : "";
  const { store } = await requireMerchant();
  const [orders, newCount] = await Promise.all([searchStoreOrders(store.id, q, 100), countNewOrders(store.id)]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader eyebrow="Vendas" emoji="🗂️" title="Histórico de pedidos" description="Busque por número, nome ou telefone do cliente." />
      <OrdersTabs active="historico" newCount={newCount} />

      <form className="relative max-w-[480px]" role="search">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-fg-3" />
        <input
          name="q"
          defaultValue={q}
          placeholder="#0042, Maria ou 99876…"
          className="h-11 w-full rounded-full border border-line-2 bg-card pl-10 pr-4 text-[14.5px] outline-none focus:border-fg-3 focus:ring-4 focus:ring-ink/[.06]"
        />
      </form>

      <Card className="overflow-hidden p-0">
        {orders.length === 0 ? (
          <EmptyState
            title={q ? "Nenhum pedido encontrado" : "Nenhum pedido ainda"}
            description={q ? "Confira o número ou tente parte do nome." : "Os pedidos feitos pelo app ficam guardados aqui."}
          />
        ) : (
          <ul className="divide-y divide-line">
            {orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                <b className="w-16 shrink-0 text-[14px] font-bold tabular-nums text-ink">{orderNumber(o.number)}</b>
                <span className="w-28 shrink-0 text-[13px] text-fg-2">{date(o.createdAt, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                <span className="min-w-0 flex-1 truncate text-[14px] text-ink">
                  {o.customerName}
                  <span className="text-fg-3"> · {o.mode === "DELIVERY" ? "Entrega" : o.mode === "PICKUP" ? "Retirada" : "Combinar"}</span>
                  <span className="text-fg-3"> · {o.payment ? PAY[o.payment] : "—"}</span>
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
                    o.status === "CANCELLED" ? "bg-coral-soft text-coral" : o.status === "COMPLETED" ? "bg-mint-soft text-mint" : "bg-[#FFF4DB] text-[#8a5a00]",
                  )}
                >
                  {orderStatusLabel(o.status, o.mode)}
                </span>
                <b className="w-24 shrink-0 text-right text-[14px] font-semibold tabular-nums text-ink">{money(o.total)}</b>
                <Link href={`/painel/pedidos/${o.id}/imprimir`} target="_blank" className="shrink-0 text-[13px] font-semibold text-coral hover:underline">
                  Ver comanda
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
