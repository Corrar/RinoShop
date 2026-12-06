import type { Metadata } from "next";
import Link from "next/link";
import { getActiveCoupons, getCategories } from "@/lib/queries/public";
import { CouponCard, endsSoon } from "@/components/site/coupon-card";
import { CategoryChips } from "@/components/site/category-grid";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";

export const metadata: Metadata = {
  title: "Cupons ativos",
  description: "Todos os cupons de desconto ativos das lojas de Rinópolis, num só lugar.",
};

export default async function CouponsPage(props: PageProps<"/cupons">) {
  const sp = await props.searchParams;
  const categoria = typeof sp.categoria === "string" && sp.categoria ? sp.categoria : null;
  const [coupons, all, categories] = await Promise.all([
    getActiveCoupons(200, categoria ?? undefined),
    categoria ? getActiveCoupons(500) : Promise.resolve(null),
    getCategories(),
  ]);
  const everything = all ?? coupons;
  const withCoupons = new Set(everything.map((c) => c.store.category.slug));
  const stores = new Set(everything.map((c) => c.store.id)).size;
  const soon = everything.filter((c) => endsSoon(c.endsAt)).length;

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
      <header className="pt-4 md:pt-8">
        <h1 className="text-[22px] font-semibold text-ink md:text-[28px]">Cupons</h1>
        <p className="mt-0.5 text-[14px] text-fg-2">
          {everything.length} {everything.length === 1 ? "cupom ativo" : "cupons ativos"} em {stores}{" "}
          {stores === 1 ? "loja" : "lojas"} de Rinópolis
        </p>
      </header>

      {/* aviso: como usar + quantos acabam logo */}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <p className="flex flex-1 items-center gap-2.5 rounded-[8px] bg-mint-soft px-3.5 py-3 text-[13.5px] text-fg">
          <span aria-hidden className="text-[18px] leading-none">
            🎟️
          </span>
          Copie o código e use no pedido pelo WhatsApp ou mostre na loja.
        </p>
        {soon > 0 && (
          <p className="flex items-center gap-2.5 rounded-[8px] bg-coral-soft px-3.5 py-3 text-[13.5px] text-coral">
            <span aria-hidden className="text-[18px] leading-none">
              ⏳
            </span>
            {soon} {soon === 1 ? "cupom acaba" : "cupons acabam"} em breve
          </p>
        )}
      </div>

      <div className="sticky top-[var(--site-header-h,112px)] z-30 -mx-4 mt-3 bg-bg px-4 py-2.5 sm:-mx-6 sm:px-6 md:top-[var(--site-header-h,72px)]">
        <CategoryChips
          categories={categories.filter((c) => withCoupons.has(c.slug))}
          active={categoria}
          hrefFor={(slug) => (slug ? `/cupons?categoria=${slug}` : "/cupons")}
          allLabel="Todos"
          wrap={false}
        />
      </div>

      {coupons.length === 0 ? (
        <IllustratedEmpty
          emoji="🎟️"
          side={["💸", "⏳"]}
          title="Nenhum cupom ativo por aqui"
          description="Volte em breve — as lojas da cidade lançam cupons toda semana."
          action={
            categoria ? (
              <Link href="/cupons" className={pillButton("light")}>
                Ver todos os cupons
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {coupons.map((c) => (
            <CouponCard key={c.id} coupon={c} source="COUPONS" />
          ))}
        </div>
      )}
    </div>
  );
}
