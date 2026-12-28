import { currentCity } from "@/lib/city";
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { BadgePercent, TicketPercent } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { freeDelivery } from "@/lib/delivery-text";
import { closedByHours, openNow, unknownHours } from "@/lib/hours";
import { getAllStoreCards, getCouponsForStores, getFavoriteStores, picksUp, type StoreCardData } from "@/lib/queries/public";
import { cn } from "@/lib/utils";
import { Rail } from "@/components/site/bits";
import { CouponCard } from "@/components/site/coupon-card";
import { StoreAvatar, StoreListRow, storeHref } from "@/components/site/store-card";
import { Segmented } from "@/components/ui/segmented";
import { MascotHero } from "@/app/(site)/perfil/parts";

export const metadata: Metadata = { title: "Meus favoritos" };

/* Favoritos no estilo das telas de configurações do app de referência (o mesmo do Perfil e
   dos Pedidos): título forte, acesso rápido num cartão, abas em pílula, lojas numa lista
   agrupada em cartão branco e o Rino nos estados vazios. */

const FILTERS = {
  todas: { label: "Todas", test: () => true },
  abertas: { label: "Abertas", test: openNow },
  cupom: { label: "Com cupom", test: (s: StoreCardData) => s.couponCount > 0 },
  gratis: { label: "Frete grátis", test: freeDelivery },
  retirada: { label: "Retirada", test: picksUp },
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
        Number(openNow(b)) - Number(openNow(a)) ||
        b.ratingAvg - a.ratingAvg ||
        b.ratingCount - a.ratingCount,
    )
    .slice(0, take);
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/* ---------------------------------- página --------------------------------- */

export default async function FavoritesPage(props: PageProps<"/favoritos">) {
  const user = await getCurrentUser();
  if (!user) return <GuestFavorites />;

  const sp = await props.searchParams;
  const raw = typeof sp.filtro === "string" ? sp.filtro : "todas";
  const filtro: FilterKey = raw in FILTERS ? (raw as FilterKey) : "todas";

  const [stores, all, city] = await Promise.all([getFavoriteStores(user.id), getAllStoreCards(), currentCity()]);
  // cupons direto das favoritas: uma loja de outra cidade também mostra os dela
  const favCoupons = await getCouponsForStores(stores.map((s) => s.id));
  const suggestions = suggest(all, stores, stores.length ? 5 : 8);
  const quick = [...stores].sort((a, b) => Number(openNow(b)) - Number(openNow(a)));
  const visible = stores.filter(FILTERS[filtro].test);
  const openCount = stores.filter(openNow).length;
  const counts = Object.fromEntries(
    (Object.keys(FILTERS) as FilterKey[]).map((k) => [k, stores.filter(FILTERS[k].test).length]),
  ) as Record<FilterKey, number>;

  if (stores.length === 0) {
    return (
      <Page caption="Suas lojas preferidas, sempre à mão">
        <MascotHero
          title="Nenhum favorito ainda"
          text="Toque no coração das lojas que você mais usa para achar todas aqui e pedir de novo num instante."
          primary={{ href: "/", label: "Explorar lojas" }}
        />
        {suggestions.length > 0 && (
          <StoreGroup label="Pra começar sua lista" caption={`As mais bem avaliadas de ${city.name} · toque no coração para salvar`} d={1}>
            {suggestions.map((s) => (
              <StoreRowItem key={s.id} store={s} favorite={false} />
            ))}
          </StoreGroup>
        )}
      </Page>
    );
  }

  return (
    <Page caption={`${plural(stores.length, "loja salva", "lojas salvas")} · ${plural(openCount, "aberta", "abertas")} agora`}>
      {/* acesso rápido: logos redondos com o status, abertas primeiro */}
      <section aria-label="Acesso rápido" className="rise overflow-hidden rounded-[20px] bg-card py-3 shadow-float sm:rounded-[26px] sm:py-4">
        <Rail className="!mx-0 gap-2 !scroll-px-3.5 !px-3.5 sm:gap-4 sm:!scroll-px-5 sm:!px-5">
          {quick.map((s) => (
            <Link
              key={s.id}
              href={storeHref(s.slug, "FAVORITES")}
              className="group grid w-[62px] shrink-0 snap-start justify-items-center gap-1 text-center sm:w-[68px] sm:gap-1.5"
            >
              <span className="relative">
                <span
                  className={cn(
                    "block rounded-full p-[3px] ring-2 transition-transform duration-200 group-active:scale-95",
                    openNow(s) ? "ring-mint" : "ring-line-2",
                  )}
                >
                  <StoreAvatar store={s} size={56} dim={closedByHours(s)} className="max-sm:size-[46px]! max-sm:text-[16.5px]!" />
                </span>
                {(s.couponCount > 0 || s.todayDeal) && (
                  <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-card shadow-[0_2px_6px_rgb(0_0_0/.18)] sm:size-6">
                    {s.todayDeal ? (
                      <BadgePercent aria-label={s.todayDeal} className="size-3 sm:size-3.5 text-mint" />
                    ) : (
                      <TicketPercent aria-label="Tem cupom" className="size-3 sm:size-3.5 text-mint" />
                    )}
                  </span>
                )}
              </span>
              <span className="line-clamp-2 text-[11.5px] font-medium leading-tight text-ink sm:text-[12px]">{s.name}</span>
              {/* sem horário informado não dizemos que está fechada */}
              {(!unknownHours(s) || s.paused) && (
                <span className={cn("-mt-0.5 text-[11px] sm:-mt-1", openNow(s) ? "font-semibold text-mint" : s.paused ? "font-medium text-amber-deep" : "text-fg-3")}>
                  {s.paused ? "Pausada" : s.open ? "Aberta" : "Fechada"}
                </span>
              )}
            </Link>
          ))}
        </Rail>
      </section>

      {favCoupons.length > 0 && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-labelledby="cupons-fav">
          <Label id="cupons-fav" caption={`${plural(favCoupons.length, "cupom ativo", "cupons ativos")} para usar agora`}>
            Cupons das suas favoritas
          </Label>
          <Rail>
            {favCoupons.map((c) => (
              <CouponCard key={c.id} coupon={c} source="FAVORITES" className="w-[272px] shrink-0 snap-start sm:w-[320px]" />
            ))}
          </Rail>
        </section>
      )}

      <section className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:gap-3" aria-labelledby="suas-lojas">
        <Label id="suas-lojas">Suas lojas</Label>
        <div className="sticky top-[var(--site-header-h,0px)] z-30 -mx-4 bg-bg/90 px-4 py-1.5 backdrop-blur-md sm:-mx-6 sm:px-6">
          <Segmented
            items={(Object.keys(FILTERS) as FilterKey[])
              .filter((k) => k === "todas" || counts[k] > 0)
              .map((k) => ({
                label: FILTERS[k].label,
                href: k === "todas" ? "/favoritos" : `/favoritos?filtro=${k}`,
                active: filtro === k,
                count: counts[k],
              }))}
          />
        </div>
        {visible.length > 0 ? (
          <ul className="rise divide-y divide-line overflow-hidden rounded-[20px] bg-card shadow-float sm:rounded-[26px]" style={{ "--d": 1 } as CSSProperties}>
            {visible.map((s) => (
              <StoreRowItem key={s.id} store={s} favorite />
            ))}
          </ul>
        ) : (
          <div className="rise rounded-[20px] bg-card px-4 py-6 text-center shadow-float sm:rounded-[26px] sm:px-5 sm:py-8">
            <p className="text-[15px] font-semibold text-ink sm:text-[16px]">Nenhuma favorita com esse filtro</p>
            <p className="mt-1 text-[12.5px] text-fg-2 sm:text-[13.5px]">Tente outro filtro ou veja todas as suas lojas salvas.</p>
            <Link
              href="/favoritos"
              scroll={false}
              className="hit relative mt-3 inline-flex h-9 items-center rounded-full bg-sunken px-4 text-[13px] font-semibold text-ink transition-colors hover:bg-raised sm:mt-4 sm:h-10 sm:px-5 sm:text-[14px]"
            >
              Ver todas
            </Link>
          </div>
        )}
      </section>

      {suggestions.length > 0 && (
        <StoreGroup label="Você também pode gostar" caption="Parecidas com as suas favoritas · toque no coração para salvar" d={2}>
          {suggestions.map((s) => (
            <StoreRowItem key={s.id} store={s} favorite={false} />
          ))}
        </StoreGroup>
      )}
    </Page>
  );
}

