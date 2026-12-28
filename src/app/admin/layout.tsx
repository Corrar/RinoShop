import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  Bike,
  Bug,
  CreditCard,
  Flag,
  House,
  LayoutGrid,
  Megaphone,
  Search,
  Filter,
  Settings,
  Store,
  Users,
  Wallet,
} from "lucide-react";
import { AppShell, ShellUser, type ShellNavGroup } from "@/components/shell/app-shell";
import { requireAdmin } from "@/lib/auth";
import { getAdminBadges } from "@/lib/queries/admin";
import { db } from "@/lib/db";
import { number } from "@/lib/format";
import { SERVED_CITIES } from "@/lib/served-cities";
import { Emoji } from "@/components/brand/emoji";
import { pushPublicKey } from "@/lib/push";
import { DeviceAccount } from "@/components/site/cart/customer-seed";
import { AdminPushAuto } from "@/components/admin/admin-push-auto";
import { ownsActiveStore } from "@/lib/stores";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin Vitraa" },
  robots: { index: false },
};

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireAdmin();
  const [badges, liveStores, pushKey, ownStore] = await Promise.all([
    getAdminBadges(),
    db.store.count({ where: { status: "ACTIVE", isTest: false } }),
    pushPublicKey(),
    ownsActiveStore(user.id),
  ]);
  const pending = badges.pendingStores + badges.pendingPromos;

  // cartão da plataforma no topo do menu
  const top = (
    <Link
      href="/admin/lojas"
      className="group mx-1 flex items-center gap-2.5 rounded-[20px] bg-card shadow-float p-2.5 transition-colors hover:border-line-2 hover:bg-hover"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-coral-soft">
        <Emoji char="🏙️" className="text-[22px]" />
      </span>
      <span className="grid min-w-0 flex-1 leading-tight">
        <b className="truncate text-[13.5px] font-semibold text-ink">
          {number(liveStores)} {liveStores === 1 ? "loja no ar" : "lojas no ar"}
        </b>
        <small className="truncate text-[11.5px] text-fg-3">em {SERVED_CITIES.length} cidades</small>
      </span>
      {pending > 0 && (
        <span className="shrink-0 rounded-full bg-coral px-2 py-0.5 text-[11px] font-bold text-white" title="Pendências">
          {pending}
        </span>
      )}
    </Link>
  );

  const tabs = [
    { href: "/admin", label: "Início", icon: <House />, exact: true },
    { href: "/admin/lojas", label: "Lojas", icon: <Store />, badge: badges.pendingStores || undefined },
    { href: "/admin/destaques", label: "Destaques", icon: <Megaphone />, badge: badges.pendingPromos || undefined },
    { href: "/admin/financeiro", label: "Financeiro", icon: <Wallet /> },
  ];

  const groups: ShellNavGroup[] = [
    {
      title: "Visão geral",
      items: [
        { href: "/admin", label: "Início", icon: <House />, exact: true },
        { href: "/admin/financeiro", label: "Financeiro", icon: <Wallet /> },
      ],
    },
    {
      title: "Operação",
      items: [
        { href: "/admin/lojas", label: "Lojas", icon: <Store />, badge: badges.pendingStores || undefined },
        { href: "/admin/destaques", label: "Destaques", icon: <Megaphone />, badge: badges.pendingPromos || undefined },
        { href: "/admin/motoboys", label: "Motoboys", icon: <Bike />, badge: badges.couriers || undefined },
        { href: "/admin/denuncias", label: "Denúncias", icon: <Flag />, badge: badges.openReports || undefined },
        { href: "/admin/categorias", label: "Categorias", icon: <LayoutGrid /> },
        { href: "/admin/usuarios", label: "Usuários", icon: <Users /> },
      ],
    },
    { title: "Monetização", items: [{ href: "/admin/planos", label: "Planos", icon: <CreditCard /> }] },
    {
      title: "Insights",
      items: [
        { href: "/admin/funil", label: "Funil", icon: <Filter /> },
        { href: "/admin/buscas", label: "Buscas", icon: <Search /> },
      ],
    },
    {
      title: "Sistema",
      items: [
        { href: "/admin/configuracoes", label: "Configurações", icon: <Settings /> },
        { href: "/admin/erros", label: "Erros", icon: <Bug />, badge: badges.recentErrors || undefined },
      ],
    },
  ];

  return (
    <AppShell
      groups={groups}
      top={top}
      tabs={tabs}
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
          {/* a loja de teste do admin é gerenciada pelo painel do lojista */}
          {ownStore && (
            <Link
              href="/painel"
              className="flex h-9 items-center justify-between rounded-xl px-3 text-[13px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-fg"
            >
              Minha loja (painel do lojista)
              <Store className="size-4 text-fg-3" />
            </Link>
          )}
          <ShellUser name={user.name} subtitle={user.email} href="/admin/configuracoes" />
        </div>
      }
    >
      <DeviceAccount user={{ id: user.id, name: user.name, phone: user.phone }} />
      <AdminPushAuto pushKey={pushKey} />
      {children}
    </AppShell>
  );
}
