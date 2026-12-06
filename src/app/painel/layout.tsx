import type { Metadata } from "next";
import Link from "next/link";
import {
  Crown,
  ExternalLink,
  LayoutDashboard,
  Megaphone,
  Package,
  Star,
  Store,
  TicketPercent,
  UserRound,
} from "lucide-react";
import { AppShell, ShellUser, type ShellNavGroup } from "@/components/shell/app-shell";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { STORE_STATUS_LABEL, type StoreStatus } from "@/lib/constants";

export const metadata: Metadata = {
  title: { default: "Painel da loja", template: "%s · Painel RinoShop" },
  robots: { index: false },
};

export default async function PainelLayout({ children }: LayoutProps<"/painel">) {
  const { user, store } = await requireMerchant();
  const [unanswered, pendingPayments] = await Promise.all([
    db.review.count({ where: { storeId: store.id, reply: null, comment: { not: "" } } }),
    db.promotion.count({ where: { storeId: store.id, status: "PENDING_PAYMENT" } }),
  ]);

  const groups: ShellNavGroup[] = [
    {
      title: "Loja",
      items: [
        { href: "/painel", label: "Visão geral", icon: <LayoutDashboard />, exact: true },
        { href: "/painel/loja", label: "Como aparece", icon: <Store /> },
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
        className="flex h-10 items-center justify-between gap-2 rounded-xl border-[.5px] border-line-2 px-3 text-[13px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-fg"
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

  return (
    <AppShell groups={groups} footer={footer} logoSuffix="empresas" logoHref="/painel">
      {children}
    </AppShell>
  );
}
