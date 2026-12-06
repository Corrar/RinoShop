import type { Metadata } from "next";
import { TicketPercent } from "lucide-react";
import { getActiveCoupons, getCategories } from "@/lib/queries/public";
import { CouponCard } from "@/components/site/coupon-card";
import { CategoryChips } from "@/components/site/category-grid";
import { EmptyState } from "@/components/ui/misc";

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

  return (
    <>
      <section className="relative border-b-[.5px] border-line">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="aurora opacity-80" />
          <div className="dots" />
        </div>
        <div className="relative mx-auto max-w-[1240px] px-4 pb-10 pt-8 sm:px-6 sm:pb-14 sm:pt-14 lg:px-8">
          <div className="flex items-end justify-between gap-6">
            <div className="animate-fade-up">
              <div className="eyebrow mb-3">Economize na cidade</div>
              <h1 className="font-display text-[40px] font-bold leading-[0.95] tracking-[-0.05em] sm:text-[64px]">
                Cupons <span className="text-amber">ativos</span>
              </h1>
              <p className="mt-3 max-w-lg text-[15px] text-fg-2">
                Copie o código e mostre na loja ou mande no WhatsApp na hora do pedido.
              </p>
            </div>
            <div className="hidden shrink-0 rotate-3 rounded-[26px] bg-amber p-5 text-ink shadow-vivid sm:block">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-full bg-white/45">
                  <TicketPercent className="size-3.5" />
                </span>
                <span className="font-mono text-[11px] uppercase tracking-[.12em] opacity-75">Agora</span>
              </div>
              <div className="mt-4 font-display text-[48px] font-bold leading-none tracking-[-0.045em]">{everything.length}</div>
              <div className="mt-1 text-[13px] opacity-70">
                cupons em {stores} {stores === 1 ? "loja" : "lojas"}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1240px] px-4 pt-6 sm:px-6 lg:px-8">
        <CategoryChips
          categories={categories.filter((c) => withCoupons.has(c.slug))}
          active={categoria}
          hrefFor={(slug) => (slug ? `/cupons?categoria=${slug}` : "/cupons")}
        />
        {coupons.length === 0 ? (
          <EmptyState
            className="mt-8"
            icon={<TicketPercent />}
            title="Nenhum cupom ativo por aqui"
            description="Volte em breve — as lojas da cidade lançam cupons toda semana."
          />
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {coupons.map((c, i) => (
              <CouponCard key={c.id} coupon={c} index={i} source="COUPONS" className="animate-fade-up" />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