async function GuestFavorites() {
  const [cards, city] = await Promise.all([getAllStoreCards(), currentCity()]);
  const top = suggest(cards, [], 6);
  return (
    <Page caption="Suas lojas preferidas, sempre à mão">
      <MascotHero
        title="Entre para salvar suas favoritas"
        text="Com a conta, o coração das lojas guarda cada uma aqui, em qualquer aparelho, com os cupons delas sempre à vista."
        primary={{ href: "/entrar?next=%2Ffavoritos", label: "Entrar" }}
        secondary={{ href: "/cadastro?next=%2Ffavoritos", label: "Criar conta grátis" }}
      />
      {top.length > 0 && (
        <StoreGroup label="As mais bem avaliadas" caption={`Lojas de ${city.name} que o pessoal mais elogia`} d={1}>
          {top.map((s) => (
            <StoreRowItem key={s.id} store={s} favorite={false} />
          ))}
        </StoreGroup>
      )}
    </Page>
  );
}

/* --------------------------------- moldura --------------------------------- */

function Page({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-[680px] grid-cols-[minmax(0,1fr)] gap-4 px-4 pb-10 pt-3 sm:gap-5 sm:px-6 sm:pb-12 sm:pt-5 md:pt-10">
      <header className="px-1">
        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[28px] md:text-[32px]">Favoritos</h1>
        <p className="mt-0.5 text-[13px] text-fg-2 sm:mt-1 sm:text-[14px]">{caption}</p>
      </header>
      {children}
    </div>
  );
}

function Label({ children, caption, id }: { children: ReactNode; caption?: string; id?: string }) {
  return (
    <div className="px-1">
      <h2 id={id} className="text-[16px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[20px]">
        {children}
      </h2>
      {caption && <p className="mt-0.5 text-[12.5px] text-fg-2 sm:text-[13.5px]">{caption}</p>}
    </div>
  );
}

function StoreGroup({ label, caption, d, children }: { label: string; caption?: string; d: number; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-2.5 sm:gap-3" aria-label={label}>
      <Label caption={caption}>{label}</Label>
      <ul className="rise divide-y divide-line overflow-hidden rounded-[20px] bg-card shadow-float sm:rounded-[26px]" style={{ "--d": d } as CSSProperties}>
        {children}
      </ul>
    </section>
  );
}

/** Linha da lista agrupada: a mesma linha de loja do resto do site, com o coração à direita */
function StoreRowItem({ store, favorite }: { store: StoreCardData; favorite: boolean }) {
  return (
    <li className="px-3.5 py-0.5 transition-colors hover:bg-sunken/40 sm:px-5 sm:py-1">
      <StoreListRow store={store} from="FAVORITES" favorite={favorite} />
    </li>
  );
}
