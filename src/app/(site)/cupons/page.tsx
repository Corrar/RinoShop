import type { Metadata } from "next";
import Link from "next/link";
import { getActiveCoupons, getCategories } from "@/lib/queries/public";
import { EmojiArt } from "@/components/brand/illustration";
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
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
      {/* faixa ilustrada */}
      <section className="relative isolate mt-4 overflow-hidden rounded-[28px] bg-amber text-ink shadow-vivid sm:mt-6 sm:rounded-[34px]">
        <div
          aria-hidden
          className="absolute inset-0 -z-10 opacity-35"
          style={{
            backgroundImage: "radial-gradient(rgb(0 0 0 / .2) 1.2px, transparent 1.6px)",
            backgroundSize: "18px 18px",
            maskImage: "linear-gradient(100deg, transparent 35%, #000 90%)",
          }}
        />
        <div aria-hidden className="absolute -right-16 top-1/2 -z-10 size-[260px] -translate-y-1/2 rounded-full bg-white/30 sm:-right-6 sm:size-[340px]" />
        <EmojiArt
          emoji="🎟️"
          className="absolute -right-3 top-1/2 -z-10 -translate-y-1/2 rotate-[-14deg] text-[104px] sm:right-16 sm:text-[170px]"
        />
        <EmojiArt emoji="💸" className="absolute right-[30%] top-4 -z-10 hidden rotate-[12deg] text-[52px] sm:block" />
        <div className="max-w-[68%] px-5 pb-6 pt-5 sm:max-w-[60%] sm:px-9 sm:pb-10 sm:pt-9">
          <div className="font-mono text-[10.5px] font-medium uppercase tracking-[.14em] opacity-70">Economize na cidade</div>
          <h1 className="mt-1.5 font-display text-[34px] font-bold leading-[0.95] tracking-[-0.05em] sm:text-[58px]">
            Cupons ativos
          </h1>
          <p className="mt-2 max-w-md text-[13.5px] font-medium leading-snug opacity-75 sm:text-[15px]">
            Copie o código e mostre na loja ou mande no WhatsApp na hora do pedido.
          </p>
          <div className="mt-4 flex flex-wrap gap-1.5 text-[12.5px] font-semibold">
            <span className="rounded-full bg-black/10 px-3 py-1">
              {everything.length} {everything.length === 1 ? "cupom" : "cupons"}
            </span>
            <span className="rounded-full bg-black/10 px-3 py-1">
              {stores} {stores === 1 ? "loja" : "lojas"}
            </span>
            {soon > 0 && (
              <span className="rounded-full bg-[#B42318] px-3 py-1 text-white">
                {soon} {soon === 1 ? "acaba" : "acabam"} em breve
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="sticky top-[var(--site-header-h,112px)] z-30 -mx-4 mt-3 border-b-[.5px] border-line bg-bg/90 px-4 py-2.5 backdrop-blur-xl sm:-mx-6 sm:px-6 md:top-[var(--site-header-h,64px)] lg:-mx-8 lg:px-8">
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
          color="#FFB938"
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
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {coupons.map((c, i) => (
            <CouponCard key={c.id} coupon={c} index={i} source="COUPONS" />
          ))}
        </div>
      )}
    </div>
  );
}
