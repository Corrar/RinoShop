import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ChevronRight, MessageCircle, Rocket } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { UnderlineTabs } from "@/components/painel/ui";
import { requireAdmin } from "@/lib/auth";
import { activationRows, type ActivationRow } from "@/lib/queries/readiness";
import { lastOrderLabel, STALLED_DAYS } from "@/lib/store-readiness";
import { number } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Ativação das lojas" };

/**
 * Lojas ativas que ainda não estão prontas para vender ou estão sem pedido: o que falta
 * em cada uma e um botão para chamar o lojista no WhatsApp com a mensagem pronta.
 */
export default async function ActivationPage({ searchParams }: PageProps<"/admin/lojas/ativacao">) {
  await requireAdmin();
  const params = await searchParams;
  const onlyEmpty = params.semprodutos === "1";
  const onlyStalled = !onlyEmpty && params.paradas === "1";
  const all = await activationRows();
  const rows = onlyEmpty ? all.filter((r) => r.noProducts) : onlyStalled ? all.filter((r) => r.stalled) : all;
  const ready = all.filter((r) => r.checklist.done === r.checklist.total).length;
  const withOrders = all.filter((r) => r.orders > 0).length;
  const stalled = all.filter((r) => r.stalled).length;
  const noProducts = all.filter((r) => r.noProducts).length;
  const none = onlyEmpty
    ? { title: "Nenhuma loja sem produtos", description: "Garagem e loja com produtos sob consulta não entram nesta conta." }
    : onlyStalled
      ? { title: "Nenhuma loja parada", description: "Todas receberam pedido nos últimos dias." }
      : { title: "Nenhuma loja ativa", description: "As lojas aparecem aqui depois de aprovadas." };

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        eyebrow={
          <Link href="/admin/lojas" className="inline-flex items-center gap-1 hover:text-ink">
            <ArrowLeft className="size-3.5" /> Lojas
          </Link>
        }
        emoji="🚀"
        title="Ativação das lojas"
        description={`O que falta em cada loja ativa para estar pronta para vender. Parada = sem pedido há mais de ${STALLED_DAYS} dias (ou nunca).`}
      />

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Lojas ativas" value={all.length} />
        <Kpi label="Prontas para vender" value={ready} />
        <Kpi label="Com pedido" value={withOrders} />
        <Kpi label="Paradas" value={stalled} tone={stalled > 0 ? "warn" : undefined} />
      </dl>

      <UnderlineTabs
        className="-mt-1"
        items={[
          { label: "Todas", count: all.length, href: "/admin/lojas/ativacao", active: !onlyStalled && !onlyEmpty },
          { label: "Só paradas", count: stalled, href: "/admin/lojas/ativacao?paradas=1", active: onlyStalled },
          { label: "Sem produtos", count: noProducts, href: "/admin/lojas/ativacao?semprodutos=1", active: onlyEmpty },
        ]}
      />

      {rows.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState icon={<Rocket />} {...none} />
          </CardBody>
        </Card>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {rows.map((r) => (
            <ActivationCard key={r.id} r={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone?: "warn" }) {
  return (
    <div className="rounded-[18px] bg-card p-4 shadow-float">
      <dt className="text-[12.5px] font-medium text-fg-2">{label}</dt>
      <dd className={cn("mt-1 text-[26px] font-bold leading-none tracking-[-0.02em] tabular-nums", tone === "warn" ? "text-coral" : "text-ink")}>{number(value)}</dd>
    </div>
  );
}

function ActivationCard({ r }: { r: ActivationRow }) {
  const { done, total, items } = r.checklist;
  const missing = items.filter((i) => !i.done);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[20px] bg-card p-4 shadow-float sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/admin/lojas/${r.id}`} className="inline-flex max-w-full items-center gap-1 text-[16px] font-semibold text-ink hover:underline">
            <span className="truncate">{r.name}</span>
            <ChevronRight className="size-4 shrink-0 text-fg-3" />
          </Link>
          <p className="mt-0.5 text-[12.5px] text-fg-2">
            {r.city} · entrou {r.daysSince === 0 ? "hoje" : r.daysSince === 1 ? "ontem" : `há ${r.daysSince} dias`}
          </p>
        </div>
        <div className="text-right">
          <b className="block text-[18px] font-bold leading-none tabular-nums text-ink">
            {done} de {total}
          </b>
          <span className="mt-1 block text-[12px] text-fg-2">passos feitos</span>
        </div>
      </div>

      <div className="flex gap-1" aria-hidden>
        {items.map((it) => (
          <i key={it.key} className={cn("h-1.5 flex-1 rounded-full", it.done ? "bg-ink" : "bg-sunken")} />
        ))}
      </div>

      {missing.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="O que falta">
          {missing.map((m) => (
            <li key={m.key} className="rounded-full bg-sunken px-2.5 py-1 text-[12.5px] font-medium text-ink">
              {m.label}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] font-medium text-mint">Loja pronta para vender.</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <p className={cn("text-[13px]", r.stalled ? "font-semibold text-coral" : "text-fg-2")}>
          {r.orders === 0
            ? "Nenhum pedido ainda"
            : `${number(r.orders)} ${r.orders === 1 ? "pedido" : "pedidos"} · último em ${lastOrderLabel(r.lastOrderAt!)}`}
          {r.stalled && r.orders > 0 ? " · parada" : ""}
        </p>
        {r.whatsappHref ? (
          <ButtonLink href={r.whatsappHref} target="_blank" rel="noopener noreferrer" variant="ink" size="sm">
            <MessageCircle className="size-4" /> Chamar no WhatsApp
          </ButtonLink>
        ) : (
          <span className="text-[12.5px] text-fg-3">Sem WhatsApp cadastrado</span>
        )}
      </div>
    </li>
  );
}
