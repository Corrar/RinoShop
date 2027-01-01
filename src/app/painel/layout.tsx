import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  BadgePercent,
  BookOpen,
  Bike,
  CalendarDays,
  CalendarPlus,
  Car,
  ChartNoAxesColumn,
  ChevronRight,
  ClipboardList,
  ContactRound,
  Crown,
  Gift,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  QrCode,
  Package,
  Printer,
  ReceiptText,
  Shirt,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  TicketPercent,
  Images,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { storeKindOf } from "@/lib/verticals";
import type { ReactNode } from "react";
import { AppShell, ShellUser, type ShellNavGroup } from "@/components/shell/app-shell";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseBooking } from "@/lib/booking";
import { barOf, hasCustomers, peopleOf } from "@/lib/client-card";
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
import { hiddenPanelAreas } from "@/lib/queries/merchant";
import { getQuoteDesk } from "@/lib/queries/quote-desk";
import { arrivedCount, courierMenu } from "@/lib/courier/queries-store";
import { acceptingNow, pauseKey } from "@/lib/order-pause";
import { isAndroidApp } from "@/lib/app-mode-server";
import { growthLinks, painelCreateActions } from "@/lib/painel-app-mode";
import { isShown, panelKit } from "@/lib/painel-kit";
import { storeZone } from "@/lib/store-zone";
import type { TradeKit } from "@/lib/trade-kits";
import { logout } from "./conta/actions";

export const metadata: Metadata = {
  title: { default: "Painel da loja", template: "%s · Painel Vitraa" },
  robots: { index: false },
};

/** O desenho e a frase da área de itens, conforme o nome que ela tem nesta loja */
const ITEMS: Record<TradeKit["items"], { icon: ReactNode; hint: string }> = {
  Produtos: { icon: <Package />, hint: "O que você vende, com fotos e preços" },
  Cardápio: { icon: <BookOpen />, hint: "O que você vende, com fotos e preços" },
  Peças: { icon: <Shirt />, hint: "O que você vende, com fotos e preços" },
  Serviços: { icon: <ClipboardList />, hint: "O que você faz, com preço e tempo" },
};

