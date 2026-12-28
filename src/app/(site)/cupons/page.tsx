import { currentCity } from "@/lib/city";
import type { Metadata } from "next";
import Link from "next/link";
import { getActiveCoupons, getCategories, type CouponCardData } from "@/lib/queries/public";
import { getDealsToday } from "@/lib/queries/deals";
import { TodayDeals } from "@/components/site/today-deals";
import { CouponCard, CouponSpotlight, endsSoon } from "@/components/site/coupon-card";
import { CategoryChips } from "@/components/site/category-grid";
import { chip } from "@/components/site/bits";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import { BadgePercent, Bike, Copy, Gift, Hourglass, Percent, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Cupons ativos",
  description: "Os cupons ativos e as promoções do dia das lojas da Região, num só lugar.",
  alternates: { canonical: "/cupons" },
};

/** Filtros por tipo, em pílulas logo abaixo do título */
const TYPES = [
  { key: "desconto", Icon: Percent, label: "Descontos", test: (c: CouponCardData) => c.discountType === "PERCENT" || c.discountType === "FIXED" },
  { key: "frete", Icon: Bike, label: "Frete grátis", test: (c: CouponCardData) => c.discountType === "FREE_DELIVERY" },
  { key: "brinde", Icon: Gift, label: "Brindes", test: (c: CouponCardData) => c.discountType === "GIFT" },
  { key: "logo", Icon: Hourglass, label: "Acabam logo", test: (c: CouponCardData) => endsSoon(c.endsAt) },
] as const;

const STEPS = [
  [Copy, "Copie o código", "Toque no cupom para copiar."],
  [ShoppingBag, "Monte o pedido", "Na página da loja, pela sacola."],
  [BadgePercent, "Cole e economize", "O desconto entra na hora."],
] as const;

/** Maior desconto: % vale pelo número; R$ vale ~ como % de um pedido de R$ 100 */
const weight = (c: CouponCardData) =>
  c.discountType === "PERCENT" ? c.discountValue : c.discountType === "FIXED" ? c.discountValue / 100 : 0;

