import type { Metadata } from "next";
import Link from "next/link";
import { Sparkles, TicketPercent } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getActiveCoupons, getAllStoreCards, getFavoriteStores, type StoreCardData } from "@/lib/queries/public";
import { cn } from "@/lib/utils";
import { Rail } from "@/components/site/bits";
import { CouponCard } from "@/components/site/coupon-card";
import { StoreAvatar, storeHref } from "@/components/site/store-card";
import { StoreList } from "@/components/site/discovery/store-list";
import { chipClass } from "@/components/site/discovery/filter-bar";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import { Emoji } from "@/components/brand/emoji";

export const metadata: Metadata = { title: "Meus favoritos" };

const FILTERS = {
  todas: { label: "Todas", test: () => true },
  abertas: { label: "Abertas agora", test: (s: StoreCardData) => s.open },
  cupom: { label: "Com cupom", test: (s: StoreCardData) => s.couponCount > 0 },
  gratis: { label: "Entrega Grátis", test: (s: StoreCardData) => s.deliveryAvailable && s.deliveryFee === 0 },
  retirada: { label: "Pra retirar", test: (s: StoreCardData) => s.pickupAvailable },
} as const;
type FilterKey = keyof typeof FILTERS;

/** Melhores lojas que o usuário ainda não salvou (das mesmas categorias primeiro) */
function suggest(all: StoreCardData[], saved: StoreCardData[], take = 6) {
  const ids = new Set(saved.map((s) => s.id));
  const cats = new Set(saved.map((s) => s.category.slug));
  return all
    .filter((s) => !ids.has(s.id))
    .sort(
      (a, b) =>
        Number(cats.has(b.category.slug)) - Number(cats.has(a.category.slug)) ||
        Number(b.open) - Number(a.open) ||
        b.ratingAvg - a.ratingAvg ||
        b.ratingCount - a.ratingCount,
    )
    .slice(0, take);
}

