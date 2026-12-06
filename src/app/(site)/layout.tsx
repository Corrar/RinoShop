import { getCurrentUser } from "@/lib/auth";
import { getCategories } from "@/lib/queries/public";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { MobileTabBar } from "@/components/site/mobile-tabbar";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [user, categories] = await Promise.all([getCurrentUser(), getCategories()]);
  const siteUser = user ? { name: user.name, email: user.email, role: user.role } : null;
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader user={siteUser} />
      <main className="flex-1">{children}</main>
      <SiteFooter categories={categories.filter((c) => c.count > 0)} />
      <MobileTabBar user={siteUser} />
    </div>
  );
}
