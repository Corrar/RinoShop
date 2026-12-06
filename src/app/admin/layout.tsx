import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  CreditCard,
  LayoutGrid,
  Megaphone,
  Search,
  Settings,
  Store,
  Users,
  Wallet,
  Gauge,
} from "lucide-react";
import { AppShell, ShellUser, type ShellNavGroup } from "@/components/shell/app-shell";
import { requireAdmin } from "@/lib/auth";
import { getAdminBadges } from "@/lib/queries/admin";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin RinoShop" },
  robots: { index: false },
};

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireAdmin();
  const badges = await getAdminBadges();

  const groups: ShellNavGroup[] = [
    {
      title: "Visão geral",
      items: [
        { href: "/admin", label: "Caixa", icon: <Gauge />, exact: true },
        { href: "/admin/financeiro", label: "Financeiro", icon: <Wallet /> },
      ],
    },
    {
      title: "Operação",
      items: [
        { href: "/admin/lojas", label: "Lojas", icon: <Store />, badge: badges.pendingStores || undefined },
        { href: "/admin/destaques", label: "Destaques", icon: <Megaphone />, badge: badges.pendingPromos || undefined },
        { href: "/admin/categorias", label: "Categorias", icon: <LayoutGrid /> },
        { href: "/admin/usuarios", label: "Usuários", icon: <Users /> },
      ],
    },
    { title: "Monetização", items: [{ href: "/admin/planos", label: "Planos", icon: <CreditCard /> }] },
    { title: "Insights", items: [{ href: "/admin/buscas", label: "Buscas", icon: <Search /> }] },
    { title: "Sistema", items: [{ href: "/admin/configuracoes", label: "Configurações", icon: <Settings /> }] },
  ];

  return (
    <AppShell
      groups={groups}
      logoSuffix="admin"
      logoHref="/admin"
      footer={
        <div className="grid grid-cols-1 gap-2">
          <Link
            href="/"
            className="flex h-9 items-center justify-between rounded-xl px-3 text-[13px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-fg"
          >
            Ver o app
            <ArrowUpRight className="size-4 text-fg-3" />
          </Link>
          <ShellUser name={user.name} subtitle={user.email} href="/admin/configuracoes" />
        </div>
      }
    >
      {children}
    </AppShell>
  );
}
