import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  BadgePercent,
  Bike,
  BookOpen,
  CalendarDays,
  CalendarPlus,
  Camera,
  Car,
  ChartNoAxesColumn,
  ChevronRight,
  ClipboardList,
  ContactRound,
  Crown,
  Gift,
  Images,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Package,
  Printer,
  QrCode,
  ReceiptText,
  Shirt,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  TicketPercent,
  UserPlus,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { ReactNode } from "react";
import { AppShell, ShellUser, type ShellNavGroup } from "@/components/shell/app-shell";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { barOf } from "@/lib/client-card";
import { clientsReady } from "@/lib/clients/secret";
import { panelStatusNow } from "@/lib/panel-status";
import { publicStoreHref } from "@/lib/store-live";
import { cn, whatsappLink } from "@/lib/utils";
import { getSettings } from "@/lib/settings";
import { INSTAGRAM } from "@/lib/email-template";
import { StoreCover, StoreLogo } from "@/components/brand/store-visuals";
import { InstagramIcon, WhatsAppIcon } from "@/components/site/icons";
import { whatsappOpenFor } from "@/lib/whatsapp/config";
import { DeviceAccount } from "@/components/site/cart/customer-seed";
import { OrderAlert } from "@/components/painel/order-alert";
import { AutoPrint } from "@/components/painel/printer/auto-print";
import { getEnrollmentDesk } from "@/lib/enrollments";
import { countNewOrders } from "@/lib/orders";
import { printStore } from "@/lib/printer/store";
import { menuUse } from "@/lib/queries/panel-menu";
import { getQuoteDesk } from "@/lib/queries/quote-desk";
import { arrivedCount, courierMenu } from "@/lib/courier/queries-store";
import { acceptingNow, pauseKey } from "@/lib/order-pause";
import { isAndroidApp } from "@/lib/app-mode-server";
import { panelKit } from "@/lib/painel-kit";
import { createActions, menuOf, type AreaKey, type CreateAction, type MenuItem } from "@/lib/painel-menu";
import { storeZone } from "@/lib/store-zone";
import type { TradeKit } from "@/lib/trade-kits";
import { logout } from "./conta/actions";

export const metadata: Metadata = {
  title: { default: "Painel da loja", template: "%s · Painel Vitraa" },
  robots: { index: false },
};

/** O desenho da área de itens, conforme o nome que ela tem nesta loja */
const ITEMS: Record<TradeKit["items"], ReactNode> = { Produtos: <Package />, Cardápio: <BookOpen />, Peças: <Shirt />, Serviços: <ClipboardList /> };
const ICON: Record<Exclude<AreaKey, "items">, ReactNode> = {
  orders: <ReceiptText />,
  agenda: <CalendarDays />,
  clients: <ContactRound />,
  customers: <ContactRound />,
  vehicles: <Car />,
  cash: <Wallet />,
  performance: <ChartNoAxesColumn />,
  reviews: <Star />,
  share: <QrCode />,
  instagram: <InstagramIcon />,
  coupons: <TicketPercent />,
  deal: <BadgePercent />,
  loyalty: <Gift />,
  ads: <Megaphone />,
  store: <Store />,
  works: <Images />,
  team: <UsersRound />,
  whatsapp: <WhatsAppIcon />,
  printer: <Printer />,
  couriers: <Bike />,
  assistant: <Sparkles />,
  plan: <Crown />,
};
const CREATE_ICON: Record<Exclude<CreateAction["key"], "item">, ReactNode> = {
  book: <CalendarPlus />,
  person: <UserPlus />,
  vehicle: <Car />,
  cash: <Wallet />,
  work: <Camera />,
  deal: <BadgePercent />,
  coupon: <TicketPercent />,
  share: <QrCode />,
};

