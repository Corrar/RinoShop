import type { Metadata } from "next";
import Link from "next/link";
import {
  ChevronRight,
  Crown,
  ExternalLink,
  LayoutDashboard,
  Megaphone,
  Package,
  ReceiptText,
  Star,
  Store,
  TicketPercent,
  UserRound,
} from "lucide-react";
import { AppShell, ShellUser, type ShellNavGroup } from "@/components/shell/app-shell";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { STORE_STATUS_LABEL, type StoreStatus } from "@/lib/constants";
import { openState } from "@/lib/hours";
import { cn } from "@/lib/utils";
import { StoreLogo } from "@/components/brand/store-visuals";
import { OrderAlert } from "@/components/painel/order-alert";
import { countNewOrders } from "@/lib/orders";

export const metadata: Metadata = {
  title: { default: "Painel da loja", template: "%s · Painel RinoShop" },
  robots: { index: false },
};

export default async function PainelLayout({ children }: LayoutProps<"/painel">) {
  const { user, store } = await requireMerchant();
  const [unanswered, pendingPayments, newOrders] = await Promise.all([
    db.review.count({ where: { storeId: store.id, reply: null, comment: { not: "" } } }),
    db.promotion.count({ where: { storeId: store.id, status: "PENDING_PAYMENT" } }),
    countNewOrders(store.id),
  ]);

  const groups: ShellNavGroup[] = [
    {
      title: "Loja",
      items: [
        { href: "/painel", label: "Visão geral", icon: <LayoutDashboard />, exact: true },
        { href: "/painel/loja", label: "Como aparece", icon: <Store /> },
        { href: "/painel/pedidos", label: "Pedidos", icon: <ReceiptText />, badge: newOrders || undefined },
        { href: "/painel/produtos", label: "Produtos", icon: <Package /> },
        { href: "/painel/cupons", label: "Cupons", icon: <TicketPercent /> },
        { href: "/painel/avaliacoes", label: "Avaliações", icon: <Star />, badge: unanswered || undefined },
      ],
    },
    {
      title: "Crescer",
      items: [
        { href: "/painel/destaques", label: "Destaques", icon: <Megaphone />, badge: pendingPayments || undefined },
        { href: "/painel/plano", label: "Plano", icon: <Crown /> },
      ],
    },
    {
      title: "Conta",
      items: [{ href: "/painel/conta", label: "Minha conta", icon: <UserRound /> }],
    },
  ];

  const footer = (
    <div className="grid gap-2">
      <Link
        href={`/loja/${store.slug}`}
        target="_blank"
        className="flex h-10 items-center justify-between gap-2 rounded-xl border border-line-2 px-3 text-[13px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-fg"
      >
        Ver no app
        <ExternalLink className="size-3.5" />
      </Link>
      <ShellUser
        name={user.name}
        subtitle={`${store.name} · ${STORE_STATUS_LABEL[store.status as StoreStatus] ?? store.status}`}
        href="/painel/conta"
      />
    </div>
  );

  // cartão da loja no topo do menu (como o seletor de loja do Portal do Parceiro)
  const hours = openState(store.openingHours);
  const live = store.status === "ACTIVE";
  const top = (
    <Link
      href="/painel/loja"
      className="group mx-1 flex items-center gap-2.5 rounded-[20px] bg-card shadow-float p-2.5 transition-colors hover:border-line-2 hover:bg-hover"
    >
      <span className="relative">
        <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={40} />
        <i
          className={cn(
            "absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-white",
            live && hours.open ? "bg-mint" : live ? "bg-fg-3" : "bg-amber",
          )}
          aria-hidden
        />
      </span>
      <span className="grid min-w-0 flex-1 leading-tight">
        <b className="truncate text-[13.5px] font-semibold text-ink">{store.name}</b>
        <small className={cn("truncate text-[11.5px]", live && hours.open ? "text-[#2e7d4f]" : "text-fg-3")}>
          {live ? (hours.open ? `Aberta · ${hours.label.replace("Aberto ", "")}` : hours.label) : STORE_STATUS_LABEL[store.status as StoreStatus] ?? store.status}
        </small>
      </span>
      <ChevronRight className="size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );

  const tabs = [
    { href: "/painel", label: "Início", icon: <LayoutDashboard />, exact: true },
    { href: "/painel/produtos", label: "Produtos", icon: <Package /> },
    { href: "/painel/pedidos", label: "Pedidos", icon: <ReceiptText />, badge: newOrders || undefined },
    { href: "/painel/destaques", label: "Destaques", icon: <Megaphone />, badge: pendingPayments || undefined },
  ];

  return (
    <AppShell groups={groups} footer={footer} top={top} tabs={tabs} logoSuffix="empresas" logoHref="/painel">
      <OrderAlert initialCount={newOrders} />
      {children}
    </AppShell>
  );
}
