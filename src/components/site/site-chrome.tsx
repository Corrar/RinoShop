import { getCurrentUser } from "@/lib/auth";
import { getCategories, hasActiveCoupons } from "@/lib/queries/public";
import { hasDealsToday } from "@/lib/queries/deals";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteSidebar } from "@/components/site/site-sidebar";
import { MobileTabBar } from "@/components/site/mobile-tabbar";
import { HideOn } from "@/components/site/hide-on";
import { CustomerSeed } from "@/components/site/cart/customer-seed";
import { CityProvider } from "@/components/site/city-context";
import { AccountProvider } from "@/components/site/account-context";
import { OfflineCopy } from "@/components/pwa/offline-copy";
import { OfflinePill } from "@/components/pwa/offline-pill";
import { AddressAccountSync } from "@/components/site/address-account-sync";
import { CartReminderSync } from "@/components/site/cart/cart-reminder-sync";
import { currentCity } from "@/lib/city";
import { showsStoreLink } from "@/lib/account-links";
import { ownsActiveStore } from "@/lib/stores";

/** Moldura das telas públicas: barra lateral (desktop), cabeçalho com busca, rodapé e barra inferior (celular) */
export async function SiteChrome({ children }: { children: React.ReactNode }) {
  const city = await currentCity();
  const [user, categories, coupons, deals] = await Promise.all([getCurrentUser(), getCategories(), hasActiveCoupons(city), hasDealsToday(city)]);
  // só o admin precisa da consulta: o lojista sempre tem loja, o cliente nunca
  const ownsStore = user?.role === "ADMIN" ? await ownsActiveStore(user.id) : user?.role === "MERCHANT";
  const siteUser = user ? { name: user.name, email: user.email, role: user.role, store: showsStoreLink(user.role, ownsStore) } : null;
  const withStores = categories.filter((c) => c.count > 0);
  return (
    <CityProvider city={city}>
      <AccountProvider userId={user?.id ?? null}>
      {/* desktop (lg+): barra lateral fixa; o conteúdo anda 232px para a direita */}
      <SiteSidebar
        user={siteUser}
        categories={withStores.map((c) => ({ slug: c.slug, name: c.name, icon: c.icon }))}
      />
      <div className="flex min-h-dvh flex-col lg:pl-[232px]">
        <SiteHeader user={siteUser} offerDot={coupons || deals} />
        {/* celular: sem rodapé, o fim da página precisa de folga acima da barra de baixo */}
        <main className="flex-1 pb-[calc(104px+env(safe-area-inset-bottom))] md:pb-0">{children}</main>
        {/* o Perfil é uma tela de app: sem o rodapé do site */}
        <HideOn paths={["/perfil"]}>
          <SiteFooter categories={withStores} />
        </HideOn>
      </div>
      <MobileTabBar user={siteUser} />
      <CustomerSeed name={user?.name ?? ""} phone={user?.phone ?? null} />
      <OfflineCopy />
      <OfflinePill />
      <AddressAccountSync />
      <CartReminderSync />
      </AccountProvider>
    </CityProvider>
  );
}