export default async function PainelLayout({ children }: LayoutProps<"/painel">) {
  const { user, store } = await requireMerchant();
  const kit = panelKit(store, clientsReady());
  const [used, newOrders, quotes, enrollments, settings, takesOrders, [couriers, doors]] = await Promise.all([
    menuUse(store, storeZone(store.state)),
    countNewOrders(store.id),
    getQuoteDesk(store.id),
    getEnrollmentDesk(store.id),
    getSettings(),
    store.sellsVehicles ? db.product.findFirst({ where: { storeId: store.id }, select: { id: true } }).then(Boolean) : true,
    // sem a rede e sem contrato, ninguém está na porta
    courierMenu(store.id, store).then(async (on) => [on, on ? await arrivedCount(store.id, new Date()) : 0] as const),
  ]);
  // o selo de Pedidos soma os orçamentos e as matrículas sem resposta, que ficam em abas dele
  const ordersBadge = newOrders + quotes.newQuotes + enrollments.newEnrollments;
  // app da Play Store: sem Destaques e sem selo de pagamento pendente
  const inApp = await isAndroidApp();
  const use = { ...used, newOrders: ordersBadge, doors };
  const bar = barOf(store, kit);
  const about = { store, kit, use, inApp, couriers, whatsapp: whatsappOpenFor(store.slug) };

  const draw = ({ key, ...it }: MenuItem) => ({ ...it, icon: key === "items" ? ITEMS[kit.items] : ICON[key] });
  const menu = menuOf({ ...about, bar });
  const home = { href: "/painel", label: "Início", icon: <LayoutDashboard />, exact: true, hint: "Hoje na loja e o que resolver" };
  // celular: Início e a primeira do kit | botão Criar | a segunda do kit e Mais (estilo PicPay)
  const tabs = [home, ...menu.bar.map(draw)];
  const groups: ShellNavGroup[] = [
    { look: "grid", items: [...tabs, ...menu.front.map(draw)] },
    ...menu.groups.map((g) => ({ title: g.title, items: g.items.map(draw) })),
    ...(menu.rest.length ? [{ look: "later" as const, title: "Ver tudo", items: menu.rest.map(draw) }] : []),
  ];

  // ajuda: WhatsApp do suporte (configurado no admin) ou, sem ele, o Instagram
  const help =
    whatsappLink(settings.supportPhone, `Olá! Sou da loja ${store.name} e preciso de ajuda no painel.`) ??
    `https://instagram.com/${INSTAGRAM}`;

  const account = (
  <ShellUser
    name={user.name}
    subtitle="Minha conta"
    href="/painel/conta"
    trailing={
      <form action={logout}>
        <button
          type="submit"
          aria-label="Sair da conta"
          className="hit relative flex h-9 items-center gap-1.5 rounded-full bg-sunken px-3 text-[13px] font-medium text-fg transition-colors hover:bg-hover hover:text-ink"
        >
          <LogOut className="size-[15px]" />
          Sair
        </button>
      </form>
    }
  />
  );
  const footer = (
    <div className="grid gap-1 border-t border-line pt-3">
      <a
        href={help}
        target="_blank"
        rel="noopener noreferrer"
        className="flex h-10 items-center gap-3 rounded-[12px] px-3 text-[14px] text-fg transition-colors hover:bg-hover hover:text-ink [&_svg]:size-[18px]"
      >
        <LifeBuoy className="text-fg-2" />
        Ajuda e suporte
        <ArrowUpRight className="ml-auto !size-3.5 text-fg-3" />
      </a>
      {account}
    </div>
  );

  // celular: conta, sair, voltar ao app e ajuda em duas linhas discretas, no fim do Mais
  const quiet = "flex h-11 items-center justify-center gap-2 rounded-full bg-sunken px-3 text-[13.5px] font-medium text-fg active:bg-hover [&_svg]:size-4 [&_svg]:text-fg-2";
  const phoneFooter = (
    <div className="grid gap-2">
      {account}
      <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-2 whitespace-nowrap">
        {/* do painel para o app, na mesma conta (a volta é Perfil › Minha loja) */}
        <Link href="/" className={quiet}>
          <ShoppingBag /> Usar como cliente
        </Link>
        <a href={help} target="_blank" rel="noopener noreferrer" className={quiet}>
          <LifeBuoy /> Ajuda
        </a>
      </div>
    </div>
  );

  // cartão da loja no topo do menu: identidade, status de agora e atalho para a vitrine
  const status = panelStatusNow(store, takesOrders);
  const publicHref = publicStoreHref(store);
  const top = (
    <div className="mx-1 shrink-0 overflow-hidden rounded-[18px] bg-card shadow-float">
      <Link href="/painel/loja" className="group flex items-center gap-2.5 p-3 pb-2.5 transition-colors hover:bg-hover">
        <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={40} />
        <span className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 gap-1 leading-tight">
          <b className="truncate text-[14px] font-semibold text-ink">{store.name}</b>
          <small className={cn("flex min-w-0 items-center gap-1.5 text-[11.5px] font-medium leading-snug", status.text)}>
            <i className={cn("size-1.5 shrink-0 rounded-full", status.tone)} aria-hidden />
            <span className="truncate">{status.short}</span>
          </small>
        </span>
        <ChevronRight className="size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" />
      </Link>
      {publicHref && (
        <Link
          href={publicHref}
          target="_blank"
          className="flex h-9 items-center justify-between border-t border-line px-3 text-[12.5px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-ink"
        >
          Ver minha loja no app
          <ArrowUpRight className="size-3.5" />
        </Link>
      )}
      <Link
        href="/"
        title="Ver lojas, fazer pedidos e usar cupons"
        className="flex h-9 items-center justify-between border-t border-line px-3 text-[12.5px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-ink"
      >
        Usar como cliente
        <ShoppingBag className="size-3.5" />
      </Link>
    </div>
  );

  const create = {
    label: "Criar",
    title: "O que você quer fazer?",
    items: createActions(about).map(({ key, ...a }) => ({ ...a, icon: key === "item" ? ITEMS[kit.items] : CREATE_ICON[key] })),
    // quem não sabe por onde começar conta e o Assistente monta
    help: { href: "/painel/assistente", label: "Não sabe como? Conte ao Assistente", icon: <Sparkles /> },
  };

  // topo do celular: a loja (logo, nome e se está aberta) e o atalho para vê-la no app
  const mobileTop = (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <Link href="/painel/loja" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full py-1 pr-2 active:opacity-70">
        <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={36} />
        <span className="grid grid-cols-[minmax(0,1fr)] min-w-0 leading-tight">
          <b className="truncate text-[15px] font-semibold tracking-[-0.01em] text-ink">{store.name}</b>
          <small className={cn("flex items-center gap-1.5 truncate text-[12px] font-medium", status.text)}>
            <i className={cn("size-1.5 shrink-0 rounded-full", status.tone)} aria-hidden />
            <span className="truncate">{status.label}</span>
          </small>
        </span>
      </Link>
      {publicHref && (
        <Link
          href={publicHref}
          target="_blank"
          aria-label="Ver minha loja no app"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-card text-ink shadow-[0_1px_2px_rgb(0_0_0/.06)] active:scale-95"
        >
          <ArrowUpRight className="size-[18px]" />
        </Link>
      )}
    </div>
  );

  // Início: a capa da loja (ou a cor dela) atrás do topo, para o vidro ter o que mostrar
  const hero = (
    <div aria-hidden className="photo-fade relative h-[380px] overflow-hidden lg:h-[430px]">
      {/* desfocada: muita capa tem texto, que brigaria com a saudação */}
      <StoreCover coverUrl={store.coverUrl} color={store.brandColor} className="h-full scale-[1.12] blur-[14px] saturate-[1.35]" />
      <div className="absolute inset-0 bg-[linear-gradient(rgb(0_0_0/.66),rgb(0_0_0/.58)_40%,rgb(0_0_0/.08)_75%)]" />
    </div>
  );

  return (
    <AppShell
      hero={hero}
      groups={groups}
      footer={footer}
      phoneFooter={phoneFooter}
      top={top}
      tabs={tabs}
      create={create}
      mobileTop={mobileTop}
      moreTitle="Mais"
      logoSuffix="empresas"
      logoHref="/painel"
    >
      <OrderAlert initialCount={newOrders} slug={store.slug} lastNumber={store.orderSeq} quotes={quotes} enrollments={enrollments} pause={pauseKey(acceptingNow(store), store.pausedUntil?.toISOString() ?? null)} doors={doors} />
      <DeviceAccount user={{ id: user.id, name: user.name, phone: user.phone }} />
      <AutoPrint slug={store.slug} {...printStore(store)} />
      {children}
    </AppShell>
  );
}
