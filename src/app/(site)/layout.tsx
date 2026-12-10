import { getCurrentUser } from "@/lib/auth";
import { getCategories } from "@/lib/queries/public";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteSidebar } from "@/components/site/site-sidebar";
import { MobileTabBar } from "@/components/site/mobile-tabbar";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [user, categories] = await Promise.all([getCurrentUser(), getCategories()]);
  const siteUser = user ? { name: user.name, email: user.email, role: user.role } : null;
  const withStores = categories.filter((c) => c.count > 0);
  return (
    <>
      {/* desktop (lg+): barra lateral fixa; o conteúdo anda 232px para a direita */}
      <SiteSidebar
        user={siteUser}
        categories={withStores.map((c) => ({ slug: c.slug, name: c.name, icon: c.icon }))}
      />
      <div className="flex min-h-dvh flex-col lg:pl-[232px]">
        <SiteHeader user={siteUser} />
        <main className="flex-1">{children}</main>
        <SiteFooter categories={withStores} />
      </div>
      <MobileTabBar user={siteUser} />
    </>
  );
}
