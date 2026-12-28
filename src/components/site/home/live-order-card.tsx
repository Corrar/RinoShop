import Link from "next/link";
import type { CSSProperties } from "react";
import { ChevronRight } from "lucide-react";
import { orderNumber, orderStatusLabel } from "@/lib/constants";
import { orderStepIndex, orderStepLabels } from "@/lib/home-personal-rules";
import { deliveryLabel, pickupLabel } from "@/lib/verticals";
import { StoreLogo } from "@/components/brand/store-visuals";
import { cn } from "@/lib/utils";

/** Barra de 4 etapas do pedido (a mesma em "Meus pedidos" e no início) */
export function OrderSteps({ status, mode, service, waiting, className }: { status: string; mode: string | null; service?: boolean; waiting?: boolean; className?: string }) {
  const steps = orderStepLabels(mode, service, waiting);
  const at = orderStepIndex(status);
  return (
    <ol className={cn("grid grid-cols-4 gap-1 sm:gap-1.5", className)} aria-label={`Etapa ${at + 1} de ${steps.length}`}>
      {steps.map((s, i) => (
        <li key={s} aria-current={i === at ? "step" : undefined}>
          <span className="block h-[5px] overflow-hidden rounded-full bg-sunken sm:h-[6px]">
            {i <= at && (
              <span className={cn("grow-x block h-full rounded-full", i === at ? "bg-mint" : "bg-ink")} style={{ "--d": i } as CSSProperties} />
            )}
          </span>
          <span className={cn("mt-1 block truncate text-[11px] max-[359px]:tracking-tight sm:mt-1.5 sm:text-[11.5px]", i === at ? "font-semibold text-ink" : "text-fg-3")}>{s}</span>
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
  /** agendado que ainda espera a hora (sem isto, vale o horário combinado) */
  scheduledAhead?: boolean;
  /** loja de serviço: atendimento no lugar de entrega e retirada */
  service?: boolean;
  href: string;
};

/** Pedido em andamento no topo do início: um toque abre o acompanhamento */
export function LiveOrderCard(p: LiveOrderCardProps) {
  const kind = p.service ? "service" : "retail";
  const madeToOrder = Boolean(p.leadTimeDays);
  const ahead = p.scheduledAhead ?? Boolean(p.scheduledWhen);
  const label = orderStatusLabel(p.status, p.mode, p.service, madeToOrder, ahead);
  return (
    <Link
      href={p.href}
      className="block rounded-[20px] bg-card p-3.5 text-left shadow-float transition-transform active:scale-[.99] sm:rounded-[26px] sm:p-5"
      aria-label={`Pedido em andamento em ${p.storeName}: ${label}`}
    >
      <span className="flex items-center gap-3">
        <StoreLogo name={p.storeName} logoUrl={p.logoUrl} color={p.brandColor ?? undefined} size={44} className="max-sm:size-10! max-sm:text-[14.5px]!" />
        <span className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 leading-tight">
          <span className="flex items-center gap-2">
            <b className="truncate text-[14px] font-semibold text-ink sm:text-[15px]">{p.storeName}</b>
            <span className="inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full bg-mint-soft px-2 text-[11px] font-semibold text-mint sm:h-6 sm:px-2.5 sm:text-[11.5px]">
              <span className="live-pulse" aria-hidden />
              Ao vivo
            </span>
          </span>
          <small className="mt-0.5 truncate text-[12px] text-fg-2 sm:text-[12.5px]">
            {orderNumber(p.number)}
            {/* hora marcada: em tela estreita ela não pode ser o pedaço cortado */}
            {p.mode && !(p.service && p.scheduledWhen) && <> · {p.mode === "DELIVERY" ? deliveryLabel(kind) : pickupLabel(kind)}</>}
            {p.scheduledWhen && <> · {p.scheduledWhen}</>}
          </small>
        </span>
        <ChevronRight className="size-[18px] shrink-0 text-fg-3 sm:size-5" />
      </span>
      <span className="mt-2.5 block text-[16px] font-bold leading-tight tracking-[-0.02em] text-ink sm:mt-3 sm:text-[19px]">
        {label}
      </span>
      <OrderSteps status={p.status} mode={p.mode} service={p.service} waiting={ahead && !madeToOrder} className="mt-2 sm:mt-2.5" />
    </Link>
  );
}
