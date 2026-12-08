import type { Metadata } from "next";
import Link from "next/link";
import { getActiveCoupons, getCategories } from "@/lib/queries/public";
import { CouponCard, endsSoon } from "@/components/site/coupon-card";
import { CategoryChips } from "@/components/site/category-grid";
import { Rail } from "@/components/site/bits";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import { Emoji } from "@/components/brand/emoji";

export const metadata: Metadata = {
  title: "Cupons ativos",
  description: "Todos os cupons de desconto ativos das lojas de Rinópolis, num só lugar.",
};

const STEPS = [
  ["📋", "Copie o código", "toque em Copiar no cupom"],
  ["🛍️", "Faça o pedido", "pela sacola, WhatsApp ou na loja"],
  ["💸", "Ganhe o desconto", "informe o código ao pagar"],
] as const;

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
  const soonList = everything.filter((c) => endsSoon(c.endsAt));
  const best = everything.reduce((m, c) => (c.discountType === "PERCENT" ? Math.max(m, c.discountValue) : m), 0);
  const activeCat = categoria ? categories.find((c) => c.slug === categoria) : null;

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-6 sm:px-6">
      <h1 className="sr-only">Cupons</h1>

      {/* banner vermelho com a ilustração 3D num "prato" branco */}
      <section
        className="relative isolate mt-3 overflow-hidden rounded-[16px] px-5 py-5 text-white sm:px-8 sm:py-7 md:mt-8"
        style={{ background: "linear-gradient(135deg, #EA1D2C 0%, #B3121F 100%)" }}
      >
        <span
          aria-hidden
          className="absolute inset-0 -z-10 opacity-50"
          style={{ backgroundImage: "radial-gradient(rgb(255 255 255 / .14) 1.4px, transparent 1.6px)", backgroundSize: "18px 18px" }}
        />
        <span
          aria-hidden
          className="absolute -right-[12%] top-1/2 -z-10 aspect-square w-[46%] -translate-y-1/2 rounded-full bg-white shadow-[inset_0_-10px_24px_rgb(0_0_0/.10)] sm:right-[4%] sm:h-[120%] sm:w-auto"
        />
        <span aria-hidden className="absolute right-[3%] top-1/2 -z-10 -translate-y-1/2 sm:right-[11%]">
          <span className="relative block">
            <Emoji char="🎟️" className="rotate-[-10deg] text-[56px] min-[400px]:text-[64px] drop-shadow-[0_12px_14px_rgb(0_0_0/.28)] sm:text-[108px]" />
            <Emoji char="💸" className="absolute -left-6 -top-3 rotate-[-16deg] text-[28px] sm:-left-12 sm:text-[48px]" />
            <Emoji char="🎁" className="absolute -bottom-3 -right-1 rotate-[12deg] text-[26px] sm:-right-6 sm:text-[42px]" />
          </span>
        </span>

        <div className="max-w-[56%] sm:max-w-[58%]">
          <p className="text-[11px] font-semibold uppercase tracking-[.06em] text-white/85 sm:text-[12px]">Cupons de Rinópolis</p>
          <p className="mt-1 text-[20px] font-extrabold min-[400px]:text-[22px] leading-[1.05] tracking-[-0.02em] sm:text-[34px]">
            {best > 0 ? (
              <>
                Até {best}% OFF
                <br className="sm:hidden" /> nas lojas da cidade
              </>
            ) : (
              "Descontos nas lojas da cidade"
            )}
          </p>
          <p className="mt-2 text-[13px] text-white/90 sm:text-[15px]">
            {everything.length} {everything.length === 1 ? "cupom ativo" : "cupons ativos"} em {stores}{" "}
            {stores === 1 ? "loja" : "lojas"}
          </p>
        </div>
      </section>

      {/* como usar */}
      <ol className="mt-3 grid grid-cols-3 gap-2 rounded-[12px] bg-sunken p-3 sm:gap-4 sm:px-5">
        {STEPS.map(([emoji, title, hint], i) => (
          <li key={title} className="flex min-w-0 flex-col items-center gap-1 text-center sm:flex-row sm:gap-3 sm:text-left">
            <span className="relative grid size-11 shrink-0 place-items-center rounded-full bg-card">
              <Emoji char={emoji} className="text-[24px]" />
              <span className="absolute -right-1 -top-1 grid size-[18px] place-items-center rounded-full bg-coral text-[10px] font-bold text-white">
                {i + 1}
              </span>
            </span>
            <span className="grid min-w-0 leading-tight">
              <b className="text-[12.5px] font-semibold text-ink sm:text-[14px]">{title}</b>
              <span className="hidden text-[12.5px] text-fg-2 sm:block">{hint}</span>
            </span>
          </li>
        ))}
      </ol>

      {/* acabam logo */}
      {!categoria && soonList.length > 0 && (
        <section className="mt-7">
          <h2 className="flex items-center gap-2 text-[18px] font-semibold text-ink">
            <Emoji char="⏳" className="text-[22px]" />
            Acabam em breve
          </h2>
          <p className="mb-3 text-[13px] text-fg-2">Aproveite antes que o prazo termine</p>
          <Rail>
            {soonList.map((c) => (
              <CouponCard key={c.id} coupon={c} source="COUPONS" className="w-[min(326px,calc(100vw-56px))] shrink-0 snap-start sm:w-[340px]" />
            ))}
          </Rail>
        </section>
      )}

      <h2 className="mt-7 text-[18px] font-semibold text-ink">
        {activeCat ? `Cupons de ${activeCat.name}` : "Todos os cupons"}{" "}
        <span className="text-[14px] font-normal text-fg-3">({coupons.length})</span>
      </h2>

      <div className="sticky top-[var(--site-header-h,112px)] z-30 -mx-4 bg-bg px-4 py-2.5 sm:-mx-6 sm:px-6 md:top-[var(--site-header-h,72px)]">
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
        <div className="stagger mt-2 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {coupons.map((c) => (
            <CouponCard key={c.id} coupon={c} source="COUPONS" />
          ))}
        </div>
      )}
    </div>
  );
}