export default async function FavoritesPage(props: PageProps<"/favoritos">) {
  const user = await requireUser(undefined, "/favoritos");
  const sp = await props.searchParams;
  const raw = typeof sp.filtro === "string" ? sp.filtro : "todas";
  const filtro: FilterKey = raw in FILTERS ? (raw as FilterKey) : "todas";

  const [stores, all, coupons] = await Promise.all([getFavoriteStores(user.id), getAllStoreCards(), getActiveCoupons(500)]);
  const ids = stores.map((s) => s.id);
  const saved = new Set(ids);
  const favCoupons = coupons.filter((c) => saved.has(c.store.id));
  const suggestions = suggest(all, stores, stores.length ? 6 : 9);
  const quick = [...stores].sort((a, b) => Number(b.open) - Number(a.open));
  const visible = stores.filter(FILTERS[filtro].test);
  const openCount = stores.filter((s) => s.open).length;
  const counts = Object.fromEntries(
    (Object.keys(FILTERS) as FilterKey[]).map((k) => [k, stores.filter(FILTERS[k].test).length]),
  ) as Record<FilterKey, number>;

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-6 sm:px-6">
      <header className="flex items-center gap-3 pt-4 md:pt-8">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-coral-soft md:size-14">
          <Emoji char="❤️" className="text-[26px] drop-shadow-[0_4px_6px_rgb(234_29_44/.25)] md:text-[30px]" />
        </span>
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-ink md:text-[28px]">Favoritos</h1>
          <p className="mt-0.5 text-[14px] text-fg-2">
            {stores.length
              ? `${stores.length} ${stores.length === 1 ? "loja salva" : "lojas salvas"} · ${openCount} ${openCount === 1 ? "aberta" : "abertas"} agora`
              : "Suas lojas preferidas, sempre à mão"}
          </p>
        </div>
      </header>

      {stores.length === 0 ? (
        <>
          <IllustratedEmpty
            className="mt-2"
            emoji="❤️"
            side={["🍔", "💊"]}
            title="Nenhum favorito ainda"
            description="Toque no coração das lojas que você mais usa para encontrá-las rapidinho — e pedir de novo em um toque."
            action={
              <Link href="/" className={pillButton("coral")}>
                Explorar lojas
              </Link>
            }
          />
          {suggestions.length > 0 && (
            <section className="mt-2">
              <h2 className="text-[18px] font-semibold text-ink">Pra começar sua lista</h2>
              <p className="mb-1 text-[13px] text-fg-2">As lojas mais bem avaliadas de Rinópolis</p>
              <StoreList stores={suggestions} from="FAVORITES" favoriteIds={ids} />
            </section>
          )}
        </>
      ) : (
        <>
          {/* acesso rápido: logos redondos com o status, abertas primeiro */}
          <section className="mt-5" aria-label="Acesso rápido">
            <Rail className="gap-4 pt-1.5 sm:gap-5">
              {quick.map((s) => (
                <Link
                  key={s.id}
                  href={storeHref(s.slug, "FAVORITES")}
                  className="group grid w-[72px] shrink-0 snap-start justify-items-center gap-1.5 text-center"
                >
                  <span className="relative">
                    <span
                      className={cn(
                        "block rounded-full p-[3px] ring-2 transition-transform duration-200 group-active:scale-95",
                        s.open ? "ring-coral" : "ring-line-2",
                      )}
                    >
                      <StoreAvatar store={s} size={60} dim={!s.open} />
                    </span>
                    {s.couponCount > 0 && (
                      <span className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/.18)]">
                        <TicketPercent aria-label="Tem cupom" className="size-3.5 text-mint" />
                      </span>
                    )}
                  </span>
                  <span className="line-clamp-2 text-[12px] leading-tight text-ink">{s.name}</span>
                  <span className={cn("-mt-1 text-[11px]", s.open ? "text-mint" : "text-fg-3")}>
                    {s.open ? "Aberta" : "Fechada"}
                  </span>
                </Link>
              ))}
            </Rail>
          </section>

          {favCoupons.length > 0 && (
            <section className="mt-7">
              <h2 className="flex items-center gap-2 text-[18px] font-semibold text-ink">
                <TicketPercent aria-hidden className="size-5 text-mint" />
                Cupons das suas favoritas
              </h2>
              <p className="mb-3 text-[13px] text-fg-2">
                {favCoupons.length} {favCoupons.length === 1 ? "cupom ativo" : "cupons ativos"} pra usar agora
              </p>
              <Rail>
                {favCoupons.map((c) => (
                  <CouponCard key={c.id} coupon={c} source="FAVORITES" className="w-[326px] shrink-0 snap-start sm:w-[340px]" />
                ))}
              </Rail>
            </section>
          )}

          <h2 className="mt-7 text-[18px] font-semibold text-ink">
            Suas lojas <span className="text-[14px] font-normal text-fg-3">({stores.length})</span>
          </h2>
          <div className="sticky top-[var(--site-header-h,0px)] z-30 -mx-4 bg-bg px-4 py-3 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
            <div className="no-scrollbar -mr-4 flex gap-2 overflow-x-auto pr-4 sm:mr-0 sm:pr-0">
              {(Object.keys(FILTERS) as FilterKey[])
                .filter((k) => k === "todas" || counts[k] > 0)
                .map((k) => {
                  const on = filtro === k;
                  return (
                    <Link
                      key={k}
                      href={k === "todas" ? "/favoritos" : `/favoritos?filtro=${k}`}
                      scroll={false}
                      aria-pressed={on}
                      className={chipClass(on)}
                    >
                      {FILTERS[k].label}
                      <span className={cn("text-[12.5px]", on ? "text-coral/80" : "text-fg-3")}>{counts[k]}</span>
                    </Link>
                  );
                })}
            </div>
          </div>

          {visible.length > 0 ? (
            <StoreList stores={visible} from="FAVORITES" favoriteIds={ids} />
          ) : (
            <IllustratedEmpty
              emoji="🔍"
              side={["❤️", "✨"]}
              title="Nenhuma favorita com esse filtro"
              description="Tente outro filtro ou veja todas as suas lojas salvas."
              action={
                <Link href="/favoritos" scroll={false} className={pillButton("light")}>
                  Ver todas
                </Link>
              }
            />
          )}

          {suggestions.length > 0 && (
            <section className="mt-10">
              <h2 className="flex items-center gap-2 text-[18px] font-semibold text-ink">
                <Sparkles aria-hidden className="size-5 text-coral" />
                Você também pode gostar
              </h2>
              <p className="mb-1 text-[13px] text-fg-2">Parecidas com as suas favoritas · toque no coração para salvar</p>
              <StoreList stores={suggestions} from="FAVORITES" favoriteIds={ids} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