export default async function CouponsPage(props: PageProps<"/cupons">) {
  const sp = await props.searchParams;
  const categoria = typeof sp.categoria === "string" && sp.categoria ? sp.categoria : null;
  const tipo = TYPES.find((t) => t.key === sp.tipo) ?? null;
  const [inCategory, all, categories, city, today] = await Promise.all([
    getActiveCoupons(200, categoria ?? undefined),
    categoria ? getActiveCoupons(500) : Promise.resolve(null),
    getCategories(),
    currentCity(),
    getDealsToday(),
  ]);
  // o tipo (frete, brinde…) é de cupom: com ele escolhido, só cupom na tela
  const deals = tipo ? [] : today.filter((d) => !categoria || d.store.categorySlugs.includes(categoria));
  const everything = all ?? inCategory;
  const coupons = tipo ? inCategory.filter(tipo.test) : inCategory;
  // principal e segunda categoria, como no filtro; a escolhida pelo link sempre aparece marcada
  const withCoupons = new Set(everything.flatMap((c) => [c.store.category.slug, c.store.extraCategorySlug]));
  if (categoria) withCoupons.add(categoria);
  const chips = categories.filter((c) => withCoupons.has(c.slug));
  const stores = new Set(everything.map((c) => c.store.id)).size;
  const activeCat = categoria ? categories.find((c) => c.slug === categoria) : null;
  const filtered = Boolean(categoria || tipo);

  const best = [...everything].sort((a, b) => weight(b) - weight(a))[0];
  const spotlight = !filtered && everything.length >= 3 && best && weight(best) > 0 ? best : null;
  const grid = spotlight ? coupons.filter((c) => c.id !== spotlight.id) : coupons;

  // promoção sem cupom nenhum: a página não diz que está vazia
  const showList = grid.length > 0 || deals.length === 0;

  const href = (patch: { tipo?: string | null; categoria?: string | null }) => {
    const qs = new URLSearchParams();
    const t = "tipo" in patch ? patch.tipo : tipo?.key;
    const c = "categoria" in patch ? patch.categoria : categoria;
    if (t) qs.set("tipo", t);
    if (c) qs.set("categoria", c);
    const q = qs.toString();
    return q ? `/cupons?${q}` : "/cupons";
  };

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-8 sm:px-6">
      {/* TOPO: título grande em cinza com a palavra-chave em preto */}
      <section className="rise pt-3 text-center sm:pt-5 md:pt-10 lg:pt-12" aria-labelledby="cupons-title">
        <h1
          id="cupons-title"
          className="mx-auto text-[21px] font-bold leading-[1.15] tracking-[-0.04em] text-muted sm:max-w-[18ch] sm:text-[34px] sm:leading-[1.02] sm:tracking-[-0.05em] md:mt-6 md:text-[52px]"
        >
          {today.length === 0 ? "Cupons" : everything.length === 0 ? "Promoções" : "Promoções e cupons"} para <span className="text-ink">economizar</span> na Região.
        </h1>
        <p className="mx-auto mt-1 max-w-[42ch] text-[13px] text-fg-2 sm:mt-3 sm:text-[14px] md:text-[15px]">
          {everything.length > 0 ? (
            <>
              <b className="font-semibold text-ink">{everything.length}</b> {everything.length === 1 ? "cupom ativo" : "cupons ativos"} em{" "}
              <b className="font-semibold text-ink">{stores}</b> {stores === 1 ? "loja" : "lojas"} de {city.name}. Copie e use na sacola.
            </>
          ) : today.length > 0 ? (
            <>
              <b className="font-semibold text-ink">{today.length}</b> {today.length === 1 ? "promoção" : "promoções"} hoje em {city.name}.
            </>
          ) : (
            "Os cupons das lojas da Região ficam aqui."
          )}
        </p>

        {everything.length > 0 && (
          <nav aria-label="Tipo de cupom" className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-2 pt-1 sm:mx-0 sm:mt-5 sm:flex-wrap sm:justify-center sm:px-0 md:mt-7">
            <Link href={href({ tipo: null })} scroll={false} aria-current={!tipo ? "true" : undefined} className={cn(chip(!tipo), "px-3.5 max-sm:ml-auto sm:h-10 sm:px-4")}>
              Todos
              <span className="text-[12px] tabular-nums text-fg-3 sm:text-[12.5px]">{inCategory.length}</span>
            </Link>
            {TYPES.map((t) => {
              const n = inCategory.filter(t.test).length;
              if (!n) return null;
              const on = tipo?.key === t.key;
              return (
                <Link
                  key={t.key}
                  href={href({ tipo: on ? null : t.key })}
                  scroll={false}
                  aria-current={on ? "true" : undefined}
                  className={cn(chip(on), "pl-3 pr-3.5 last:max-sm:mr-auto sm:h-10 sm:pl-3.5 sm:pr-4")}
                >
                  <t.Icon aria-hidden className="size-4 text-coral sm:size-[18px]" />
                  {t.label}
                  <span className="text-[12px] tabular-nums text-fg-3 sm:text-[12.5px]">{n}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </section>

      <TodayDeals deals={deals} className="rise mt-4 sm:mt-7 md:mt-10" />

      {/* DESTAQUE + COMO USAR */}
      {spotlight && (
        <section className="rise mt-3 grid gap-3 sm:mt-6 md:mt-10 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]" style={{ "--d": 1 } as React.CSSProperties}>
          <CouponSpotlight coupon={spotlight} />
          <div className="flex flex-col rounded-[22px] bg-sunken p-3.5 sm:rounded-[30px] sm:p-6">
            <p className="eyebrow">Como usar</p>
            <ol className="mt-2.5 grid flex-1 content-center gap-1.5 sm:mt-4 sm:gap-2.5">
              {STEPS.map(([StepIcon, title, hint], i) => (
                <li key={title} className="flex items-center gap-3 rounded-[16px] bg-card/70 p-2 pr-3 sm:gap-3.5 sm:rounded-[22px] sm:p-3 sm:pr-4">
                  <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-card shadow-float sm:size-12">
                    <StepIcon aria-hidden className="size-[18px] text-ink sm:size-[22px]" strokeWidth={1.75} />
                    <span className="absolute -right-1 -top-1 grid size-[18px] place-items-center rounded-full bg-ink text-[11px] font-bold text-on-ink sm:size-5">{i + 1}</span>
                  </span>
                  <span className="grid min-w-0 leading-tight">
                    <b className="text-[14px] font-semibold text-ink sm:text-[15px]">{title}</b>
                    <span className="mt-0.5 text-[12.5px] text-fg-2 sm:text-[13px]">{hint}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {/* LISTA */}
      {showList && (
        <div className="mt-6 flex items-baseline justify-between gap-3 sm:mt-9 md:mt-12">
          <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-ink sm:text-[22px] sm:tracking-[-0.03em] md:text-[26px]">
            {tipo ? tipo.label : spotlight ? "Mais cupons" : "Todos os cupons"}
            {activeCat && <span className="text-muted"> em {activeCat.name}</span>}
          </h2>
          {filtered && (
            <Link href="/cupons" scroll={false} className="shrink-0 text-[12.5px] max-sm:-mb-1 max-sm:-mt-[21px] max-sm:pb-1 max-sm:pt-[21px] font-medium text-fg-2 underline-offset-4 hover:text-ink hover:underline sm:text-[13.5px]">
              Limpar filtros
            </Link>
          )}
        </div>
      )}

      {(chips.length > 1 || activeCat) && (
        <div className="sticky top-[var(--site-header-h,108px)] z-30 -mx-4 bg-bg/90 px-4 pb-2 pt-1 backdrop-blur-md sm:-mx-6 sm:px-6 sm:pb-3 sm:pt-3 md:top-[var(--site-header-h,72px)]">
          <CategoryChips
            categories={chips}
            active={categoria}
            hrefFor={(slug) => href({ categoria: slug })}
            allLabel="Todas"
            wrap={false}
          />
        </div>
      )}

      {!showList ? null : grid.length === 0 ? (
        <IllustratedEmpty
          emoji="🎟️"
          side={["💸", "⏳"]}
          title={filtered ? "Nenhum cupom com esse filtro" : "Nenhum cupom ativo por aqui"}
          description={filtered ? "Tente outra categoria ou tipo de cupom." : "Quando uma loja criar um cupom, ele aparece aqui."}
          action={
            filtered ? (
              <Link href="/cupons" className={pillButton("light")}>
                Ver todos os cupons
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="stagger mt-1 grid grid-cols-1 gap-2.5 sm:mt-2 sm:grid-cols-2 sm:gap-3 xl:grid-cols-3">
          {grid.map((c) => (
            <CouponCard key={c.id} coupon={c} source="COUPONS" />
          ))}
        </div>
      )}

      {/* sem destaque (filtrado ou poucos cupons): o passo a passo vai para o fim, discreto */}
      {!spotlight && grid.length > 0 && (
        <ol className="mt-6 grid gap-1 rounded-[20px] bg-sunken p-2 sm:mt-8 sm:grid-cols-3 sm:gap-2 sm:rounded-[26px] sm:p-3">
          {STEPS.map(([StepIcon, title, hint], i) => (
            <li key={title} className="flex items-center gap-3 rounded-[20px] p-2">
              <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-card sm:size-11">
                <StepIcon aria-hidden className="size-[18px] text-ink sm:size-5" strokeWidth={1.75} />
                <span className="absolute -right-1 -top-1 grid size-[18px] place-items-center rounded-full bg-ink text-[11px] font-bold text-on-ink sm:text-[10px]">{i + 1}</span>
              </span>
              <span className="grid min-w-0 leading-tight">
                <b className="text-[14px] font-semibold text-ink">{title}</b>
                <span className="text-[12.5px] text-fg-2">{hint}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