export default async function PainelLayout({ children }: LayoutProps<"/painel">) {
  const { user, store } = await requireMerchant();
  const kit = panelKit(store, clientsReady());
  const [unanswered, pendingPayments, newOrders, quotes, enrollments, settings, takesOrders, [couriers, doors], hidden] = await Promise.all([
    db.review.count({ where: { storeId: store.id, reply: null, comment: { not: "" }, hiddenAt: null } }),
    db.promotion.count({ where: { storeId: store.id, status: "PENDING_PAYMENT" } }),
    countNewOrders(store.id),
    getQuoteDesk(store.id),
    getEnrollmentDesk(store.id),
    getSettings(),
    store.sellsVehicles ? db.product.findFirst({ where: { storeId: store.id }, select: { id: true } }).then(Boolean) : true,
    // sem a rede e sem contrato, ninguém está na porta
    courierMenu(store.id, store).then(async (on) => [on, on ? await arrivedCount(store.id, new Date()) : 0] as const),
    hiddenPanelAreas(store, kit, storeZone(store.state)),
  ]);
  // o selo de Pedidos soma os orçamentos e as matrículas sem resposta, que ficam em abas dele
  const ordersBadge = newOrders + quotes.newQuotes + enrollments.newEnrollments || undefined;
  // app da Play Store: sem Destaques e sem selo de pagamento pendente (ver lib/painel-app-mode.ts)
  const inApp = await isAndroidApp();
  const navHint: Record<string, string> = {
    "/painel/divulgar": "QR code, imagem para status e link",
    "/painel/destaques": pendingPayments && !inApp ? `${pendingPayments} esperando pagamento` : "Apareça primeiro no app",
    "/painel/plano": "Seu plano e quanto já usou",
  };
  const isService = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service";
  // quem já marca hora ou tem fichas tem Agenda mesmo que o ramo não seja de serviço
  const hasAgenda = isService || Boolean(kit.people) || kit.tabs.includes("agenda") || parseBooking(store.booking).mode === "TIME";
  const navIcon: Record<string, ReactNode> = {
    "/painel/divulgar": <QrCode />,
    "/painel/destaques": <Megaphone />,
    "/painel/plano": <Crown />,
    "/painel/loja": <Store />,
  };

  const growth = growthLinks(inApp, pendingPayments).map((l) => ({ ...l, icon: navIcon[l.href], hint: navHint[l.href] }));

  const allGroups: ShellNavGroup[] = [
    {
      items: [
        { href: "/painel", label: "Início", icon: <LayoutDashboard />, exact: true, hint: "Hoje na loja e o que resolver" },
        { href: "/painel/pedidos", label: "Pedidos", icon: <ReceiptText />, badge: ordersBadge, hint: "Pedidos do app e orçamentos" },
        ...(hasAgenda ? [{ href: "/painel/agenda", label: "Agenda", icon: <CalendarDays />, hint: "Quem vem hoje e os seus horários" }] : []),
        ...(kit.people ? [{ href: "/painel/pacientes", label: kit.people.many, icon: <ContactRound />, hint: "Fichas, avaliações e planos" }] : []),
        ...(hasCustomers(store) ? [{ href: "/painel/clientes", label: peopleOf(store).many, icon: <ContactRound />, hint: "Quem já veio e quando volta" }] : []),
        ...(store.sellsVehicles ? [{ href: "/painel/veiculos", label: "Veículos", icon: <Car />, hint: "Carros, motos e caminhões à venda" }] : []),
        { href: "/painel/produtos", label: kit.items, ...ITEMS[kit.items] },
        { href: "/painel/assistente", label: "Assistente", icon: <Sparkles />, hint: "Conte o que você faz e eu monto com você" },
      ],
    },
    {
      title: "Loja",
      items: [
        { href: "/painel/loja", label: "Minha loja", icon: <Store />, hint: "Dados, horários, entrega e pagamento" },
        {
          href: "/painel/trabalhos",
          label: isService ? "Trabalhos realizados" : "Galeria",
          icon: <Images />,
          hint: isService ? "Fotos do que você já fez" : "Fotos do ambiente e do dia a dia",
        },
        { href: "/painel/impressora", label: "Impressora", icon: <Printer />, hint: "Pedido impresso sozinho, do seu jeito" },
        { href: "/painel/equipe", label: "Equipe", icon: <UsersRound />, hint: "Acesso para atendente e entregador" },
        ...(couriers ? [{ href: "/painel/motoboys", label: "Motoboys", icon: <Bike />, badge: doors || undefined, hint: doors ? `${doors} esperando na porta` : "Chamar, combinar e acertar" }] : []),
        ...(whatsappOpenFor(store.slug) ? [{ href: "/painel/whatsapp", label: "WhatsApp", icon: <WhatsAppIcon />, hint: "Respostas e avisos automáticos" }] : []),
      ],
    },
    {
      title: "Atrair clientes",
      items: [
        ...growth.filter((l) => l.href !== "/painel/plano"),
        { href: "/painel/promocoes", label: "Promoção do dia", icon: <BadgePercent />, hint: "Desconto que entra sozinho na sacola" },
        { href: "/painel/cupons", label: "Cupons", icon: <TicketPercent />, hint: "Descontos para trazer clientes" },
        { href: "/painel/fidelidade", label: "Cartão fidelidade", icon: <Gift />, hint: "Selos que fazem o cliente voltar" },
        { href: "/painel/instagram", label: "Instagram", icon: <InstagramIcon />, hint: "Seus posts na página da loja" },
      ],
    },
    {
      title: "Acompanhar",
      items: [
        {
          href: "/painel/avaliacoes",
          label: "Avaliações",
          icon: <Star />,
          badge: unanswered || undefined,
          hint: unanswered ? `${unanswered} esperando resposta` : "O que os clientes dizem",
        },
        { href: "/painel/desempenho", label: "Desempenho", icon: <ChartNoAxesColumn />, hint: "Visitas, contatos e de onde vêm" },
        ...growth.filter((l) => l.href === "/painel/plano"),
      ],
    },
  ];

  const groups = allGroups.map((g) => ({ ...g, items: g.items.filter((it) => isShown(it.href, hidden)) }));

  // ajuda: WhatsApp do suporte (configurado no admin) ou, sem ele, o Instagram
  const help =
    whatsappLink(settings.supportPhone, `Olá! Sou da loja ${store.name} e preciso de ajuda no painel.`) ??
    `https://instagram.com/${INSTAGRAM}`;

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
      <ShellUser
        name={user.name}
        subtitle="Minha conta"
        href="/painel/conta"
        trailing={
          <form action={logout}>
            <button
              type="submit"
              aria-label="Sair da conta"
              className="flex h-9 items-center gap-1.5 rounded-full bg-sunken px-3 text-[13px] font-medium text-fg transition-colors hover:bg-hover hover:text-ink"
            >
              <LogOut className="size-[15px]" />
              Sair
            </button>
          </form>
        }
      />
    </div>
  );

  // do painel para o app, na mesma conta (a volta é Perfil › Minha loja)
  const leave = { href: "/", label: "Usar como cliente", description: "Ver lojas, fazer pedidos e usar cupons", icon: <ShoppingBag /> };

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
        href={leave.href}
        title={leave.description}
        className="flex h-9 items-center justify-between border-t border-line px-3 text-[12.5px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-ink"
      >
        {leave.label}
        <ShoppingBag className="size-3.5" />
      </Link>
    </div>
  );

  // celular: Início e a primeira do kit | botão Criar | a segunda do kit e Mais (estilo PicPay)
  const items = groups.flatMap((g) => g.items);
  const tabs = ["/painel", ...barOf(store, kit)].flatMap((href) => items.filter((it) => it.href === href));
  const createIcon: Record<string, ReactNode> = {
    "/painel/veiculos/novo": <Car />,
    "/painel/agenda?novo=1": <CalendarPlus />,
    "/painel/pacientes/novo": <UserPlus />,
    "/painel/produtos/novo": kit.items === "Serviços" ? ITEMS.Serviços.icon : <Package />,
    "/painel/produtos/pecas": <Shirt />,
    "/painel/assistente": <Sparkles />,
    "/painel/promocoes/novo": <BadgePercent />,
    "/painel/cupons/novo": <TicketPercent />,
    "/painel/destaques/novo": <Megaphone />,
    "/painel/divulgar": <QrCode />,
  };
  const create = {
    label: "Criar",
    title: "O que você quer fazer?",
    items: painelCreateActions(inApp, kit, hidden).map((a) => ({ ...a, icon: createIcon[a.href] })),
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
          className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-ink shadow-[0_1px_2px_rgb(0_0_0/.06)] active:scale-95"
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
      top={top}
      tabs={tabs}
      create={create}
      mobileTop={mobileTop}
      moreTitle="Tudo da sua loja"
      leave={leave}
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
