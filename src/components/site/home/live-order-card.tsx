import Link from "next/link";
import type { CSSProperties } from "react";
import { ChevronRight } from "lucide-react";
import { orderNumber, orderStatusLabel } from "@/lib/constants";
import { orderStepIndex, orderStepLabels } from "@/lib/home-personal-rules";
import { deliveryLabel, pickupLabel } from "@/lib/verticals";
import { StoreLogo } from "@/components/brand/store-visuals";
import { cn } from "@/lib/utils";

/** Barra de 4 etapas do pedido (a mesma em "Meus pedidos" e no início) */
export function OrderSteps({ status, mode, service, className }: { status: string; mode: string | null; service?: boolean; className?: string }) {
  const steps = orderStepLabels(mode, service);
  const at = orderStepIndex(status);
  return (
    <ol className={cn("grid grid-cols-4 gap-1.5", className)} aria-label={`Etapa ${at + 1} de ${steps.length}`}>
      {steps.map((s, i) => (
        <li key={s} aria-current={i === at ? "step" : undefined}>
          <span className="block h-[6px] overflow-hidden rounded-full bg-sunken">
            {i <= at && (
              <span className={cn("grow-x block h-full rounded-full", i === at ? "bg-mint" : "bg-ink")} style={{ "--d": i } as CSSProperties} />
            )}
          </span>
          <span className={cn("mt-1.5 block truncate text-[11.5px]", i === at ? "font-semibold text-ink" : "text-fg-3")}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

export type LiveOrderCardProps = {
  storeName: string;
  logoUrl: string | null;
  brandColor: string | null;
  number: number | null;
  status: string;
  mode: string | null;
  leadTimeDays: number | null;
  /** pedido agendado: "amanhã, às 18:30" */
  scheduledWhen?: string | null;
  /** loja de serviço: atendimento no lugar de entrega e retirada */
  service?: boolean;
  href: string;
};

/** Pedido em andamento no topo do início: um toque abre o acompanhamento */
export function LiveOrderCard(p: LiveOrderCardProps) {
  const kind = p.service ? "service" : "retail";
  return (
    <Link
      href={p.href}
      className="block rounded-[26px] bg-card p-4 text-left shadow-float transition-transform active:scale-[.99] sm:p-5"
      aria-label={`Pedido em andamento em ${p.storeName}: ${orderStatusLabel(p.status, p.mode, p.service, Boolean(p.leadTimeDays), Boolean(p.scheduledWhen))}`}
    >
      <span className="flex items-center gap-3">
        <StoreLogo name={p.storeName} logoUrl={p.logoUrl} color={p.brandColor ?? undefined} size={44} />
        <span className="grid min-w-0 flex-1 leading-tight">
          <span className="flex items-center gap-2">
            <b className="truncate text-[15px] font-semibold text-ink">{p.storeName}</b>
            <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-mint-soft px-2.5 text-[11.5px] font-semibold text-mint">
              <span className="live-pulse" aria-hidden />
              Ao vivo
            </span>
          </span>
          <small className="mt-0.5 truncate text-[12.5px] text-fg-2">
            {orderNumber(p.number)}
            {p.mode && <> · {p.mode === "DELIVERY" ? deliveryLabel(kind) : pickupLabel(kind)}</>}
            {p.scheduledWhen && <> · {p.scheduledWhen}</>}
          </small>
        </span>
        <ChevronRight className="size-5 shrink-0 text-fg-3" />
      </span>
      <span className="mt-3 block text-[19px] font-bold leading-tight tracking-[-0.02em] text-ink">
        {orderStatusLabel(p.status, p.mode, p.service, Boolean(p.leadTimeDays), Boolean(p.scheduledWhen))}
      </span>
      <OrderSteps status={p.status} mode={p.mode} service={p.service} className="mt-2.5" />
    </Link>
  );
}
